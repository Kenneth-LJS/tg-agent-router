#!/bin/sh
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname "$0")/.." && pwd)
[ "$#" -eq 1 ] || { echo 'Usage: sh install-skill.sh PROJECT_DIRECTORY' >&2; exit 1; }
DEST="$1/.claude/skills/telegram-mode"
if [ -e "$DEST" ]; then echo 'Destination already exists; refusing to overwrite' >&2; exit 1; fi
mkdir -p "$DEST"
cp "$ROOT/skills/telegram-mode/SKILL.md" "$DEST/SKILL.md"
echo "Installed $DEST"
