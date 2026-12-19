const SAMPLE = 'https://makebestmusic.com/app/shared-music/bead4e4f-64cc-4805-b96e-c9d60fcde125';
const $ = (id) => document.getElementById(id);
let tracks = [];

$('sample').onclick = () => { $('urls').value = SAMPLE; };

function setStatus(text) { $('status').textContent = text; }
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

$('resolve').onclick = async () => {
  const urls = $('urls').value.split(/\s+/).map((x) => x.trim()).filter(Boolean);
  if (!urls.length) return setStatus('Anh dán ít nhất một link giúp em nhé.');
  $('resolve').disabled = true;
  setStatus(`Em đang đọc ${urls.length} link…`);
  try {
    const res = await fetch('/api/resolve', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ urls }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Resolve thất bại');
    tracks = data.tracks;
    $('result').hidden = false;
    $('resultTitle').textContent = `Danh sách bài (${tracks.length})`;
    $('tracks').innerHTML = tracks.map((t, i) => `
      <div class="track">
        <input type="checkbox" data-index="${i}" ${t.stream ? 'checked' : 'disabled'} aria-label="Chọn ${esc(t.title)}">
        ${t.coverUrl ? `<img src="${esc(t.coverUrl)}" alt="">` : '<img alt="">'}
        <div class="meta">
          <div class="title">${esc(t.title)}</div>
          <div>${t.artist ? `${esc(t.artist)} · ` : ''}<span class="badge">${esc(t.siteLabel)}</span>
          <span class="badge">${esc(t.rights)}</span>
          ${t.stream ? `<span class="badge">${esc(t.stream.codec || 'audio')}</span>` : ''}
          <span class="badge">${t.lyrics ? 'có lyric' : 'chưa thấy lyric'}</span>
          <span class="badge">${t.coverUrl ? 'có cover' : 'chưa thấy cover'}</span></div>
          <div class="note">${esc(t.rightsNote)}</div>
          ${!t.stream && /^https:\/\//.test(t.sourceUrl || '') ? `<div><a class="open-original" href="${esc(t.sourceUrl)}" target="_blank" rel="noopener noreferrer">Mở bài trên ${esc(t.siteLabel)} để bấm Download chính thức</a></div>` : ''}
          ${t.lyrics ? `<details><summary>Xem lyric</summary><pre>${esc(t.lyrics)}</pre></details>` : ''}
        </div>
      </div>`).join('') || '<p>Không đọc được bài nào.</p>';
    $('errors').innerHTML = data.errors.map((e) =>
      `<div class="error">${esc(e.input)}<br><strong>${esc(e.code)}:</strong> ${esc(e.message)}</div>`).join('');
    setStatus(`Xong rồi anh: ${tracks.filter((t) => t.stream).length}/${urls.length} link tải được.`);
  } catch (e) {
    setStatus(`Có lỗi: ${e.message}`);
  } finally {
    $('resolve').disabled = false;
  }
};

$('download').onclick = async () => {
  const items = [...document.querySelectorAll('#tracks input[type=checkbox][data-index]:checked')].map((box) => {
    const t = tracks[Number(box.dataset.index)];
    return { sourceUrl: t.sourceUrl, filename: t.artist ? `${t.artist} - ${t.title}` : t.title };
  });
  if (!items.length) return setStatus('Anh tick chọn ít nhất một bài nhé.');
  $('download').disabled = true;
  setStatus(`Em đang đóng gói ${items.length} bài vào ZIP…`);
  try {
    const res = await fetch('/api/download', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items, format: $('format').value, includeLyrics: $('includeLyrics').checked, includeCover: $('includeCover').checked }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Download thất bại');
    }
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ai-music.zip';
    a.click();
    URL.revokeObjectURL(a.href);
    setStatus('ZIP xong rồi anh Tiến, anh kiểm tra thư mục Downloads nhé.');
  } catch (e) {
    setStatus(`Có lỗi: ${e.message}`);
  } finally {
    $('download').disabled = false;
  }
};

// Extension gửi link qua ?urls=... : điền sẵn và đọc luôn cho anh.
const preset = new URLSearchParams(location.search).get('urls');
if (preset) {
  $('urls').value = preset;
  $('resolve').click();
}
