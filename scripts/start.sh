#!/usr/bin/env bash
# Sobe o bot localmente (sem Docker).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> Bot Hornet..."
bash "$ROOT/scripts/start-bot.sh"
