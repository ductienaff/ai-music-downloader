const WEBAPP = 'https://ai-music-downloader.vercel.app/';
const $ = (id) => document.getElementById(id);
let items = [];

function setStatus(t) { $('status').textContent = t; }

// Hàm chạy trong tab đang mở (phiên đăng nhập của chính anh Tiến).
// Chỉ đọc link hiển thị trên trang; không đọc cookie/token, không giải mã stream.
function scanPage() {
  const patterns = [
    [/aimusicgen\.ai\/share\/(album\/)?[a-z0-9-]+/i, 'AIMusicGen'],
    [/mureka\.ai\/(?:[a-z-]+\/)?song-detail\/[a-z0-9]+/i, 'Mureka'],
    [/makebestmusic\.com\/app\/shared-music\/[0-9a-f-]+/i, 'MakeBestMusic'],
    [/openmusic\.ai\/(song\/[a-z0-9]+|ai-music-generator\?shareid=[a-z0-9]+)/i, 'OpenMusic'],
    [/musicgeneratorai\.com\/music\/[0-9a-f-]+/i, 'MusicGeneratorAI'],
    [/suno\.com\/(?:(?:song|playlist)\/[0-9a-f-]+|s\/[a-z0-9]+)/i, 'Suno'],
    [/loudly\.com\/music\/song\/[^\s"']+/i, 'Loudly'],
  ];
  const seen = new Map();
  const add = (url, site, title) => {
    try {
      const u = new URL(url, location.href);
      u.hash = '';
      const key = u.toString();
      if (!seen.has(key)) seen.set(key, { url: key, site, title: (title || '').trim().slice(0, 90) });
    } catch { /* bỏ qua */ }
  };
  for (const a of document.querySelectorAll('a[href]')) {
    for (const [re, site] of patterns) {
      if (re.test(a.href)) { add(a.href, site, a.textContent); break; }
    }
  }
  // Link trang hiện tại nếu nó là một bài/album
  for (const [re, site] of patterns) {
    if (re.test(location.href)) add(location.href, site, document.title);
  }
  // Suno workspace đôi khi render thẻ bài hát không kèm thẻ <a> thật;
  // quét thêm HTML của chính trang đang mở để không sót bài.
  if (/(^|\.)suno\.com$/i.test(location.hostname)) {
    const html = document.documentElement.innerHTML;
    const re = /(?:https?:\/\/(?:www\.)?suno\.com)?\/(?:song|playlist)\/[0-9a-f]{8}-[0-9a-f-]{27,}|(?:https?:\/\/(?:www\.)?suno\.com)?\/s\/[A-Za-z0-9]{6,}/g;
    for (const m of html.matchAll(re)) add(m[0], 'Suno', '');
  }
  return [...seen.values()].slice(0, 100);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function render() {
  const list = $('list');
  if (!items.length) {
    list.innerHTML = '<p>Không thấy link bài hát nào trên trang này. Anh thử cuộn trang để tải thêm bài rồi quét lại, hoặc mở đúng trang workspace/library nhé.</p>';
  } else {
    list.innerHTML = items.map((it, i) => `
      <label class="item">
        <input type="checkbox" data-index="${i}" checked>
        <span class="badge">${esc(it.site)}</span>
        <span>${it.title ? esc(it.title) + '<br>' : ''}${esc(it.url)}</span>
      </label>`).join('');
  }
  const has = items.length > 0;
  $('send').disabled = !has;
  $('copy').disabled = !has;
  $('openSuno').disabled = !items.some((i) => i.site === 'Suno');
  $('queueAdd').disabled = !items.some((i) => i.site === 'Suno');
  $('lyricZip').disabled = !has;
  $('all').disabled = !has;
  $('none').disabled = !has;
}

function selected() {
  return [...document.querySelectorAll('#list input[type=checkbox]:checked')]
    .map((b) => items[Number(b.dataset.index)]);
}

$('scan').onclick = async () => {
  setStatus('Em đang quét trang…');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scanPage });
    items = result || [];
    render();
    const suno = items.some((i) => i.site === 'Suno');
    setStatus(`Tìm thấy ${items.length} link.${suno ? ' Riêng Suno: webapp sẽ báo cần tải bằng nút Download chính thức theo quota.' : ''}`);
  } catch (e) {
    setStatus(`Không quét được trang này: ${e.message}`);
  }
};
$('all').onclick = () => document.querySelectorAll('#list input[type=checkbox]').forEach((b) => { b.checked = true; });
$('none').onclick = () => document.querySelectorAll('#list input[type=checkbox]').forEach((b) => { b.checked = false; });
$('copy').onclick = async () => {
  const sel = selected();
  await navigator.clipboard.writeText(sel.map((i) => i.url).join('\n'));
  setStatus(`Đã copy ${sel.length} link.`);
};
$('send').onclick = async () => {
  const all = selected();
  const sel = all.slice(0, 20);
  if (!sel.length) return setStatus('Anh tick chọn ít nhất một bài nhé.');
  const url = `${WEBAPP}?urls=${encodeURIComponent(sel.map((i) => i.url).join('\n'))}`;
  await chrome.tabs.create({ url });
  setStatus(`Đã gửi ${sel.length} link sang webapp.${all.length > sel.length ? ` Còn ${all.length - sel.length} link chưa gửi (mỗi đợt tối đa 20), anh gửi tiếp đợt sau nhé.` : ''}`);
};

