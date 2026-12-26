#!/bin/bash
# Sets up rmux on this Mac: cmux, my settings, the cmux alias, the login item and the sidebar.
# Safe to run again: it skips what is already done, and backs up settings before replacing them.
set -euo pipefail

REPO="$(cd "$(dirname "$0")" && pwd)"
APP="/Applications/cmux NIGHTLY.app"
CMUX="$APP/Contents/Resources/bin/cmux"
FEED="https://files-next.cmux.com/nightly-next/appcast-arm64.xml" # the feed cmux updates itself from
SIGNER="7WLXT3NR37" # Manaflow, Inc., who make cmux
PYTHON="/opt/homebrew/bin/python3"
LABEL="local.rmux.threads"

say() { printf '\n%s\n' "$*"; }
die() { printf '\nStopped: %s\n' "$*" >&2; exit 1; }

[ "$(uname -m)" = arm64 ] || die "this needs a Mac with Apple silicon."
[ -x "$PYTHON" ] || die "Homebrew Python is missing. Install it with: brew install python"

install_cmux() {
  local tmp dmg
  dmg="$(curl -fsSL "$FEED" | grep -oE 'https://files-next\.cmux\.com/[^"]+\.dmg' | sed -n 1p)"
  [ -n "$dmg" ] || die "no download found in $FEED"
  tmp="$(mktemp -d)"
  # shellcheck disable=SC2064
  trap "hdiutil detach -quiet '$tmp/mount' 2>/dev/null || true; rm -rf '$tmp'" EXIT
  curl -fL --progress-bar -o "$tmp/cmux.dmg" "$dmg"
  hdiutil attach -quiet -nobrowse -readonly -mountpoint "$tmp/mount" "$tmp/cmux.dmg"
  local new="$tmp/mount/$(basename "$APP")"
  [ -d "$new" ] || die "the download has no $(basename "$APP") in it."
  codesign --verify --deep --strict -R="anchor apple generic and certificate leaf[subject.OU] = \"$SIGNER\"" "$new" \
    || die "the download isn't signed by cmux's maker, so it was not installed."
  # Copied under another name first, so a failed copy never looks installed.
  rm -rf "$APP.partial"
  ditto "$new" "$APP.partial"
  mv "$APP.partial" "$APP"
}

if [ -d "$APP" ]; then say "cmux: already installed"; else say "cmux: downloading (about 280 MB)"; install_cmux; fi

live="$HOME/.config/cmux-next/cmux-next.json"
if cmp -s "$REPO/cmux-next.json" "$live"; then
  say "Settings: already match"
else
  mkdir -p "$(dirname "$live")"
  if [ -e "$live" ]; then
    backup="$live.backup-$(date +%Y%m%d-%H%M%S)"
    cp "$live" "$backup"
    say "Settings: replaced. The old ones are in $backup"
  else
    say "Settings: added"
  fi
  cp "$REPO/cmux-next.json" "$live"
fi

# zsh can be told to read its settings from another folder, so ask it.
zshrc="$(zsh -c 'print -r -- "${ZDOTDIR:-$HOME}"' | tail -1)/.zshrc"
if grep -qE '^[[:space:]]*alias cmux=' "$zshrc" 2>/dev/null; then
  say "Alias: already in $zshrc"
else
  printf '\n# cmux command (rmux)\nalias cmux='\''"%s"'\''\n' "$CMUX" >> "$zshrc"
  say "Alias: added to $zshrc. Open a new terminal to use it"
fi

agent="$HOME/Library/LaunchAgents/$LABEL.plist"
mkdir -p "$(dirname "$agent")" "$HOME/Library/Logs"
wanted="$(mktemp)"
sed -e "s|/Users/rishabhtole/projects/rmux|$REPO|" -e "s|/Users/rishabhtole|$HOME|" "$REPO/threads/$LABEL.plist" > "$wanted"
if cmp -s "$wanted" "$agent" && launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1; then
  say "Login item: already on"
else
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  cp "$wanted" "$agent"
  # An old one takes a moment to stop, and loading fails until it has.
  for try in 1 2 3 4 5; do
    launchctl bootstrap "gui/$(id -u)" "$agent" 2>/dev/null && break
    [ "$try" = 5 ] && die "the login item didn't load: $agent"
    sleep 1
  done
  say "Login item: on"
fi
rm -f "$wanted"

pgrep -qf "$APP/Contents/MacOS/" || open "$APP"
for try in $(seq 60); do
  "$CMUX" --json apps list >/dev/null 2>&1 && break
  [ "$try" = 60 ] && die "cmux didn't answer. Finish its first-run screens, then run this again."
  sleep 1
done
"$CMUX" reload-config >/dev/null || say "Settings: restart cmux to use them"

installed() {
  "$CMUX" --json apps list | "$PYTHON" -c '
import json, sys
apps = next(v for v in json.load(sys.stdin).values() if isinstance(v, list))
sys.exit(not any(a["app"] == "local/threads" and a["installed"] for a in apps))'
}
if installed; then
  say "Sidebar: already installed"
else
  say "Sidebar: click Install when cmux asks"
  (cd "$REPO/threads" && "$CMUX" ext dev . --once >/dev/null) || true
  installed || "$CMUX" apps install local/threads >/dev/null
  installed || die "the sidebar wasn't installed. Run this again and click Install in cmux."
  say "Sidebar: installed"
fi

say "Done. If this Mac is new, sign in to your Claude and ChatGPT accounts in cmux."
