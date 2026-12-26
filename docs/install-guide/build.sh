#!/bin/sh
# 설치 안내 HTML → PDF (macOS, Chrome 필요)
cd "$(dirname "$0")" || exit 1
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --no-pdf-header-footer \
  --print-to-pdf="$PWD/install-guide.pdf" "file://$PWD/install-guide.html"
