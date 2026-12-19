export const SITES = {
  openmusic: {
    label: 'OpenMusic',
    pageHosts: new Set(['openmusic.ai', 'www.openmusic.ai']),
    audioHosts: new Set(['cdn-media.openmusic.ai']),
    coverHosts: new Set(['cdn-media.openmusic.ai']),
  },
  musicgeneratorai: {
    label: 'MusicGeneratorAI',
    pageHosts: new Set(['musicgeneratorai.com', 'www.musicgeneratorai.com']),
    audioHosts: new Set(['r2.musicgeneratorai.com']),
    coverHosts: new Set(['r2.musicgeneratorai.com']),
  },
  makebestmusic: {
    label: 'MakeBestMusic',
    pageHosts: new Set(['makebestmusic.com', 'www.makebestmusic.com']),
    audioHosts: new Set(['resource.makebestmusic.com', 'static.makebestmusic.com']),
    coverHosts: new Set(['resource.makebestmusic.com', 'static.makebestmusic.com']),
  },
  aimusicgen: {
    label: 'AIMusicGen',
    pageHosts: new Set(['aimusicgen.ai', 'www.aimusicgen.ai']),
    audioHosts: new Set(['cdn1.aimusicgen.ai']),
    coverHosts: new Set(['cdn1.aimusicgen.ai', 'kie-musicfile.codingapi.ai']),
  },
  mureka: {
    label: 'Mureka',
    pageHosts: new Set(['mureka.ai', 'www.mureka.ai']),
    audioHosts: new Set(['static-cos.mureka.ai']),
    coverHosts: new Set(['static-cos.mureka.ai']),
  },
  suno: {
    label: 'Suno',
    pageHosts: new Set(['suno.com', 'www.suno.com']),
    audioHosts: new Set(),
    coverHosts: new Set(),
    unsupportedNote: 'Suno chỉ cho tải qua nút Download chính thức trong tài khoản và theo quota của gói; webapp không tải thay để tránh vi phạm điều khoản. Anh mở bài trong Suno rồi bấm Download nhé.',
  },
  loudly: {
    label: 'Loudly',
    pageHosts: new Set(['loudly.com', 'www.loudly.com']),
    audioHosts: new Set(),
    coverHosts: new Set(),
    unsupportedNote: 'Loudly chưa đọc được audio public từ trang chia sẻ (trang là ứng dụng web, không lộ link nhạc); em sẽ bổ sung khi có link mẫu kiểm chứng được.',
  },
};

export function siteForUrl(url) {
  const u = typeof url === 'string' ? new URL(url) : url;
  if (u.protocol !== 'https:') return null;
  for (const [id, site] of Object.entries(SITES)) {
    if (site.pageHosts.has(u.hostname.toLowerCase())) return id;
  }
  return null;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };
