import { createServer } from 'node:http';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { spawn } from 'node:child_process';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import { SITES, siteForUrl, parseTrack, albumTrackUrls, sanitizeFilename, createZip, embedWavId3, detectImageType } from './lib.mjs';

const PORT = Number(process.env.PORT || 4173);
const MAX_URLS = 20;
const MAX_FILE_BYTES = 60 * 1024 * 1024;
const UA = 'Mozilla/5.0 (compatible; AiMusicDownloaderPrototype/0.1)';

async function fetchAllowlisted(url, allowedHosts, { maxBytes = 3_000_000 } = {}) {
  let current = new URL(url);
  for (let hop = 0; hop < 6; hop++) {
    if (current.protocol !== 'https:' || !allowedHosts.has(current.hostname.toLowerCase())) {
      throw Object.assign(new Error(`Host không nằm trong allowlist: ${current.hostname}`), { code: 'unsupported' });
    }
    const res = await fetch(current, {
      redirect: 'manual',
      headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,audio/*,*/*;q=0.8' },
      signal: AbortSignal.timeout(25_000),
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('Redirect thiếu Location');
      current = new URL(loc, current);
      continue;
    }
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} khi đọc ${current.hostname}`), { code: res.status === 404 ? 'expired' : 'network' });
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('File vượt giới hạn prototype');
    return { buffer: buf, finalUrl: current.toString(), contentType: res.headers.get('content-type') || '' };
  }
  throw new Error('Quá nhiều redirect');
}

export async function resolveUrl(input) {
  const url = new URL(input);
  const siteId = siteForUrl(url);
  if (!siteId) throw Object.assign(new Error('Chỉ hỗ trợ OpenMusic, MusicGeneratorAI, MakeBestMusic, AIMusicGen, Mureka (link public); Suno/Loudly sẽ báo rõ lý do chưa tải được'), { code: 'unsupported' });
  // Suno/Loudly: không fetch trang của họ, chỉ báo rõ lý do chưa hỗ trợ.
  if (SITES[siteId].unsupportedNote) return parseTrack('', url.toString());
  const { buffer, finalUrl } = await fetchAllowlisted(url, SITES[siteId].pageHosts);
  return parseTrack(buffer.toString('utf8'), finalUrl);
}

export async function resolveUrls(input) {
  const url = new URL(input);
  const siteId = siteForUrl(url);
  if (siteId === 'aimusicgen' && /^\/share\/album\//.test(url.pathname)) {
    const { buffer, finalUrl } = await fetchAllowlisted(url, SITES[siteId].pageHosts);
    const links = albumTrackUrls(buffer.toString('utf8'), finalUrl);
    if (!links.length) throw Object.assign(new Error('Album không có bài public nào đọc được'), { code: 'unsupported' });
    const tracks = [];
    for (const link of links) {
      try { tracks.push(await resolveUrl(link)); } catch { /* bỏ bài lỗi trong album */ }
    }
    if (!tracks.length) throw Object.assign(new Error('Không đọc được bài nào trong album'), { code: 'unsupported' });
    return tracks;
  }
  return [await resolveUrl(input)];
}

function publicTrack(track) {
  const { stream, ...rest } = track;
  return { ...rest, stream: stream ? { protocol: stream.protocol, codec: stream.codec, isLosslessSource: stream.isLosslessSource } : null };
}

async function convertAudio(buffer, fromExt, format, track, includeLyrics = true, cover = null) {
  const targetExt = format === 'original' ? (fromExt || 'mp3') : format;
  const lyrics = includeLyrics ? track.lyrics : null;
  // Không đổi định dạng và không có lyric để gắn thì giữ nguyên file gốc.
  if ((format === 'original' || format === fromExt) && !lyrics && !cover) return { data: buffer, ext: targetExt };
  const dir = await mkdtemp(join(tmpdir(), 'ai-music-'));
  const input = join(dir, `input.${fromExt || 'mp3'}`);
  const output = join(dir, `output.${targetExt}`);
  try {
    await writeFile(input, buffer);
    // MP3/M4A gắn cover bằng attached_pic; WAV gắn APIC thủ công ở dưới.
    const embedCoverInFfmpeg = cover && (targetExt === 'mp3' || targetExt === 'm4a');
    let coverPath = null;
    if (embedCoverInFfmpeg) {
      coverPath = join(dir, `cover.${cover.ext}`);
      await writeFile(coverPath, cover.data);
    }
    const args = ['-y', '-i', input];
    if (coverPath) args.push('-i', coverPath, '-map', '0:a', '-map', '1:v', '-c:v', 'copy',
      '-disposition:v:0', 'attached_pic',
      '-metadata:s:v', 'title=Album cover', '-metadata:s:v', 'comment=Cover (front)');
    else args.push('-vn');
    args.push('-metadata', `title=${track.title}`);
    if (track.artist) args.push('-metadata', `artist=${track.artist}`);
    // MP3: ffmpeg ghi thành ID3 USLT; M4A: ©lyr; WAV: ID3v2 trong file WAV.
    if (lyrics) args.push('-metadata', `lyrics=${lyrics}`);
    // WAV: ffmpeg không map lyrics sang INFO, nên ghi lyric vào comment nữa.
    args.push('-metadata', `comment=${targetExt === 'wav' && lyrics ? `${lyrics}\n\nSource: ${track.sourceUrl}` : `Source: ${track.sourceUrl}`}`);
    if (targetExt === 'mp3' || targetExt === 'wav') args.push('-write_id3v2', '1');
    if (format === 'original' || format === fromExt) {
      args.push('-codec:a', 'copy'); // gắn lyric không re-encode, giữ nguyên chất lượng
    } else if (targetExt === 'mp3') {
      args.push('-codec:a', 'libmp3lame', '-q:a', '2');
    } else if (targetExt === 'wav') {
      args.push('-codec:a', 'pcm_s16le');
    }
    args.push(output);
    await new Promise((resolve, reject) => {
      const child = spawn(process.env.FFMPEG_PATH || ffmpegInstaller.path || 'ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      child.stderr.on('data', (d) => { err += d; });
      child.on('error', reject);
      child.on('close', (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg lỗi: ${err.slice(-300)}`)));
    });
    let data = await readFile(output);
    if (targetExt === 'wav' && (lyrics || cover)) {
      data = embedWavId3(data, { title: track.title, artist: track.artist, lyrics, cover });
    }
    return { data, ext: targetExt };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function buildZip(items, format, includeLyrics = true, includeCover = true) {
  const files = [];
  const errors = [];
  const used = new Map();
  for (const item of items.slice(0, MAX_URLS)) {
    try {
      // Server tự resolve lại từ sourceUrl; không tin URL media do client gửi.
      const track = await resolveUrl(item.sourceUrl);
      if (!track.stream) throw Object.assign(new Error(track.rightsNote), { code: track.rights });
      const { buffer } = await fetchAllowlisted(track.stream.url, SITES[track.site].audioHosts, { maxBytes: MAX_FILE_BYTES });
      let cover = null;
      if (includeCover && track.coverUrl) {
        try {
          const got = await fetchAllowlisted(track.coverUrl, SITES[track.site].coverHosts, { maxBytes: 5 * 1024 * 1024 });
          const type = detectImageType(got.buffer);
          if (type) cover = { data: got.buffer, ...type };
        } catch { cover = null; /* cover lỗi không chặn tải nhạc */ }
      }
      let converted;
      try {
        converted = await convertAudio(buffer, track.stream.codec, format, track, includeLyrics, cover);
      } catch {
        // Gắn lyric/convert lỗi thì vẫn trả file gốc + lyric .txt kèm theo.
        converted = { data: buffer, ext: track.stream.codec || 'mp3' };
      }
      let base = sanitizeFilename(item.filename || track.title);
      const count = (used.get(base.toLowerCase()) || 0) + 1;
      used.set(base.toLowerCase(), count);
      if (count > 1) base = `${base} (${count})`;
      files.push({ name: `${base}.${converted.ext}`, data: converted.data });
      if (includeLyrics && track.lyrics) {
        const header = `${track.title}${track.artist ? ` — ${track.artist}` : ''}\nSource: ${track.sourceUrl}\n\n`;
        files.push({ name: `${base}.txt`, data: Buffer.from(header + track.lyrics + '\n', 'utf8') });
      }
    } catch (e) {
      errors.push({ sourceUrl: item.sourceUrl, code: e.code || 'network', message: e.message });
    }
  }
  if (!files.length) {
    throw Object.assign(new Error(errors[0]?.message || 'Không tải được bài nào'), { errors });
  }
  if (errors.length) {
    files.push({
      name: '_loi-tai.txt',
      data: Buffer.from(errors.map((e) => `${e.sourceUrl}\n${e.code}: ${e.message}`).join('\n\n'), 'utf8'),
    });
  }
  return createZip(files);
}

