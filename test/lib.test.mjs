import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTrack, sanitizeFilename, createZip } from '../lib.mjs';

test('MakeBestMusic: lấy title, artist, cover và audio theo uuid', () => {
  const html = `
    <meta property="og:title" content="Kẻ Mộng Du Viết Nhạc(2) by Tien Coder | MakeBestMusic">
    <meta property="og:image" content="https://resource.makebestmusic.com/image/2026/12/18/bead4e4f-64cc-4805-b96e-c9d60fcde125.jpeg">
    <script>{"audio":"https://resource.makebestmusic.com/audio/2026/12/18/bead4e4f-64cc-4805-b96e-c9d60fcde125.mp3"}</script>`;
  const track = parseTrack(html, 'https://makebestmusic.com/app/shared-music/bead4e4f-64cc-4805-b96e-c9d60fcde125');
  assert.equal(track.title, 'Kẻ Mộng Du Viết Nhạc(2)');
  assert.equal(track.artist, 'Tien Coder');
  assert.equal(track.stream.codec, 'mp3');
  assert.equal(track.rights, 'public');
});

test('OpenMusic: ưu tiên og:audio, bỏ showcase', () => {
  const html = `
    <meta property="og:title" content="Tiago">
    <meta property="og:audio" content="https://cdn-media.openmusic.ai/openmusic/ugc/songs/main.mp3">
    <script>https://cdn-media.openmusic.ai/openmusic/showcases/demo.mp3</script>`;
  const track = parseTrack(html, 'https://www.openmusic.ai/ai-music-generator?shareid=EKvmXaBuJi');
  assert.equal(track.stream.url, 'https://cdn-media.openmusic.ai/openmusic/ugc/songs/main.mp3');
});

test('MusicGeneratorAI: hết hạn khi không có audio', () => {
  const track = parseTrack('<h1>Old Song</h1><p>Song unavailable. Audio and cover were removed.</p>',
    'https://musicgeneratorai.com/music/574f90f7-c69c-4ecf-82a7-ac21ef064715');
  assert.equal(track.rights, 'expired');
  assert.equal(track.stream, null);
});

test('sanitizeFilename và ZIP', () => {
  assert.equal(sanitizeFilename('a/b:c*?'), 'a b c');
  const zip = createZip([{ name: 'a.txt', data: Buffer.from('hello') }]);
  assert.equal(zip.subarray(0, 4).toString('hex'), '504b0304');
  assert.ok(zip.includes(Buffer.from('a.txt')));
});

test('lyric: MakeBestMusic text hiển thị, MusicGeneratorAI pre, OpenMusic RSC', async () => {
  const { extractLyrics } = await import('../lib.mjs');
  const mbm = extractLyrics('<div>[Intro]</div><div>Dòng một của bài hát này</div><div>Dòng hai tiếp theo ở đây</div><div>[Chorus]</div><div>Điệp khúc vang lên thật xa</div><div>For You</div><div>footer</div>');
  assert.match(mbm, /Dòng một/);
  assert.doesNotMatch(mbm, /footer/);
  const mg = extractLyrics('<pre>[Verse]\nLine one is here now\nLine two follows it\n[Chorus]\nSing it loud and clear</pre>');
  assert.match(mg, /Sing it loud/);
  const om = extractLyrics(String.raw`<script>self.__next_f.push([1,"43:T10,\"])</script><script>self.__next_f.push([1,"(Intro)\nLinha um da canção\nLinha dois a seguir\n(Refrão)\nCanta bem alto agora"])</script><script>{\"lyrics\":\"$43\"}</script>`);
  assert.match(om, /Canta bem alto/);
});


test('cover: detectImageType và APIC trong WAV', async () => {
  const { detectImageType, embedWavId3 } = await import('../lib.mjs');
  const jpg = Buffer.concat([Buffer.from([0xff,0xd8,0xff,0xe0]), Buffer.alloc(20)]);
  assert.equal(detectImageType(jpg).mime, 'image/jpeg');
  assert.equal(detectImageType(Buffer.from('not an image at all')), null);
  const wav = Buffer.alloc(44);
  wav.write('RIFF',0); wav.writeUInt32LE(36,4); wav.write('WAVE',8);
  wav.write('fmt ',12); wav.writeUInt32LE(16,16); wav.write('data',36); wav.writeUInt32LE(0,40);
  const out = embedWavId3(wav, { title:'T', lyrics:'la la', cover:{ data: jpg, mime:'image/jpeg' } });
  assert.ok(out.includes(Buffer.from('APIC')));
  assert.ok(out.includes(Buffer.from('USLT')));
  assert.equal(out.readUInt32LE(4), out.length - 8);
});
