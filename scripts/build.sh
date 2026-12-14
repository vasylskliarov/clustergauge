#!/bin/sh
# Compatibility entry point for building only the five executables.
set -eu
cd "$(dirname "$0")/.."
exec python3 scripts/package.py --binaries-only
