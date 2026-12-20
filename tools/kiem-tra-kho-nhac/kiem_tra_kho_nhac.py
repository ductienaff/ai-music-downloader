#!/usr/bin/env python3
"""Kiểm tra kho nhạc đã tải: đếm file, dung lượng, file trùng,
file MP3 thiếu lyric/cover, file quá nhỏ hoặc hỏng.

Chỉ đọc, không sửa/xóa file nhạc nào. Xuất báo cáo .txt + .csv
cạnh thư mục được kiểm tra (hoặc thư mục hiện tại nếu không ghi được).

Dùng:  python3 kiem_tra_kho_nhac.py <thư-mục> [thư-mục-khác...]
       thêm --probe để kiểm tra file hỏng bằng ffprobe (chậm hơn,
       cần ffmpeg; mặc định tắt để quét 2000 bài cho nhanh).
"""
import csv
import hashlib
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict
from datetime import datetime

AUDIO_EXT = {".mp3", ".m4a", ".wav", ".flac", ".ogg", ".aac", ".opus"}
SMALL_BYTES = 100 * 1024  # dưới 100 KB gần như chắc chắn tải lỗi/cụt


def id3_flags(path):
    """Đọc header ID3v2 của MP3: có lyric (USLT/SYLT), cover (APIC), title?"""
    flags = {"lyric": False, "cover": False, "title": ""}
    try:
        with open(path, "rb") as f:
            head = f.read(10)
            if len(head) < 10 or head[:3] != b"ID3":
                return flags
            size = 0
            for b in head[6:10]:  # synchsafe integer
                size = (size << 7) | (b & 0x7F)
            data = f.read(min(size, 2 * 1024 * 1024))
    except OSError:
        return flags
    flags["lyric"] = b"USLT" in data or b"SYLT" in data
    flags["cover"] = b"APIC" in data
    m = re.search(rb"TIT2(.{4})", data, re.S)
    if m:
        frame_size = int.from_bytes(m.group(1), "big")
        start = m.end()
        raw = data[start:start + frame_size]
        if raw:
            enc, payload = raw[0], raw[1:]
            codec = {0: "latin-1", 1: "utf-16", 2: "utf-16-be", 3: "utf-8"}.get(enc, "utf-8")
            flags["title"] = payload.decode(codec, "ignore").strip("\x00 ").strip()
    return flags


def sha1_of(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def probe_ok(path):
    try:
        r = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "csv=p=0", path],
            capture_output=True, text=True, timeout=30)
        return r.returncode == 0 and bool(r.stdout.strip())
    except (OSError, subprocess.TimeoutExpired):
        return None  # không có ffprobe / quá lâu: không kết luận


