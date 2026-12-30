#!/bin/bash
# deploy.sh looker|house : copies the code to its Sprite and restarts the service
set -e; cd "$(dirname "$0")"
case $1 in
 looker) ./sprite.sh in old-browsers 'mkdir -p looker'; ./sprite.sh push old-browsers "$(echo looker/*.mjs looker/package.json looker/setup.sh)" looker/
   ./sprite.sh in old-browsers 'cd looker && npm install --omit=dev --no-audit --no-fund --silent && (command -v convert >/dev/null || sudo apt-get install -y -qq imagemagick >/dev/null 2>&1); rm -rf /tmp/shots /tmp/look-* /tmp/looker-certs; echo pushed' </dev/null
   id=clean-$(date +%s)
   ./sprite.sh ctl sprite service register old-browsers looker --port 8080 --protocol http --restart always --cwd /home/sprite/looker --env CLEAN=$id --argv "'[\"node\",\"server.mjs\"]'" </dev/null | tail -c 300; sleep 3
   ./sprite.sh ctl checkpoint old-browsers $id </dev/null | tail -c 200 ;;
 house) ./sprite.sh in grandma 'mkdir -p house/data'; ./sprite.sh push grandma "house/server.mjs house/watch.mjs house/package.json house/public" house/
   ./sprite.sh ctl sprite service register grandma http --port 8080 --protocol http --restart always --cwd /home/sprite/house --argv "'[\"node\",\"server.mjs\"]'" </dev/null | tail -c 120; ./sprite.sh ctl sprite service restart grandma http </dev/null | tail -c 120 ;;
esac
