#!/bin/sh
# Install (or remove) the two LaunchAgents for the Liquorland capture extension (docs/LIQUORLAND_MANUAL.md):
#
#   com.beeroo.ll-open    opens the Liquorland beer list in your browser once a day (default 17:00), as a reminder.
#                         You do the browsing; the extension saves what your browser loads.
#   com.beeroo.ll-import  imports each file the extension saves into ~/Downloads/beeroo-liquorland, as soon as it lands.
#
#   scripts/install_ll_capture.sh [--hour 17 --minute 0] [--browser "Microsoft Edge"] [--folder DIR]
#   scripts/install_ll_capture.sh --print        # show both plists, change nothing
#   scripts/install_ll_capture.sh --uninstall
#
# If the Mac is asleep at the time, launchd opens the page when it wakes.
set -eu
REPO="$(cd "$(dirname "$0")/.." && pwd)"
AGENTS="$HOME/Library/LaunchAgents"
HOUR=17; MINUTE=0; BROWSER="Microsoft Edge"; FOLDER="$HOME/Downloads/beeroo-liquorland"; MODE=install
URL="https://www.liquorland.com.au/beer-and-cider/beer"

while [ $# -gt 0 ]; do
  case "$1" in
    --hour) HOUR="$2"; shift 2 ;;
    --minute) MINUTE="$2"; shift 2 ;;
    --browser) BROWSER="$2"; shift 2 ;;
    --folder) FOLDER="$2"; shift 2 ;;
    --print) MODE=print; shift ;;
    --uninstall) MODE=uninstall; shift ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done
case "$HOUR" in ''|*[!0-9]*) echo "--hour must be 0-23" >&2; exit 2 ;; esac
case "$MINUTE" in ''|*[!0-9]*) echo "--minute must be 0-59" >&2; exit 2 ;; esac
[ "$HOUR" -le 23 ] && [ "$MINUTE" -le 59 ] || { echo "invalid time" >&2; exit 2; }

xml() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }

open_plist() {
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.beeroo.ll-open</string>
  <key>ProgramArguments</key>
  <array><string>/usr/bin/open</string><string>-a</string><string>$(xml "$BROWSER")</string><string>$URL</string></array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>$HOUR</integer><key>Minute</key><integer>$MINUTE</integer></dict>
  <key>RunAtLoad</key><false/>
</dict>
</plist>
EOF
}

import_plist() {
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.beeroo.ll-import</string>
  <key>ProgramArguments</key>
  <array><string>$(xml "$REPO")/.venv/bin/python</string><string>$(xml "$REPO")/scripts/import_ll_downloads.py</string><string>--folder</string><string>$(xml "$FOLDER")</string></array>
  <key>WorkingDirectory</key><string>$(xml "$REPO")</string>
  <key>WatchPaths</key><array><string>$(xml "$FOLDER")</string></array>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$(xml "$REPO")/data/ll_import.log</string>
  <key>StandardErrorPath</key><string>$(xml "$REPO")/data/ll_import.log</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin</string></dict>
</dict>
</plist>
EOF
}

load() {   # label, renderer
  target="$AGENTS/$1.plist"
  "$2" > "$target"
  plutil -lint "$target" >/dev/null
  launchctl bootout "gui/$(id -u)/$1" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$target"
}

case "$MODE" in
  print) open_plist; import_plist ;;
  uninstall)
    for label in com.beeroo.ll-open com.beeroo.ll-import; do
      launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
      rm -f "$AGENTS/$label.plist"
    done
    echo "removed com.beeroo.ll-open and com.beeroo.ll-import" ;;
  install)
    [ -x "$REPO/.venv/bin/python" ] || { echo "no $REPO/.venv; create it first" >&2; exit 1; }
    [ -d "/Applications/$BROWSER.app" ] || { echo "no /Applications/$BROWSER.app; pass --browser" >&2; exit 1; }
    mkdir -p "$AGENTS" "$FOLDER" "$REPO/data"
    load com.beeroo.ll-open open_plist
    load com.beeroo.ll-import import_plist
    echo "opens $URL in $BROWSER daily at $(printf '%02d:%02d' "$HOUR" "$MINUTE")"
    echo "imports files saved to $FOLDER (log: $REPO/data/ll_import.log)" ;;
esac
