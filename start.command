#!/bin/sh
cd "$(dirname "$0")" || exit 1
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PATH
if ! command -v node >/dev/null 2>&1; then
  echo "Сначала установи Node.js 24 с https://nodejs.org/ и повтори запуск."
  exit 1
fi
exec node scripts/play.mjs "$@"
