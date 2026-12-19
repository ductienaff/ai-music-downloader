#!/usr/bin/env bash
# ./convert.sh <thu-muc-hoac-file...>  -> MP3 nam trong ./mp3-converted
set -euo pipefail
cd "$(dirname "$0")"
if [ "$#" -eq 0 ]; then
  echo "Cach dung: ./convert.sh <thu muc chua M4A> [thu muc khac...]"
  exit 1
fi
exec python3 "$(dirname "$0")/convert_m4a_to_mp3.py" "$@"