def main(argv):
    probe = "--probe" in argv
    roots = [a for a in argv if not a.startswith("--")]
    if not roots:
        print("Anh kéo thả thư mục nhạc lên file kiem-tra.bat, hoặc chạy:")
        print("  python3 kiem_tra_kho_nhac.py <thư-mục-nhạc>")
        return 1

    files = []
    for root in roots:
        if os.path.isfile(root):
            candidates = [root]
        else:
            candidates = [os.path.join(dp, fn)
                          for dp, _dn, fns in os.walk(root) for fn in fns]
        for p in candidates:
            if os.path.splitext(p)[1].lower() in AUDIO_EXT:
                files.append(p)
    files.sort()
    if not files:
        print("Không thấy file nhạc nào trong thư mục anh đưa.")
        return 1

    rows, by_size = [], defaultdict(list)
    for p in files:
        try:
            size = os.path.getsize(p)
        except OSError:
            size = 0
        ext = os.path.splitext(p)[1].lower()
        flags = id3_flags(p) if ext == ".mp3" else {"lyric": None, "cover": None, "title": ""}
        row = {"path": p, "ext": ext, "size": size, **flags, "dup_of": "", "note": ""}
        if size == 0:
            row["note"] = "file rỗng 0 byte"
        elif size < SMALL_BYTES:
            row["note"] = "file quá nhỏ (<100 KB), nghi tải cụt"
        if probe and size > 0 and probe_ok(p) is False:
            row["note"] = (row["note"] + "; " if row["note"] else "") + "ffprobe không đọc được, nghi hỏng"
        rows.append(row)
        if size > 0:
            by_size[size].append(row)

    # Trùng thật: chỉ băm các file cùng dung lượng cho nhanh
    dup_groups = []
    for size, group in by_size.items():
        if len(group) < 2:
            continue
        by_hash = defaultdict(list)
        for row in group:
            try:
                by_hash[sha1_of(row["path"])].append(row)
            except OSError:
                pass
        for same in by_hash.values():
            if len(same) > 1:
                dup_groups.append(same)
                for extra in same[1:]:
                    extra["dup_of"] = same[0]["path"]

    # Trùng tên bài (khác file, có thể là bản tải lại) — chỉ để anh rà
    by_title = defaultdict(list)
    for row in rows:
        key = (row["title"] or os.path.splitext(os.path.basename(row["path"]))[0]).strip().lower()
        if key:
            by_title[key].append(row)
    same_title = [g for g in by_title.values()
                  if len(g) > 1 and not all(r["dup_of"] for r in g[1:])]

    total_bytes = sum(r["size"] for r in rows)
    mp3s = [r for r in rows if r["ext"] == ".mp3"]
    no_lyric = [r for r in mp3s if not r["lyric"]]
    no_cover = [r for r in mp3s if not r["cover"]]
    suspect = [r for r in rows if r["note"]]
    ext_count = Counter(r["ext"] for r in rows)

    stamp = datetime.now().strftime("%Y%m%d-%H%M")
    out_dir = os.path.dirname(os.path.abspath(roots[0])) if os.path.isdir(roots[0]) else os.getcwd()
    txt_path = os.path.join(out_dir, f"bao-cao-kho-nhac-{stamp}.txt")
    csv_path = os.path.join(out_dir, f"bao-cao-kho-nhac-{stamp}.csv")
    try:
        open(txt_path, "a").close()
    except OSError:
        out_dir = os.getcwd()
        txt_path = os.path.join(out_dir, f"bao-cao-kho-nhac-{stamp}.txt")
        csv_path = os.path.join(out_dir, f"bao-cao-kho-nhac-{stamp}.csv")

    lines = [
        f"Báo cáo kho nhạc — {datetime.now():%d/%m/%Y %H:%M}",
        f"Thư mục: {', '.join(roots)}",
        "",
        f"Tổng: {len(rows)} file, {total_bytes / 1e9:.2f} GB",
        "Theo định dạng: " + ", ".join(f"{e} ×{n}" for e, n in sorted(ext_count.items())),
        f"MP3 có lyric gắn trong file: {len(mp3s) - len(no_lyric)}/{len(mp3s)}"
        f" · có cover: {len(mp3s) - len(no_cover)}/{len(mp3s)}",
        f"File trùng hệt nhau: {sum(len(g) - 1 for g in dup_groups)} file thừa"
        f" trong {len(dup_groups)} nhóm",
        f"Nhóm trùng tên bài (rà lại xem có phải bản tải lại): {len(same_title)}",
        f"File nghi lỗi (rỗng/quá nhỏ/hỏng): {len(suspect)}",
    ]

    def section(title, items, fmt):
        if items:
            lines.extend(["", f"== {title} ({len(items)}) =="])
            lines.extend(fmt(i) for i in items[:200])
            if len(items) > 200:
                lines.append(f"... còn {len(items) - 200} dòng nữa, xem file CSV.")

    section("File nghi lỗi", suspect, lambda r: f"- {r['path']} ({r['note']})")
    section("File trùng hệt nhau (giữ file đầu, còn lại thừa)",
            dup_groups,
            lambda g: "\n".join([f"- GIỮ: {g[0]['path']}"] +
                                [f"  thừa: {r['path']}" for r in g[1:]]))
    section("Trùng tên bài", same_title,
            lambda g: "\n".join([f"- {g[0]['title'] or os.path.basename(g[0]['path'])}"] +
                                [f"  {r['path']}" for r in g]))
    section("MP3 chưa có lyric gắn trong file", no_lyric, lambda r: f"- {r['path']}")
    section("MP3 chưa có cover", no_cover, lambda r: f"- {r['path']}")

    with open(txt_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    with open(csv_path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["duong_dan", "dinh_dang", "dung_luong_byte", "ten_bai",
                    "co_lyric", "co_cover", "trung_voi", "ghi_chu"])
        for r in rows:
            w.writerow([r["path"], r["ext"], r["size"], r["title"],
                        "" if r["lyric"] is None else ("có" if r["lyric"] else "không"),
                        "" if r["cover"] is None else ("có" if r["cover"] else "không"),
                        r["dup_of"], r["note"]])

    print("\n".join(lines[:10]))
    print(f"\nBáo cáo đầy đủ: {txt_path}")
    print(f"Bảng chi tiết (mở bằng Excel): {csv_path}")
    print("Tool chỉ đọc, không sửa hay xóa file nhạc nào của anh.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
