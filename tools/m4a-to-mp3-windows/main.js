const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const EXTS = new Set(['.m4a', '.aac', '.mp4', '.wav', '.ogg', '.flac', '.opus', '.wma', '.mp3']);
let win;

function ffmpegPath() {
  const bundled = app.isPackaged
    ? path.join(process.resourcesPath, 'ffmpeg.exe')
    : path.join(__dirname, 'assets', 'ffmpeg.exe');
  return fs.existsSync(bundled) ? bundled : 'ffmpeg';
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
function collect(inputs, outputRoot) {
  const jobs = []; const used = new Set();
  const add = (src, dest) => {
    let cand = dest; let n = 2;
    while (used.has(cand.toLowerCase())) { cand = dest.replace(/\.mp3$/i, ` (${n++}).mp3`); }
    used.add(cand.toLowerCase()); jobs.push({ src, dest: cand });
  };
  const walk = (dir, base) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!p.startsWith(outputRoot)) walk(p, base); }
      else if (EXTS.has(path.extname(e.name).toLowerCase())) {
        add(p, path.join(outputRoot, path.basename(base), path.relative(base, p).replace(/\.[^.]+$/, '.mp3')));
      }
    }
  };
  for (const input of inputs) {
    const st = fs.statSync(input);
    if (st.isDirectory()) walk(input, input);
    else if (EXTS.has(path.extname(input).toLowerCase())) {
      add(input, path.join(outputRoot, path.basename(input).replace(/\.[^.]+$/, '.mp3')));
    }
  }
  return jobs;
}
function log(msg) { win.webContents.send('log', msg); }
async function convertOne(job, bitrate, overwrite) {
  const { src, dest } = job;
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0 && !overwrite) { log(`Bỏ qua (đã có): ${path.basename(dest)}`); return 'skip'; }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const lyricPath = src.replace(/\.[^.]+$/, '.txt');
  const lrcPath = src.replace(/\.[^.]+$/, '.lrc');
  let lyrics = '';
  if (fs.existsSync(lyricPath)) lyrics = fs.readFileSync(lyricPath, 'utf8');
  else if (fs.existsSync(lrcPath)) lyrics = fs.readFileSync(lrcPath, 'utf8');
  const synced = lyrics ? parseLrc(lyrics) : null;
  const plain = synced ? synced.map((l) => l.text).join('\n') : lyrics.trim();
  const tmp = dest + '.part.mp3';
  for (const withCover of [true, false]) {
    const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-map', '0:a:0'];
    if (withCover) args.push('-map', '0:v:0?', '-c:v', 'copy', '-disposition:v:0', 'attached_pic');
    args.push('-map_metadata', '0');
    if (plain) args.push('-metadata', `lyrics=${plain}`);
    if (path.extname(src).toLowerCase() === '.mp3') args.push('-c:a', 'copy');
    else args.push('-c:a', 'libmp3lame', '-b:a', `${bitrate}k`);
    args.push('-id3v2_version', '3', tmp);
    const ok = await new Promise((resolve) => {
      const child = spawn(ffmpegPath(), args);
      child.on('error', () => resolve(false));
      child.on('close', (code) => resolve(code === 0 && fs.existsSync(tmp) && fs.statSync(tmp).size > 0));
    });
    if (ok) {
      if (synced) fs.writeFileSync(tmp, addSyltFrame(fs.readFileSync(tmp), synced));
      fs.renameSync(tmp, dest);
      log(`Xong: ${path.basename(src)} -> ${path.basename(dest)}${plain ? ' (đã gắn lyric)' : ''}`);
      return 'ok';
    }
    try { fs.unlinkSync(tmp); } catch {}
  }
  log(`LỖI: ${src}`);
  return 'fail';
}

ipcMain.handle('pick', async (_e, kind) => {
  const props = kind === 'folder' ? ['openDirectory', 'multiSelections']
    : kind === 'output' ? ['openDirectory', 'createDirectory']
    : ['openFile', 'multiSelections'];
  const r = await dialog.showOpenDialog(win, { properties: props });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('convert', async (_e, { inputs, output, bitrate, overwrite }) => {
  const outputRoot = output || path.join(path.dirname(inputs[0]), 'mp3-converted');
  const jobs = collect(inputs, outputRoot);
  log(`Tìm thấy ${jobs.length} file. Đầu ra: ${outputRoot} | ${bitrate} kbps`);
  const results = { ok: 0, skip: 0, fail: 0 };
  let idx = 0;
  async function worker() {
    while (idx < jobs.length) {
      const job = jobs[idx++];
      results[await convertOne(job, bitrate, overwrite)]++;
      win.webContents.send('progress', { done: results.ok + results.skip + results.fail, total: jobs.length });
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  log(`Hoàn tất: ${results.ok} xong, ${results.skip} bỏ qua, ${results.fail} lỗi.`);
  return results;
});

app.whenReady().then(() => {
  win = new BrowserWindow({ width: 760, height: 620, webPreferences: { nodeIntegration: true, contextIsolation: false } });
  win.loadFile('index.html');
  win.setMenuBarVisibility(false);
});
app.on('window-all-closed', () => app.quit());
