# M4A-to-MP3 — Windows app (.exe)

App Windows convert M4A/AAC/MP4/WAV/OGG/FLAC/OPUS/WMA sang MP3 hang loat:
keo tha thu muc/file, chon bitrate, giu metadata + cover, bo qua file da co.
File lyric `.txt`/`.lrc` cung ten voi file nhac se duoc gan vao MP3
(USLT; .lrc co moc thoi gian thi gan them SYLT dong bo) de JetAudio hien loi.

## Chay ban dong goi
Giai nen `M4A-to-MP3-Windows.zip`, mo `M4A-to-MP3.exe` trong thu muc.
Khong can cai Python/ffmpeg, ffmpeg.exe da dong kem trong `resources/`.
Windows SmartScreen co the canh bao vi app chua ky so: chon More info -> Run anyway.

## Build lai
1. Tai ffmpeg Windows (gyan.dev essentials), dat `ffmpeg.exe` vao `assets/`.
2. `npm install`
3. `npx electron-packager . "M4A-to-MP3" --platform=win32 --arch=x64 --out=dist --overwrite --extra-resource=assets/ffmpeg.exe --ignore='^/dist' --ignore='^/assets'`
