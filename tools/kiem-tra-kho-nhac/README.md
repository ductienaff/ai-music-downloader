# Kiểm tra kho nhạc

Quét cả thư mục nhạc (kể cả thư mục con) và báo cáo:

- Tổng số file + dung lượng, chia theo định dạng (MP3/M4A/WAV/FLAC...)
- MP3 nào chưa gắn lyric, chưa có cover trong file
- File trùng hệt nhau (cùng nội dung, kể cả khác tên) và nhóm trùng tên bài
- File nghi lỗi: rỗng 0 byte, quá nhỏ (<100 KB, nghi tải cụt)

Tool **chỉ đọc**, không sửa hay xóa file nhạc nào. Báo cáo `.txt` + bảng
`.csv` (mở bằng Excel) được ghi cạnh thư mục anh kiểm tra.

## Cách dùng

- **Windows:** kéo thả thư mục nhạc lên `kiem-tra.bat`. Máy cần Python 3
  (cài một lần: `winget install Python.Python.3.12`).
- **macOS/Linux:** `python3 kiem_tra_kho_nhac.py /duong/dan/thu-muc-nhac`
- Muốn kiểm tra sâu file hỏng bằng ffprobe (chậm hơn, cần ffmpeg):
  thêm `--probe` ở cuối lệnh.

Gợi ý: chạy sau mỗi đợt tải hàng loạt, đối chiếu tổng số file với số bài
trong workspace; nhóm "trùng hệt" và "nghi lỗi" xử lý trước, nhóm
"chưa có lyric" thì gắn bổ sung bằng tool convert M4A→MP3 / webapp.
