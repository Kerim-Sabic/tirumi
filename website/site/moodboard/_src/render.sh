#!/bin/sh
# usage: sh render.sh X  -> renders X.html to ../dir-X-hero.png with headless Microsoft Edge.
# The pages load the demo captures from demo-pitch/screens/ at the repository root
# (node scripts/demo-screens.mjs --out demo-pitch/screens). Set EDGE to use another browser binary.
DIR=$(cd "$(dirname "$0")" && (pwd -W 2>/dev/null || pwd))
EDGE="${EDGE:-/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe}"
"$EDGE" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1920,1080 --virtual-time-budget=8000 --allow-file-access-from-files --screenshot="$DIR/../dir-$1-hero.png" "file:///$DIR/$1.html" 2>&1 | tail -2
