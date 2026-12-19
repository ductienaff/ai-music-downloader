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
    [/suno\.com\/(song|playlist)\/[0-9a-f-]+/i, 'Suno'],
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
  return [...seen.values()].slice(0, 100);
}

function render() {
  const list = $('list');
  if (!items.length) {
    list.innerHTML = '<p>Không thấy link bài hát nào trên trang này. Anh thử cuộn trang để tải thêm bài rồi quét lại, hoặc mở đúng trang workspace/library nhé.</p>';
  } else {
    list.innerHTML = items.map((it, i) => `
      <label class="item">
        <input type="checkbox" data-index="${i}" checked>
        <span class="badge">${it.site}</span>
        <span>${it.title ? it.title + '<br>' : ''}${it.url}</span>
      </label>`).join('');
  }
  const has = items.length > 0;
  $('send').disabled = !has;
  $('copy').disabled = !has;
  $('openSuno').disabled = !items.some((i) => i.site === 'Suno');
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
  const sel = selected().slice(0, 20);
  if (!sel.length) return setStatus('Anh tick chọn ít nhất một bài nhé.');
  const url = `${WEBAPP}?urls=${encodeURIComponent(sel.map((i) => i.url).join('\n'))}`;
  await chrome.tabs.create({ url });
  setStatus(`Đã gửi ${sel.length} link sang webapp.`);
};

$('openSuno').onclick = async () => {
  const sel = selected().filter((i) => i.site === 'Suno').slice(0, 10);
  if (!sel.length) return setStatus('Anh tick chọn ít nhất một bài Suno nhé.');
  for (const item of sel) await chrome.tabs.create({ url: item.url, active: false });
  setStatus(`Đã mở ${sel.length} bài Suno ở tab mới. Anh bấm nút Download chính thức trong từng bài nhé; mỗi lượt tải tính vào quota gói của anh.`);
};
