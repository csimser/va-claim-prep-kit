#!/bin/sh
# Start a local server for the offline browser app.
cd "$(dirname "$0")" || exit 1
echo "Open http://127.0.0.1:8765 in your browser."
echo "Press Ctrl+C to stop."
if command -v python3 >/dev/null 2>&1; then
  python3 -m http.server 8765 --bind 127.0.0.1
elif command -v python >/dev/null 2>&1; then
  python -m http.server 8765 --bind 127.0.0.1
else
  echo "Python 3 is required to start the local server."
  exit 1
fi
