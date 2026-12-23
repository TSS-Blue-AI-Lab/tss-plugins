#!/usr/bin/env bash
# Prints the total size of the built files in bytes.
set -euo pipefail
cat dist/* | wc -c | tr -d ' '
