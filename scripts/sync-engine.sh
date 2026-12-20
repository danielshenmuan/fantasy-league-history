#!/usr/bin/env bash
# Copies the analyst plugin's engine (danielshenmuan/fantasy-basketball-analyst, engine/src) into lib/engine,
# pinned to one commit, so the site's Health Check scores teams exactly as the plugin does.
#
#   scripts/sync-engine.sh            # latest main
#   scripts/sync-engine.sh <sha|ref>  # a given commit, branch or tag
#   ENGINE_DIR=../fantasy-basketball-analyst scripts/sync-engine.sh   # from a local checkout (records its HEAD)
#
# Never edit lib/engine by hand: fix the engine in the plugin repo, then sync again.
set -euo pipefail

REPO="danielshenmuan/fantasy-basketball-analyst"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/lib/engine"
REF="${1:-main}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if [[ -n "${ENGINE_DIR:-}" ]]; then
  SRC="$(cd "$ENGINE_DIR" && pwd)/engine/src"
  SHA="$(git -C "$ENGINE_DIR" rev-parse HEAD)"
  PLUGIN_JSON="$(cd "$ENGINE_DIR" && pwd)/.claude-plugin/plugin.json"
  if [[ -n "$(git -C "$ENGINE_DIR" status --porcelain -- engine/src)" ]]; then
    echo "warning: $ENGINE_DIR has uncommitted engine changes; the recorded commit will not match" >&2
  fi
else
  SHA="$(curl -fsSL "https://api.github.com/repos/$REPO/commits/$REF" | sed -n 's/^  "sha": "\([0-9a-f]*\)",$/\1/p' | head -1)"
  [[ -n "$SHA" ]] || { echo "could not resolve $REF in $REPO" >&2; exit 1; }
  curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$SHA" | tar -xz -C "$TMP"
  SRC="$(echo "$TMP"/*/engine/src)"
  PLUGIN_JSON="$(echo "$TMP"/*/.claude-plugin/plugin.json)"
fi

rm -rf "$DEST"
mkdir -p "$DEST"
cp "$SRC"/*.ts "$DEST"/
rm -f "$DEST/cli.ts" "$DEST/rank-cli.ts" # command-line entry points with file and network I/O (plugin CLI, nba_api nightly ranking); the site loads the data itself

# WEB-28: the Yahoo read tools for the hosted connector (/api/mcp). Only the parts that read Yahoo through a Getter: the plugin's
# local sign-in, status-alert file, 127.0.0.1 hand-off and stdio server stay in the plugin.
mkdir -p "$DEST/yahoo/vendor"
cp "$SRC"/yahoo/*.ts "$DEST"/yahoo/
rm -f "$DEST"/yahoo/{tools,server,main,session,loopback,broker}.ts
cp "$SRC"/yahoo/vendor/*.ts "$DEST"/yahoo/vendor/

VERSION="$(sed -n 's/^export const ENGINE_VERSION = "\([^"]*\)".*/\1/p' "$DEST/fantasyValue.ts")"
# The plugin's own version, which the hosted connector reports (with the deploy's commit) so testers can tell builds apart.
PLUGIN_VERSION="$(sed -n 's/^  "version": "\([0-9A-Za-z.+-]*\)",*$/\1/p' "$PLUGIN_JSON" | head -1)"
[[ -n "$PLUGIN_VERSION" ]] || { echo "could not read the plugin version from $PLUGIN_JSON" >&2; exit 1; }
cat > "$DEST/version.ts" <<EOF
// Written by scripts/sync-engine.sh: do not edit.
export const PLUGIN_VERSION = "$PLUGIN_VERSION";
export const ENGINE_COMMIT = "$SHA";
EOF
cat > "$DEST/ENGINE.md" <<EOF
# Vendored analyst engine: do not edit

Copied by \`scripts/sync-engine.sh\` from $REPO, engine/src.

- Commit: $SHA
- Engine version: $VERSION
- Plugin version: $PLUGIN_VERSION

Change the engine in the plugin repo, then run the script again.
EOF
echo "lib/engine <- $REPO@$SHA (engine $VERSION, plugin $PLUGIN_VERSION)"
