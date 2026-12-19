# Convert M4A sang MP3 hàng loạt (chạy trên máy anh)

Bản web convert từng file tiện cho vài bài lẻ. Bản này để convert cả thư mục
(hàng trăm, hàng nghìn file) ngay trên máy, không phải upload lên server.

## Cách dùng nhanh

**Windows:** kéo thả thư mục chứa file M4A lên file `convert.bat`.
MP3 xuất ra thư mục `mp3-converted` cạnh file đó, giữ nguyên cấu trúc thư mục con.

**macOS / Linux:**

```bash
./convert.sh ~/Music/thu-muc-m4a
```

**Dòng lệnh (mọi hệ):**

```bash
python3 convert_m4a_to_mp3.py <thư-mục-hoặc-file...> [-o thư-mục-ra] [-b 320] [-j 4]
```

## Cần cài trước

- Python 3 (Windows: python.org, nhớ tick "Add python.exe to PATH")
- ffmpeg:
  - Windows: `winget install Gyan.FFmpeg`
  - macOS: `brew install ffmpeg`
  - Ubuntu: `sudo apt install ffmpeg`

## Tính năng

- Nhận M4A, AAC, MP4, WAV, OGG, FLAC, OPUS, WMA; quét đệ quy thư mục con.
- MP3 320 kbps mặc định (đổi bằng `-b 128|160|192|256|320`).
- Giữ metadata (tên bài, nghệ sĩ...) và cover art nếu file gốc có.
- Convert song song 4 file một lúc (`-j` để đổi).
- File MP3 đã có sẵn thì bỏ qua, nên dừng giữa chừng rồi chạy lại vẫn tiếp tục
  được đúng chỗ cũ, không convert lại từ đầu. Muốn ép convert lại: `--overwrite`.
- Không xóa, không sửa file gốc. File lỗi được ghi vào `mp3-converted/convert-loi.txt`.
- Xem trước danh sách file sẽ convert: thêm `--dry-run`.

Lưu ý nhỏ: M4A gốc thường đã là nhạc nén, convert sang MP3 320 kbps là để tương
thích thiết bị/phần mềm, không làm nhạc hay hơn bản gốc được anh nhé.
