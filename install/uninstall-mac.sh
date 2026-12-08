#!/bin/sh
set -eu
PLIST="$HOME/Library/LaunchAgents/com.tg-agent-router.routerd.plist"
launchctl bootout "gui/$(id -u)/com.tg-agent-router.routerd" 2>/dev/null || true
if [ -f "$PLIST" ]; then mv "$PLIST" "$PLIST.disabled"; fi
echo 'Service stopped; disabled plist and state retained.'
