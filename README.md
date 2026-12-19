# AI Music Downloader — Prototype Đợt A

Webapp tải nhạc AI từ link public: **OpenMusic, MusicGeneratorAI, MakeBestMusic, AIMusicGen (bài lẻ + album), Mureka**. Suno/Loudly được nhận diện nhưng báo unsupported kèm lý do (Suno chỉ tải qua nút Download chính thức theo quota; Loudly chưa lộ audio public). Live: https://ai-music-downloader.vercel.app
Không cần cài dependency; cần Node.js >= 20 và `ffmpeg` nếu muốn convert MP3/WAV.

## Chạy

```bash
cd ai-music-downloader-prototype
npm test
npm start
# mở http://localhost:4173
```

## Luồng hoạt động

1. User dán một hoặc nhiều link public (mỗi dòng một link).
2. `POST /api/resolve` — server kiểm tra domain theo allowlist, đọc trang public, trích title/artist/cover và audio public mà trang tự công bố (og:audio hoặc file audio trên CDN chính thức của site).
3. UI hiện danh sách, user tick chọn bài và định dạng: gốc / MP3 / WAV (converted nếu nguồn nén).
4. `POST /api/download` — server tự resolve lại từ `sourceUrl` (không tin URL media do client gửi), tải file, convert bằng ffmpeg nếu cần, đóng ZIP và stream về. Không lưu file trên server.

## Kết quả spike 19/12/2026

- **MakeBestMusic:** trang shared-music có og:title/og:image; audio MP3 duy nhất trên `resource.makebestmusic.com/audio/<ngày>/<uuid>.mp3`. Link mẫu của anh Tiến resolve đúng title/artist.
- **OpenMusic:** link `?shareid=` redirect sang `/song/<id>`, có og:audio MP3 trên `cdn-media.openmusic.ai`; phải loại các file `/showcases/` lẫn trong trang.
- **MusicGeneratorAI:** trang `/music/<uuid>` nhúng file trên `r2.musicgeneratorai.com` (mp3/m4a); bài hết hạn không còn audio và hiện trạng thái unavailable — adapter trả `expired`.

## Giới hạn prototype

- Chỉ link public đơn lẻ; chưa có playlist/workspace/album (Đợt B extension).
- ZIP dùng phương thức store (không nén) để tránh dependency.
- Chỉ dùng cho nội dung user có quyền sử dụng; tôn trọng ToS/quota/licence của từng site. Không nhận cookie/token, không bẻ DRM/paywall.

## Lyric

- Resolve trích lyric từ trang public: MakeBestMusic (text hiển thị), OpenMusic (Next.js RSC text chunk), MusicGeneratorAI (`<pre>`).
- Khi tải, lyric được **gắn vào file**: MP3 dạng ID3 USLT (không re-encode nếu giữ định dạng gốc), WAV dạng chunk ID3 USLT + LIST/INFO comment, M4A dạng metadata lyrics.
- ZIP còn kèm file `.txt` cùng tên chứa lyric để phòng player không đọc tag.
- UI có checkbox bật/tắt gắn lyric (mặc định bật) và xem trước lyric từng bài.

## Cover art (v2)

- Cover lấy từ `og:image`, chỉ fetch từ cover host trong allowlist của từng site, kiểm tra magic bytes JPEG/PNG/WebP, tối đa 5MB; cover lỗi không chặn tải nhạc.
- MP3/M4A: gắn bằng ffmpeg `attached_pic` (ID3 APIC với MP3), không re-encode audio khi giữ định dạng gốc.
- WAV: ghi frame APIC (front cover) vào chunk ID3 cùng USLT lyric.
- UI có checkbox bật/tắt gắn cover (mặc định bật) và badge có/chưa thấy cover.

## Cập nhật 19/12/2026

- **Extension Workspace Helper v0.3.0** (`extension/`): quét workspace/library đang mở trong phiên đăng nhập của user, tick chọn bài; Suno mở từng bài để bấm Download chính thức theo quota (không giải mã stream, không né quota, không đọc cookie/token), các site còn lại gửi sang webapp; hàng đợi Suno gom link qua nhiều workspace, chống trùng, nhớ tiến độ; tải lyric các bài đã chọn thành ZIP chứa `.txt` từng bài (tối đa 50 bài/đợt, bài không lộ lyric được liệt kê riêng).
- **Convert M4A → MP3** (`/convert.html`, `POST /api/convert`): nhiều file, 128–320 kbps, giữ metadata + cover, tối đa 60 MB/file, không lưu file trên server. Chọn thêm file lyric `.txt`/`.lrc` cùng tên với file nhạc để gắn lyric vào MP3 (USLT; lyric có mốc thời gian gắn thêm SYLT đồng bộ) cho player như JetAudio hiện lời.
- **Convert hàng loạt trên máy** (`tools/m4a-to-mp3-batch/`): Python + ffmpeg, kéo thả thư mục, giữ cấu trúc thư mục/metadata/cover, gắn lyric cùng tên, bỏ qua file đã convert.
- **Windows app** (`tools/m4a-to-mp3-windows/`): Electron app đóng gói `.exe` kèm ffmpeg, kéo thả thư mục/file, convert song song, gắn lyric cùng tên. Xem README trong thư mục để build.
