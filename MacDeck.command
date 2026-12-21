#!/bin/zsh
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

if [[ ! -d "$DIR/node_modules" ]]; then
  echo "Instalando dependencias por primera vez..."
  npm install
fi

# Recompile macOS binaries if missing
if [[ ! -x "$DIR/macos/MacDeckMenuBar" || ! -x "$DIR/macos/MediaKeyHelper" || ! -x "$DIR/macos/MidiBridge" || ! -x "$DIR/MacDeck.app/Contents/MacOS/MacDeckMenuBar" ]]; then
  echo "Compilando utilidades nativas de macOS..."
  npm run build:macos
  mkdir -p "$DIR/MacDeck.app/Contents/MacOS"
  cp "$DIR/macos/MacDeckMenuBar" "$DIR/MacDeck.app/Contents/MacOS/MacDeckMenuBar"
  chmod +x "$DIR/MacDeck.app/Contents/MacOS/MacDeckMenuBar"
fi

open "$DIR/MacDeck.app"
sleep 1.5
open "http://127.0.0.1:8877/studio/"
echo "MacDeck iniciado. Mira el icono de cuadrícula en tu barra de menú de macOS."