$('openSuno').onclick = async () => {
  const all = selected().filter((i) => i.site === 'Suno');
  const sel = all.slice(0, 10);
  if (!sel.length) return setStatus('Anh tick chọn ít nhất một bài Suno nhé.');
  for (const item of sel) await chrome.tabs.create({ url: item.url, active: false });
  setStatus(`Đã mở ${sel.length} bài Suno ở tab mới.${all.length > sel.length ? ` Còn ${all.length - sel.length} bài chưa mở (mỗi đợt tối đa 10 tab), anh mở tiếp đợt sau nhé.` : ''} Anh bấm nút Download chính thức trong từng bài nhé; mỗi lượt tải tính vào quota gói của anh.`);
};


// Hàng đợi tải Suno cho thư viện lớn: gom link qua nhiều workspace/đợt quét,
// nhớ bài nào đã xong để không tải trùng. Bài đã unlock: tải bằng
// Download All theo đợt lớn trong Suno rồi đánh dấu ở đây; bài chưa unlock:
// mở từng đợt 10 bài để bấm Download chính thức.
// Đợt vừa mở/vừa đánh dấu được lưu xuống storage vì popup đóng lại là
// mất biến trong bộ nhớ — mở lại popup vẫn đánh dấu/hoàn tác được.
async function loadQueue() {
  const { sunoQueue = [] } = await chrome.storage.local.get('sunoQueue');
  return sunoQueue;
}
async function saveQueue(q) { await chrome.storage.local.set({ sunoQueue: q }); showQueue(q); }
async function loadLastBatch() {
  const { sunoLastBatch = [] } = await chrome.storage.local.get('sunoLastBatch');
  return sunoLastBatch;
}
async function saveLastBatch(urls) { await chrome.storage.local.set({ sunoLastBatch: urls }); }
function showQueue(q) {
  const done = q.filter((x) => x.done).length;
  $('queueInfo').textContent = q.length
    ? `Hàng đợi Suno: ${done}/${q.length} bài đã xong, còn ${q.length - done} bài.`
    : 'Hàng đợi Suno đang trống.';
}
loadQueue().then(showQueue);
$('queueAdd').onclick = async () => {
  const q = await loadQueue();
  const known = new Set(q.map((x) => x.url));
  let added = 0;
  for (const i of selected().filter((x) => x.site === 'Suno')) {
    if (!known.has(i.url)) { q.push({ url: i.url, title: i.title || '', done: false }); added++; }
  }
  await saveQueue(q);
  setStatus(`Đã thêm ${added} bài mới vào hàng đợi (bài trùng tự bỏ qua). Anh quét tiếp workspace khác rồi thêm nữa cũng được.`);
};
$('queueNext').onclick = async () => {
  const q = await loadQueue();
  const batch = q.filter((x) => !x.done).slice(0, 10);
  if (!batch.length) return setStatus('Hàng đợi không còn bài nào chưa tải anh nhé.');
  await saveLastBatch(batch.map((x) => x.url));
  for (const item of batch) await chrome.tabs.create({ url: item.url, active: false });
  setStatus(`Đã mở đợt ${batch.length} bài tiếp theo. Anh tải xong thì mở lại extension, bấm "Đánh dấu đợt vừa mở đã tải xong" nhé.`);
};
$('queueDone').onclick = async () => {
  const urls = new Set(await loadLastBatch());
  if (!urls.size) return setStatus('Anh mở một đợt trong hàng đợi trước nhé.');
  const q = await loadQueue();
  let marked = 0;
  for (const x of q) if (urls.has(x.url) && !x.done) { x.done = true; marked++; }
  await saveQueue(q);
  setStatus(`Đã ghi nhận ${marked} bài của đợt này xong. Anh đi tiếp đợt sau là đúng chỗ cũ. Bấm nhầm thì bấm "Hoàn tác đợt vừa đánh dấu".`);
};
$('queueMarkBatch').onclick = async () => {
  const size = Math.min(500, Math.max(1, Number($('batchSize').value) || 50));
  const q = await loadQueue();
  const batch = q.filter((x) => !x.done).slice(0, size);
  if (!batch.length) return setStatus('Hàng đợi không còn bài nào chưa tải anh nhé.');
  const urls = new Set(batch.map((x) => x.url));
  for (const x of q) if (urls.has(x.url)) x.done = true;
  await saveLastBatch([...urls]);
  await saveQueue(q);
  const left = q.filter((x) => !x.done).length;
  setStatus(`Đã đánh dấu ${batch.length} bài tiếp theo là đã tải bằng Download All. Còn ${left} bài chưa xong. Bấm nhầm thì bấm "Hoàn tác đợt vừa đánh dấu" nhé.`);
};
$('queueUndo').onclick = async () => {
  const urls = new Set(await loadLastBatch());
  if (!urls.size) return setStatus('Chưa có đợt nào để hoàn tác anh nhé.');
  const q = await loadQueue();
  let restored = 0;
  for (const x of q) if (urls.has(x.url) && x.done) { x.done = false; restored++; }
  await saveLastBatch([]);
  await saveQueue(q);
  setStatus(`Đã hoàn tác ${restored} bài về trạng thái chưa tải.`);
};
$('queueExport').onclick = async () => {
  const q = await loadQueue();
  if (!q.length) return setStatus('Hàng đợi đang trống anh nhé.');
  const lines = q.map((x) => `${x.done ? 'xong' : 'chua'}\t${x.title || ''}\t${x.url}`);
  await navigator.clipboard.writeText(lines.join('\n'));
  setStatus(`Đã copy ${q.length} dòng hàng đợi. Anh dán vào file ghi chú/Excel để sao lưu tiến độ nhé.`);
};


