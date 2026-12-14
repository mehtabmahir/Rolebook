#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
    echo "Install Node.js 26 and run npm ci in this folder first."
    exit 1
fi
if [[ ! -d node_modules/@e965/xlsx ]]; then
    echo "Run npm ci in this folder first."
    exit 1
fi
exec node start.js --open
