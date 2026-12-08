#!/bin/sh
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname "$0")/.." && pwd)
STATE=${TGR_HOME:-"$HOME/.tg-agent-router"}
NODE=$(command -v node)
mkdir -p "$STATE" "$HOME/Library/LaunchAgents"
chmod 700 "$STATE"
if [ ! -f "$STATE/admin.key" ]; then TGR_HOME="$STATE" "$NODE" "$ROOT/src/routerd.mjs" init; fi
if [ ! -f "$STATE/server.key" ]; then
  openssl req -x509 -newkey rsa:3072 -nodes -keyout "$STATE/server.key" -out "$STATE/server.crt" -days 3650 -subj '/CN=tg-agent-router' >/dev/null 2>&1
  chmod 600 "$STATE/server.key"
fi
LABEL=${TGR_LABEL:-com.tg-agent-router.routerd}
PLIST=${TGR_PLIST:-"$HOME/Library/LaunchAgents/$LABEL.plist"}
NODE_PATH="$NODE" ROUTER_PATH="$ROOT/src/routerd.mjs" STATE_PATH="$STATE" LABEL="$LABEL" PLIST_PATH="$PLIST" TEMPLATE="$ROOT/install/com.tg-agent-router.routerd.plist" "$NODE" --input-type=module -e '
import fs from "node:fs";
const e = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
let p = fs.readFileSync(process.env.TEMPLATE,"utf8");
for (const [k,v] of Object.entries({__NODE__:process.env.NODE_PATH,__ROUTERD__:process.env.ROUTER_PATH,__STATE__:process.env.STATE_PATH,__LABEL__:process.env.LABEL})) p = p.replaceAll(k,e(v));
fs.writeFileSync(process.env.PLIST_PATH,p);'
echo "Prepared $PLIST. Put token.txt in $STATE, then load the agent only after approving the cutover."
