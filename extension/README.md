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

## Bài Suno đã unlock download

Bài đã từng tải chính thức (đã unlock) thì tải lại không tính thêm quota.
Trong workspace/library, giữ Ctrl để chọn từng bài hoặc Shift để chọn một
dải, chuột phải một bài đã chọn, chọn **Download All**, chọn MP3/WAV để
Suno đóng gói ZIP. Nên làm theo đợt 50-100 bài và kiểm tra số file trong
ZIP sau mỗi đợt. Hàng đợi của extension dùng để ghi lại đợt nào đã xong,
tránh sót/trùng khi có nhiều workspace: quét từng workspace, thêm vào hàng
đợi, tải Download All theo đợt rồi bấm **Đánh dấu đợt Download All tiếp
theo đã xong** (chỉnh số bài của đợt ở ô bên cạnh). Bấm nhầm thì **Hoàn
tác đợt vừa đánh dấu**; **Copy danh sách hàng đợi** để sao lưu tiến độ.

Bản 0.2.1 sửa lỗi bản 0.2.0 thiếu quyền `storage` khiến hàng đợi không lưu
được, và lưu luôn đợt vừa mở/vừa đánh dấu để đóng popup mở lại vẫn tiếp
tục đúng chỗ cũ.