function sendJson(res, status, body) {
  const data = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': data.length });
  res.end(data);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) throw new Error('Body quá lớn');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function parseLrc(text) {
  const lines = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const m = raw.match(/^\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]\s*(.*)$/);
    if (m) lines.push({ ms: (+m[1] * 60 + +m[2]) * 1000 + Math.round(parseFloat('0.' + (m[3] || '0')) * 1000), text: m[4].trim() });
  }
  return lines.length >= 2 ? lines : null;
}
function addSyltFrame(mp3, synced) {
  if (!synced || mp3.toString('ascii', 0, 3) !== 'ID3') return mp3;
  const tagSize = ((mp3[6] & 0x7f) << 21) | ((mp3[7] & 0x7f) << 14) | ((mp3[8] & 0x7f) << 7) | (mp3[9] & 0x7f);
  const body = mp3.subarray(10, 10 + tagSize);
  const audio = mp3.subarray(10 + tagSize);
  const parts = [Buffer.from([1]), Buffer.from('vie', 'ascii'), Buffer.from([2, 1, 0xff, 0xfe, 0, 0])];
  for (const line of synced) {
    if (!line.text) continue;
    const ts = Buffer.alloc(4); ts.writeUInt32BE(line.ms >>> 0);
    parts.push(Buffer.from([0xff, 0xfe]), Buffer.from(line.text, 'utf16le'), Buffer.from([0, 0]), ts);
  }
  const payload = Buffer.concat(parts);
  const head = Buffer.alloc(10);
  head.write('SYLT', 0, 'ascii'); head.writeUInt32BE(payload.length, 4);
  const newBody = Buffer.concat([body, head, payload]);
  const tagHead = Buffer.alloc(10);
  tagHead.write('ID3', 0, 'ascii'); tagHead[3] = 3;
  tagHead[6] = (newBody.length >> 21) & 0x7f; tagHead[7] = (newBody.length >> 14) & 0x7f;
  tagHead[8] = (newBody.length >> 7) & 0x7f; tagHead[9] = newBody.length & 0x7f;
  return Buffer.concat([tagHead, newBody, audio]);
}
async function convertUploadToMp3(buffer, filename, bitrate, lyricsText = '') {
  const synced = lyricsText ? parseLrc(lyricsText) : null;
  const plainLyrics = synced ? synced.map((l) => l.text).join('\n') : lyricsText.trim();
  const ext = (extname(filename || '').slice(1) || 'm4a').toLowerCase();
  if (!['m4a', 'aac', 'mp4', 'wav', 'ogg', 'flac', 'mp3'].includes(ext)) {
    throw Object.assign(new Error('Chỉ nhận file M4A/AAC/MP4/WAV/OGG/FLAC/MP3'), { code: 'unsupported' });
  }
  const dir = await mkdtemp(join(tmpdir(), 'm4a-mp3-'));
  const input = join(dir, `input.${ext}`);
  const output = join(dir, 'output.mp3');
  try {
    await writeFile(input, buffer);
    const args = ['-y', '-i', input, '-map', '0:a:0', '-map', '0:v?', '-c:v', 'copy',
      '-disposition:v:0', 'attached_pic', '-map_metadata', '0'];
    if (plainLyrics) args.push('-metadata', `lyrics=${plainLyrics}`);
    if (ext === 'mp3') args.push('-codec:a', 'copy'); // ghép lyric vào MP3 sẵn: giữ nguyên chất lượng
    else args.push('-codec:a', 'libmp3lame', '-b:a', `${bitrate}k`);
    args.push('-id3v2_version', '3', output);
    await new Promise((resolve, reject) => {
      const child = spawn(process.env.FFMPEG_PATH || ffmpegInstaller.path || 'ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      child.stderr.on('data', (d) => { err += d; });
      child.on('error', reject);
      child.on('close', (code) => code === 0 ? resolve() : reject(new Error('File không convert được, anh kiểm tra lại file gốc nhé.')));
    });
    return addSyltFrame(await readFile(output), synced);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

export async function handler(req, res) {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (req.method === 'POST' && url.pathname === '/api/resolve') {
      const body = await readJson(req);
      const urls = Array.isArray(body.urls) ? body.urls.slice(0, MAX_URLS) : [];
      const tracks = [];
      const errors = [];
      for (const input of urls) {
        try { for (const t of await resolveUrls(input)) tracks.push(publicTrack(t)); }
        catch (e) { errors.push({ input, code: e.code || 'network', message: e.message }); }
      }
      return sendJson(res, 200, { tracks, errors });
    }
    if (req.method === 'POST' && url.pathname === '/api/download') {
      const body = await readJson(req);
      const format = ['original', 'mp3', 'wav'].includes(body.format) ? body.format : 'original';
      const items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) return sendJson(res, 400, { error: 'Chưa chọn bài nào' });
      const zip = await buildZip(items, format, body.includeLyrics !== false, body.includeCover !== false);
      res.writeHead(200, {
        'content-type': 'application/zip',
        'content-length': zip.length,
        'content-disposition': 'attachment; filename="ai-music.zip"',
      });
      return res.end(zip);
    }
    if (req.method === 'POST' && url.pathname === '/api/convert') {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_FILE_BYTES) return sendJson(res, 413, { error: 'File vượt 60 MB' });
        chunks.push(chunk);
      }
      if (!size) return sendJson(res, 400, { error: 'Chưa có file nào' });
      const bitrate = [128, 192, 256, 320].includes(Number(url.searchParams.get('bitrate')))
        ? Number(url.searchParams.get('bitrate')) : 320;
      let filename = 'audio.m4a';
      try { filename = decodeURIComponent(req.headers['x-filename'] || filename); } catch { /* giữ mặc định */ }
      let audioBuffer = Buffer.concat(chunks);
      let lyricsText = '';
      const ctype = req.headers['content-type'] || '';
      const boundary = ctype.match(/boundary=(.+)$/)?.[1];
      if (ctype.startsWith('multipart/form-data') && boundary) {
        const sep = Buffer.from(`--${boundary}`);
        const raw = audioBuffer;
        let pos = 0;
        while (true) {
          const start = raw.indexOf(sep, pos);
          if (start < 0) break;
          const headEnd = raw.indexOf('\r\n\r\n', start);
          if (headEnd < 0) break;
          const head = raw.toString('utf8', start, headEnd);
          const next = raw.indexOf(sep, headEnd + 4);
          if (next < 0) break;
          const data = raw.subarray(headEnd + 4, next - 2);
          if (/name="audio"/.test(head)) {
            audioBuffer = Buffer.from(data);
            const fn = head.match(/filename="([^"]*)"/)?.[1];
            if (fn) filename = fn;
          } else if (/name="lyrics"/.test(head)) {
            lyricsText = data.toString('utf8').slice(0, 200_000);
          }
          pos = next;
        }
      }
      const mp3 = await convertUploadToMp3(audioBuffer, filename, bitrate, lyricsText);
      const outName = `${sanitizeFilename(filename.replace(/\.[^.]+$/, '')) || 'audio'}.mp3`;
      res.writeHead(200, {
        'content-type': 'audio/mpeg',
        'content-length': mp3.length,
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(outName)}`,
      });
      return res.end(mp3);
    }
    if (req.method === 'GET') {
      const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (!/^[a-z0-9._-]+$/i.test(name)) return sendJson(res, 404, { error: 'Not found' });
      const file = await readFile(new URL(`./public/${name}`, import.meta.url));
      res.writeHead(200, { 'content-type': MIME[extname(name)] || 'application/octet-stream' });
      return res.end(file);
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (e) {
    return sendJson(res, 500, { error: e.message, errors: e.errors || undefined });
  }
}

export default handler;

const server = createServer(handler);

if (process.argv[1] === new URL(import.meta.url).pathname) {
  server.listen(PORT, () => console.log(`Prototype: http://localhost:${PORT}`));
}
