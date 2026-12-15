#!/usr/bin/env bash
set -euo pipefail

# Скрипт пересборки VortexPvE.exe (Windows x64) с помощью Zig (кросс-компиляция с Linux/macOS/Windows)
ZIG_CMD="${ZIG_CMD:-zig}"

echo "[1/3] Генерация иконки launcher/vortex.ico..."
python3 launcher/make_icon.py

echo "[2/3] Компиляция ресурсов Windows (иконка + VersionInfo)..."
$ZIG_CMD rc launcher/vortex.rc launcher/vortex.res

echo "[3/3] Компиляция VortexPvE.exe (x86_64-windows-gnu)..."
$ZIG_CMD cc -target x86_64-windows-gnu -O2 -s -municode \
  launcher/vortex_launcher.c launcher/vortex.res \
  -o VortexPvE.exe \
  -lws2_32 -lshell32 -luser32

rm -f launcher/vortex.res
ls -lh VortexPvE.exe
echo "✔ Готово: VortexPvE.exe"
