#!/bin/zsh
# Installe le service Brief (port 8790) sur ce Mac, au démarrage de session. À lancer une fois : ./install.sh
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
[ "$(uname)" != "Darwin" ] && { echo "install.sh installe un service macOS (launchd). Sur Linux ou dans Docker : lance \`node runner/server.js\` (voir docs/docker.md)."; exit 1; }
NODE="$(command -v node)"; CLAUDE="$(command -v claude)"
[ -z "$NODE" ] && { echo "node introuvable"; exit 1; }
[ -z "$CLAUDE" ] && { echo "claude (Claude Code) introuvable : installe-le et connecte-toi (claude puis /login)"; exit 1; }
LABEL="${BRIEF_LABEL:-local.brief}"; BH="${BRIEF_HOME:-$HOME/.brief}"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
# Un service du même nom qui fait tourner un autre dossier (un autre Brief) n'est jamais écrasé.
if [ -f "$PLIST" ] && ! grep -q "$DIR/server.js" "$PLIST"; then echo "Le service $LABEL existe déjà et pointe ailleurs. Relance avec un autre nom : BRIEF_LABEL=local.brief-dashboard ./install.sh"; exit 1; fi
mkdir -p "$BH/data"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
 <key>Label</key><string>$LABEL</string>
 <key>ProgramArguments</key><array><string>$NODE</string><string>$DIR/server.js</string></array>
 <key>WorkingDirectory</key><string>$DIR</string>
 <key>EnvironmentVariables</key><dict>
  <key>CLAUDE_BIN</key><string>$CLAUDE</string>
  <key>PATH</key><string>$(dirname "$CLAUDE"):$(dirname "$NODE"):/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string>
  <key>HOME</key><string>$HOME</string>
  <key>BRIEF_HOME</key><string>$BH</string>
  <key>BRIEF_LABEL</key><string>$LABEL</string>
 </dict>
 <key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
 <key>StandardOutPath</key><string>$BH/data/server.log</string><key>StandardErrorPath</key><string>$BH/data/server.log</string>
</dict></plist>
PL

# Outil local de vecteurs de phrases pour la barre « Demande » (search.js) ; sans lui, la recherche reste par mots-clés.
( cd "$(dirname "$0")/tools" && swiftc -O embed.swift -o embed ) || echo "embed non compilé : recherche par mots-clés seulement"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
# Adresse HTTPS dans le réseau Tailscale : nécessaire pour installer l'app sur l'écran d'accueil du téléphone.
PORT="$("$NODE" -e "process.stdout.write(String(require('$DIR/config').cfg.port))" 2>/dev/null || echo 8790)"
TS="$(command -v tailscale || echo /Applications/Tailscale.app/Contents/MacOS/Tailscale)"
if [ ! -x "$TS" ] || [ -n "$BRIEF_NO_TAILSCALE" ]; then echo "Brief tourne : http://localhost:$PORT (sans Tailscale : pas d'accès depuis le téléphone)"; exit 0; fi
"$TS" serve --bg --https=8443 http://127.0.0.1:$PORT >/dev/null 2>&1 || echo "Tailscale serve non configuré : l'app ne sera pas installable sur le téléphone"
HTTPS_URL="https://$("$TS" status --json 2>/dev/null | /usr/bin/python3 -c 'import json,sys;print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))' 2>/dev/null):8443"
echo "App à installer sur le téléphone (Tailscale allumé) : $HTTPS_URL"
echo "Brief tourne : http://localhost:$PORT  ·  via Tailscale : http://$(tailscale status --json 2>/dev/null | /usr/bin/python3 -c 'import json,sys;print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))' 2>/dev/null || hostname):$PORT"
