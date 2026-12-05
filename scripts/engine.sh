#!/usr/bin/env bash
# Runs the Claude Code engine the desktop app ships, newest version first.
set -euo pipefail
root="$HOME/Library/Application Support/Claude/claude-code"
bin="$(ls -d "$root"/*/*/claude.app/Contents/MacOS/claude 2>/dev/null | sort -V | tail -1)"
if [ -z "$bin" ]; then
  echo "No desktop-app engine found under $root" >&2
  exit 1
fi
exec "$bin" "$@"
