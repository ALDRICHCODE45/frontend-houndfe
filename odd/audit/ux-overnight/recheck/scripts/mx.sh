#!/usr/bin/env bash
# mx.sh <page> <id> "<setup js>"  -> runs setup then light/dark x desktop/mobile shots
P=$1; ID=$2; SETUP=$3
DIR=$(dirname "$0")
node "$DIR/do.mjs" "$P" -e "$SETUP
globalThis.__id='$ID'
$(sed 's/^return /return /' "$DIR/matrix.js")"
