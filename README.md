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