// Tải lyric các bài đã chọn thành ZIP chứa .txt từng bài.
// Đọc trang bài hát trong chính phiên đăng nhập của anh (credentials: include),
// không đọc cookie/token. Bài nào trang không lộ lyric sẽ liệt kê ở file _khong-co-lyric.txt.
const CRC_TABLE = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function makeZip(files) {
  const enc = new TextEncoder(); const chunks = []; const central = []; let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name); const data = enc.encode(f.text); const crc = crc32(data);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x0800, true);
    head.setUint32(14, crc, true); head.setUint32(18, data.length, true); head.setUint32(22, data.length, true);
    head.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(head.buffer), name, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
    cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true); cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cenSize = central.reduce((a, c) => a + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
function extractLyrics(html) {
  const unesc = (t) => t.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\u003c/g, '<').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  // JSON lyrics/prompt dạng text nhiều dòng (Suno, AIMusicGen, OpenMusic...)
  for (const key of ['lyrics', 'prompt']) {
    const re = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.){80,})"`, 'g');
    for (const m of html.matchAll(re)) {
      const t = unesc(m[1]).trim();
      if (t.includes('\n') && !t.startsWith('$')) return t;
    }
  }
  // Khối <pre> chứa lyric (MusicGeneratorAI)
  for (const m of html.matchAll(/<pre[^>]*>([\s\S]{80,}?)<\/pre>/gi)) {
    const t = unesc(m[1].replace(/<[^>]+>/g, '')).trim();
    if (t.includes('\n')) return t;
  }
  // Text hiển thị bắt đầu bằng [Intro]/[Verse]/[Chorus] (MakeBestMusic, Mureka)
  const text = unesc(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '));
  const start = text.search(/\[(Intro|Verse|Chorus|Bridge|Outro|Pre-Chorus)/i);
  if (start >= 0) {
    let t = text.slice(start);
    const stop = t.search(/\n\s*(For You|Related|Comments|No lyrics|More from)/i);
    if (stop > 0) t = t.slice(0, stop);
    t = t.split('\n').map((x) => x.trim()).filter(Boolean).join('\n').trim();
    if (t.length > 80) return t;
  }
  return null;
}
$('lyricZip').onclick = async () => {
  const all = selected();
  const sel = all.slice(0, 50);
  if (!sel.length) return setStatus('Anh tick chọn ít nhất một bài nhé.');
  $('lyricZip').disabled = true;
  const files = []; const missing = []; const used = new Map();
  for (let i = 0; i < sel.length; i++) {
    setStatus(`Em đang lấy lyric ${i + 1}/${sel.length}: ${sel[i].title || sel[i].url}`);
    try {
      const res = await fetch(sel[i].url, { credentials: 'include' });
      const html = await res.text();
      const title = (html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i)?.[1] || sel[i].title || `bai-${i + 1}`)
        .replace(/\s*[|·-]\s*(Suno|AIMusicGen|Mureka|OpenMusic|MakeBestMusic|MusicGeneratorAI).*$/i, '').trim();
      const lyrics = extractLyrics(html);
      if (!lyrics) { missing.push(`${title}\n${sel[i].url}`); continue; }
      let base = title.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim() || `bai-${i + 1}`;
      const n = (used.get(base.toLowerCase()) || 0) + 1; used.set(base.toLowerCase(), n);
      if (n > 1) base = `${base} (${n})`;
      files.push({ name: `${base}.txt`, text: `${title}\nSource: ${sel[i].url}\n\n${lyrics}\n` });
    } catch (e) { missing.push(`${sel[i].url}\nLỗi: ${e.message}`); }
  }
  if (missing.length) files.push({ name: '_khong-co-lyric.txt', text: `Các bài không lấy được lyric từ trang bài hát:\n\n${missing.join('\n\n')}\n` });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(makeZip(files));
  a.download = 'lyrics.zip';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setStatus(`Xong rồi anh: ${files.length - (missing.length ? 1 : 0)}/${sel.length} bài có lyric trong ZIP.${missing.length ? ` ${missing.length} bài không lộ lyric, em liệt kê trong _khong-co-lyric.txt.` : ''}${all.length > sel.length ? ` Còn ${all.length - sel.length} bài chưa làm (mỗi đợt tối đa 50).` : ''}`);
  $('lyricZip').disabled = false;
};
