#!/usr/bin/env bash
set -euo pipefail
mkdir -p dist
cat lib/*.css > dist/theme.css
