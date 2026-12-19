# Extension Workspace Helper (MVP)

Quét trang workspace/library đang mở trong phiên đăng nhập của chính bạn,
gom link bài hát/album public, tick chọn rồi gửi sang webapp
https://ai-music-downloader.vercel.app để tải ZIP kèm lyric + cover art.

Nguyên tắc: không đọc/lưu/gửi cookie hay token, không giải mã stream,
không né quota tải của từng site. Suno chỉ được nhận diện và hướng dẫn
tải bằng nút Download chính thức.

## Cài thử (Chrome/Edge/Brave)
1. Mở `chrome://extensions`, bật **Developer mode**.
2. Bấm **Load unpacked**, chọn thư mục `extension/` này.
3. **Suno workspace trước:** mở workspace/library Suno của bạn (cuộn trang
   để tải thêm bài nếu cần), bấm biểu tượng extension, chọn **Quét trang
   này**, tick các bài muốn tải rồi **Mở bài Suno đã chọn để tải chính
   thức**. Extension mở từng bài ở tab mới; bạn bấm nút **Download** chính
   thức của Suno trong từng bài. Mỗi lượt tải tính vào quota gói của bạn
   (Free/Pro/Premier khác nhau) — extension không né quota, không giải mã
   stream.
4. Các site khác (AIMusicGen, Mureka, MakeBestMusic, OpenMusic,
   MusicGeneratorAI): quét, tick bài rồi **Gửi sang webapp để tải** kèm
   lyric + cover art.