export function decodeHtml(s = '') {
  return s
    .replace(/\\u0026/g, '&')
    .replace(/\\\//g, '/')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function meta(html, property) {
  const patterns = [
    new RegExp(`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']*)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+property=["']${property}["']`, 'i'),
    new RegExp(`<meta[^>]+name=["']${property}["'][^>]+content=["']([^"']*)["']`, 'i'),
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (m) return decodeHtml(m[1]);
  }
  return null;
}

function firstTagText(html, tag) {
  const m = html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? decodeHtml(m[1].replace(/<[^>]+>/g, ' ')) : null;
}

export function audioCandidates(html, siteId, pageUrl) {
  const site = SITES[siteId];
  const raw = html.replace(/\\\//g, '/').replace(/\\u0026/g, '&amp;');
  const found = raw.match(/https?:\/\/[^\s"'<>\\]+?\.(?:mp3|m4a|wav|opus|ogg|flac)(?:\?[^\s"'<>\\]*)?/gi) || [];
  // Mureka: "mp3_url":"cos-prod/song/audio/...mp3" (đường dẫn tương đối trên static-cos)
  for (const m of raw.matchAll(/"mp3_url"\s*:\s*"(cos-prod\/[^"]+\.mp3)"/g)) {
    found.push(`https://static-cos.mureka.ai/${m[1]}`);
  }
  const ogAudio = meta(html, 'og:audio') || meta(html, 'og:audio:url') || meta(html, 'og:audio:secure_url');
  const all = [...(ogAudio ? [ogAudio] : []), ...found.map(decodeHtml)];
  const uuid = (pageUrl.pathname.match(/[0-9a-f]{8}-[0-9a-f-]{27,}/i) || [])[0]?.toLowerCase();

  const scored = [];
  for (const value of [...new Set(all)]) {
    let u;
    try { u = new URL(value); } catch { continue; }
    if (u.protocol !== 'https:' || !site.audioHosts.has(u.hostname.toLowerCase())) continue;
    if (siteId === 'openmusic' && u.pathname.includes('/showcases/')) continue;
    let score = 0;
    if (ogAudio && value === ogAudio) score += 100;
    if (uuid && u.pathname.toLowerCase().includes(uuid)) score += 80;
    if (/\.mp3$/i.test(u.pathname)) score += 20;
    if (/\.(wav|flac)$/i.test(u.pathname)) score += 15;
    if (/\.m4a$/i.test(u.pathname)) score += 10;
    scored.push({ url: u.toString(), score });
  }
  return scored.sort((a, b) => b.score - a.score).map((x) => x.url);
}

function cleanLyrics(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '\n')
    .split('\n').map((l) => decodeHtml(l)).join('\n')
    .replace(/\n{3,}/g, '\n\n').trim();
  return cleaned.length >= 40 ? cleaned : null;
}

export function extractLyrics(html) {
  // 1) MusicGeneratorAI: lyric nằm trong <pre>
  const pres = [...html.matchAll(/<pre[^>]*>([\s\S]*?)<\/pre>/gi)]
    .map((m) => cleanLyrics(m[1])).filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (pres[0] && pres[0].split('\n').length >= 4) return pres[0];

  // 2) OpenMusic (Next.js RSC): "lyrics":"$43" trỏ tới text chunk "43:T<hex>,"
  const ref = html.match(/\\?"lyrics\\?"\s*:\s*\\?"\$([0-9a-f]+)\\?"/i);
  if (ref) {
    const chunkAt = html.search(new RegExp(`(?:^|\\\\n|")${ref[1]}:T[0-9a-f]+,`));
    if (chunkAt >= 0) {
      const rest = html.slice(chunkAt);
      const push = rest.match(/self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/);
      if (push) {
        try {
          const text = JSON.parse(`"${push[1]}"`);
          const cleaned = cleanLyrics(text);
          if (cleaned) return cleaned;
        } catch { /* bỏ qua, thử cách khác */ }
      }
    }
  }

  // 3) JSON field lyrics dạng text thẳng (không phải tham chiếu $)
  for (const m of html.matchAll(/\\?"lyrics\\?"\s*:\s*\\?"((?:\\.|[^"\\]){80,})\\?"/g)) {
    try {
      const value = JSON.parse(`"${m[1].replace(/\\"/g, '"')}"`);
      if (!value.startsWith('$') && value.includes('\n')) {
        const cleaned = cleanLyrics(value);
        if (cleaned) return cleaned;
      }
    } catch { /* tiếp tục */ }
  }

  // 4) MakeBestMusic: lyric là text hiển thị, bắt đầu bằng [Intro/[Verse/[Chorus...
  const visible = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '\n');
  const lines = visible.split('\n').map((l) => decodeHtml(l)).filter(Boolean);
  const start = lines.findIndex((l) => /^\[(intro|verse|chorus|pre-chorus|bridge|outro|hook)/i.test(l));
  if (start >= 0) {
    const stopAt = lines.findIndex((l, i) => i > start && /^(for you|makebestmusic|create professional music|no lyrics|comments|related songs|more from)/i.test(l));
    const collected = lines.slice(start, stopAt > start ? stopAt : start + 300);
    const cleaned = cleanLyrics(collected.join('\n'));
    if (cleaned && cleaned.split('\n').length >= 4) return cleaned;
  }
  return null;
}

export function parseTrack(html, inputUrl) {
  const pageUrl = new URL(inputUrl);
  const siteId = siteForUrl(pageUrl);
  if (!siteId) throw Object.assign(new Error('Site chưa được hỗ trợ'), { code: 'unsupported' });

  let title = meta(html, 'og:title') || firstTagText(html, 'h1') || firstTagText(html, 'title') || 'Untitled';
  let artist = null;
  title = title.replace(/\s*\|\s*(MakeBestMusic|OpenMusic|MusicGeneratorAI|Created by Mureka|Aimusicgen).*$/i, '').trim();
  const by = title.match(/^(.+?)\s+by\s+(.+)$/i);
  if (by && siteId === 'makebestmusic') { title = by[1].trim(); artist = by[2].trim(); }
  if (siteId === 'aimusicgen') {
    const dash = title.match(/^(.+?)\s+—\s+(.+)$/);
    if (dash) { title = dash[1].trim(); artist = dash[2].trim(); }
  }
  if (siteId === 'mureka') {
    const dash = title.match(/^(.+)\s+-\s+([^-]+)$/);
    if (dash) { title = dash[1].trim(); artist = dash[2].trim(); }
  }
  if (/^Lyrics Into Song AI Music Details$/i.test(title)) {
    title = firstTagText(html, 'h1') || title;
  }

  const candidates = audioCandidates(html, siteId, pageUrl);
  const expired = candidates.length === 0 && /song unavailable|audio and cover were removed|expired/i.test(html);
  const audioUrl = candidates[0] || null;
  const ext = audioUrl ? (new URL(audioUrl).pathname.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() || null) : null;
  const id = pageUrl.searchParams.get('shareid')
    || (pageUrl.pathname.match(/[0-9a-f]{8}-[0-9a-f-]{27,}/i) || [])[0]
    || pageUrl.pathname.split('/').filter(Boolean).at(-1)
    || 'track';

  return {
    id: String(id),
    site: siteId,
    siteLabel: SITES[siteId].label,
    title,
    artist,
    coverUrl: meta(html, 'og:image'),
    lyrics: extractLyrics(html),
    sourceUrl: pageUrl.toString(),
    rights: audioUrl ? 'public' : (expired ? 'expired' : 'unsupported'),
    rightsNote: audioUrl
      ? 'Link public; hãy chỉ tải nội dung anh có quyền sử dụng.'
      : (expired ? 'Bài đã hết hạn hoặc bị gỡ audio.' : (SITES[siteId].unsupportedNote || 'Không tìm thấy audio public trong trang; cần spike thêm.')),
    stream: audioUrl ? {
      url: audioUrl,
      protocol: 'progressive',
      codec: ext,
      isLosslessSource: ext === 'wav' || ext === 'flac',
    } : null,
  };
}

