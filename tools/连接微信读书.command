#!/bin/zsh
cd "$(dirname "$0")" || exit 1
exec "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python" -B weread_mac.py --connect
