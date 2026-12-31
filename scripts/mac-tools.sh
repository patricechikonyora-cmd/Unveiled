#!/usr/bin/env bash
# Puts the two tools the iPhone build needs into a folder: exact versions, checked before use.
# Usage: scripts/mac-tools.sh <folder> [with-postgres]
set -euo pipefail
dir="${1:?folder}"; mkdir -p "$dir"; cd "$dir"
get() { curl -fsSL --retry 3 -o "$1" "$2"; echo "$3  $1" | shasum -a 256 -c -; }
get xcodegen.zip https://github.com/yonaskolb/XcodeGen/releases/download/2.49.1/xcodegen.zip 85a9fc411a8d0c1679093b9cd56f6cc4d6b360758eb8a0819cc730e10730f63b
unzip -qo xcodegen.zip
if [ "${2:-}" = with-postgres ]; then
  if [ "$(uname -m)" = arm64 ]; then arch=aarch64; sum=0ec91e77eff381e43e3963f012aff3acb9de12ad3739a625e57cce9671b28b0f; else arch=x86_64; sum=3193b9747c610139990c9913ff5fd5ad73cd38cefcd5ffcdc46079fd1479406e; fi
  get postgres.tar.gz "https://github.com/theseus-rs/postgresql-binaries/releases/download/16.4.0/postgresql-16.4.0-$arch-apple-darwin.tar.gz" "$sum"
  mkdir -p postgres && tar xzf postgres.tar.gz -C postgres --strip-components 1
fi