export function albumTrackUrls(html, inputUrl) {
  const pageUrl = new URL(inputUrl);
  if (siteForUrl(pageUrl) !== 'aimusicgen' || !/^\/share\/album\//.test(pageUrl.pathname)) return [];
  const urls = [];
  for (const m of html.matchAll(/\/share\/([0-9a-f]{8}-[0-9a-f-]{27,})/gi)) {
    const u = `https://aimusicgen.ai/share/${m[1].toLowerCase()}`;
    if (!urls.includes(u)) urls.push(u);
  }
  return urls.slice(0, 20);
}

export function sanitizeFilename(name, fallback = 'track') {
  const clean = decodeHtml(String(name || ''))
    .replace(/[\\/:*?"<>| -]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 140);
  return clean || fallback;
}

// Minimal ZIP writer (store method, no compression) — đủ cho prototype, không cần dependency.
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

export function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function createZip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
  const dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);

  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename
    local.writeUInt16LE(0, 8); // store
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    chunks.push(local, name, data);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(0, 10);
    cen.writeUInt16LE(dosTime, 12);
    cen.writeUInt16LE(dosDate, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(data.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, name);
    offset += local.length + name.length + data.length;
  }

  const centralSize = central.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, ...central, end]);
}

// WAV không có chuẩn lyric riêng: ghi thêm chunk ID3v2 (USLT) vào RIFF
// để player đọc được lyric, ngoài LIST/INFO mà ffmpeg đã ghi.
function id3Frame(id, payload) {
  const head = Buffer.alloc(10);
  head.write(id, 0, 'ascii');
  head.writeUInt32BE(payload.length, 4);
  return Buffer.concat([head, payload]);
}
function textFrame(id, text) {
  // encoding 1 = UTF-16LE with BOM (ID3v2.3)
  return id3Frame(id, Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from(text, 'utf16le')]));
}
export function embedWavId3(wav, { title, artist, lyrics, cover } = {}) {
  if (!Buffer.isBuffer(wav) || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') return wav;
  if (wav.includes(Buffer.from('USLT')) && (!cover || wav.includes(Buffer.from('APIC')))) return wav;
  const frames = [];
  if (title) frames.push(textFrame('TIT2', title));
  if (artist) frames.push(textFrame('TPE1', artist));
  if (lyrics) {
    const uslt = Buffer.concat([
      Buffer.from([1]), Buffer.from('vie', 'ascii'), Buffer.from([0, 0, 0xff, 0xfe]),
      Buffer.from(lyrics, 'utf16le'),
    ]);
    frames.push(id3Frame('USLT', uslt));
  }
  if (cover?.data?.length && cover.mime) {
    // APIC: encoding 0 (Latin-1 cho mime/desc rỗng), picture type 3 = front cover
    const apic = Buffer.concat([
      Buffer.from([0]), Buffer.from(cover.mime, 'ascii'), Buffer.from([0, 3, 0]), cover.data,
    ]);
    frames.push(id3Frame('APIC', apic));
  }
  if (!frames.length) return wav;
  const tagBody = Buffer.concat(frames);
  const tagHead = Buffer.alloc(10);
  tagHead.write('ID3', 0, 'ascii');
  tagHead[3] = 3; // v2.3
  tagHead[6] = (tagBody.length >> 21) & 0x7f;
  tagHead[7] = (tagBody.length >> 14) & 0x7f;
  tagHead[8] = (tagBody.length >> 7) & 0x7f;
  tagHead[9] = tagBody.length & 0x7f;
  const tag = Buffer.concat([tagHead, tagBody]);
  const chunkHead = Buffer.alloc(8);
  chunkHead.write('id3 ', 0, 'ascii');
  chunkHead.writeUInt32LE(tag.length, 4);
  const chunk = Buffer.concat([chunkHead, tag, tag.length % 2 ? Buffer.from([0]) : Buffer.alloc(0)]);

  // Chèn chunk id3 ngay trước chunk data
  let offset = 12;
  let insertAt = wav.length;
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === 'data') { insertAt = offset; break; }
    offset += 8 + size + (size % 2);
  }
  const out = Buffer.concat([wav.subarray(0, insertAt), chunk, wav.subarray(insertAt)]);
  out.writeUInt32LE(out.length - 8, 4);
  return out;
}


export function detectImageType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.toString('ascii',0,4)==='RIFF' && buf.toString('ascii',8,12)==='WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}
