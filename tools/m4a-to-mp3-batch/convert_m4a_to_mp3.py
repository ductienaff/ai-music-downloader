#!/usr/bin/env python3
"""Convert hang loat M4A/AAC/MP4/WAV/OGG/FLAC/OPUS sang MP3 bang ffmpeg.

- Quet de quy thu muc, giu nguyen cau truc thu muc con o dau ra.
- Giu metadata va cover art (neu file goc co).
- Bo qua file MP3 da ton tai, nen chay lai de tiep tuc duoc sau khi dung giua chung.
- Ghi ra file tam roi moi doi ten, tranh file MP3 hong khi bi ngat giua chung.
- Khong xoa file goc.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import shutil
import subprocess
import sys
import threading
from pathlib import Path

EXTS = {".m4a", ".aac", ".mp4", ".wav", ".ogg", ".flac", ".opus", ".wma", ".mp3"}
print_lock = threading.Lock()


def log(msg: str) -> None:
    with print_lock:
        print(msg, flush=True)


def collect(inputs: list[Path], output_root: Path) -> list[tuple[Path, Path]]:
    """Tra ve danh sach (file_nguon, file_mp3_dich), da xu ly trung ten."""
    jobs: list[tuple[Path, Path]] = []
    used: set[Path] = set()

    def add(src: Path, dest: Path) -> None:
        candidate = dest
        n = 2
        while candidate in used:
            candidate = dest.with_name(f"{dest.stem} ({n}){dest.suffix}")
            n += 1
        used.add(candidate)
        jobs.append((src, candidate))

    for item in inputs:
        item = item.expanduser()
        if item.is_dir():
            base = output_root / item.name
            for src in sorted(p for p in item.rglob("*") if p.is_file()):
                if src.suffix.lower() not in EXTS:
                    continue
                # Khong quet lai thu muc dau ra neu no nam trong thu muc nguon.
                try:
                    if output_root.resolve() in src.resolve().parents:
                        continue
                except OSError:
                    pass
                rel = src.relative_to(item).with_suffix(".mp3")
                add(src, base / rel)
        elif item.is_file() and item.suffix.lower() in EXTS:
            add(item, output_root / (item.stem + ".mp3"))
        else:
            log(f"Bo qua (khong phai file/thu muc nhac ho tro): {item}")
    return jobs


def read_lyrics(src: Path) -> str:
    for ext in (".txt", ".lrc"):
        f = src.with_suffix(ext)
        if f.exists():
            text = f.read_text(encoding="utf-8", errors="ignore").strip()
            # Bo moc thoi gian LRC [mm:ss.xx] de gan lyric thuong (USLT) cho JetAudio.
            lines = []
            for raw in text.splitlines():
                lines.append(__import__("re").sub(r"^\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]\s*", "", raw))
            return "\n".join(lines).strip()
    return ""


def ffmpeg_cmd(ffmpeg: str, src: Path, tmp: Path, bitrate: int, with_cover: bool, lyrics: str = "") -> list[str]:
    cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-i", str(src),
           "-map", "0:a:0"]
    if with_cover:
        cmd += ["-map", "0:v:0?", "-c:v", "copy",
                "-disposition:v:0", "attached_pic"]
    cmd += ["-map_metadata", "0"]
    if lyrics:
        cmd += ["-metadata", f"lyrics={lyrics}"]
    if src.suffix.lower() == ".mp3":
        cmd += ["-c:a", "copy"]
    else:
        cmd += ["-c:a", "libmp3lame", "-b:a", f"{bitrate}k"]
    cmd += [
            "-id3v2_version", "3", str(tmp)]
    return cmd


def convert_one(args: tuple[int, int, Path, Path, str, int, bool]) -> tuple[str, Path, str]:
    idx, total, src, dest, ffmpeg, bitrate, overwrite = args
    if dest.exists() and dest.stat().st_size > 0 and not overwrite:
        log(f"[{idx}/{total}] Bo qua (da co): {dest.name}")
        return ("skip", src, "")
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.name + ".part.mp3")
    last_err = ""
    # Thu giu cover truoc; neu cover loi thi convert lai chi lay tieng.
    for with_cover in (True, False):
        proc = subprocess.run(
            ffmpeg_cmd(ffmpeg, src, tmp, bitrate, with_cover, read_lyrics(src)),
            capture_output=True, text=True,
        )
        if proc.returncode == 0 and tmp.exists() and tmp.stat().st_size > 0:
            tmp.replace(dest)
            log(f"[{idx}/{total}] Xong: {src.name} -> {dest.name}")
            return ("ok", src, "")
        last_err = (proc.stderr or "").strip().splitlines()[-1] if proc.stderr else "ffmpeg loi"
        tmp.unlink(missing_ok=True)
    log(f"[{idx}/{total}] LOI: {src} ({last_err})")
    return ("fail", src, last_err)


def main() -> int:
    ap = argparse.ArgumentParser(description="Convert hang loat M4A sang MP3 (giu metadata + cover).")
    ap.add_argument("inputs", nargs="+", help="File hoac thu muc nhac (keo tha nhieu thu muc cung duoc)")
    ap.add_argument("-o", "--output", default="mp3-converted",
                    help="Thu muc dau ra (mac dinh: mp3-converted)")
    ap.add_argument("-b", "--bitrate", type=int, default=320,
                    choices=[128, 160, 192, 256, 320], help="Chat luong MP3 kbps (mac dinh 320)")
    ap.add_argument("-j", "--jobs", type=int, default=4,
                    help="So file convert song song (mac dinh 4)")
    ap.add_argument("--overwrite", action="store_true",
                    help="Convert lai ca file MP3 da co (mac dinh: bo qua)")
    ap.add_argument("--dry-run", action="store_true",
                    help="Chi liet ke file se convert, khong chay that")
    a = ap.parse_args()

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        print("Chua co ffmpeg tren may anh oi.")
        print("  Windows: mo PowerShell chay  winget install Gyan.FFmpeg  roi mo lai cua so nay.")
        print("  macOS:   chay  brew install ffmpeg")
        print("  Ubuntu:  chay  sudo apt install ffmpeg")
        return 2

    output_root = Path(a.output).expanduser()
    jobs = collect([Path(p) for p in a.inputs], output_root)
    if not jobs:
        print("Khong tim thay file M4A/AAC/MP4/WAV/OGG/FLAC/OPUS nao de convert.")
        return 1

    print(f"Tim thay {len(jobs)} file. Dau ra: {output_root}  |  {a.bitrate} kbps  |  {a.jobs} luong")
    if a.dry_run:
        for src, dest in jobs:
            print(f"  {src}  ->  {dest}")
        return 0

    tasks = [(i + 1, len(jobs), src, dest, ffmpeg, a.bitrate, a.overwrite)
             for i, (src, dest) in enumerate(jobs)]
    results = {"ok": 0, "skip": 0, "fail": 0}
    failures: list[str] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, a.jobs)) as pool:
        for status, src, err in pool.map(convert_one, tasks):
            results[status] += 1
            if status == "fail":
                failures.append(f"{src}\t{err}")

    print(f"\nXong roi anh: {results['ok']} file moi, {results['skip']} file da co san, "
          f"{results['fail']} file loi. MP3 nam trong: {output_root}")
    if failures:
        output_root.mkdir(parents=True, exist_ok=True)
        log_file = output_root / "convert-loi.txt"
        log_file.write_text("\n".join(failures) + "\n", encoding="utf-8")
        print(f"Danh sach file loi: {log_file}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
