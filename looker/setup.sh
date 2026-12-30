#!/bin/bash
# Fills the worker Sprite with real browsers, 2016 to today. Safe to run again.
set -u
export DEBIAN_FRONTEND=noninteractive
B=/opt/browsers; OLD=/opt/stretch
sudo mkdir -p $B; sudo chown "$(id -u)" $B

sudo apt-get update -qq >/dev/null 2>&1
sudo apt-get install -y -qq xvfb libgtk2.0-0t64 libgtk-3-0t64 libnss3 libnss3-tools libxss1 libasound2t64 libxtst6 libgbm1 \
  libxkbcommon0 libatk-bridge2.0-0t64 fonts-liberation fonts-noto-color-emoji fonts-dejavu-core fonts-noto-cjk unzip debootstrap openssl >/tmp/apt.log 2>&1 || tail -3 /tmp/apt.log

# Builds before 66 crash on a 2026 libc, so they get the Debian they grew up with.
if [ ! -f $OLD/.ready ]; then
  sudo debootstrap --variant=minbase --no-check-gpg \
    --include=libgtk2.0-0,libgtk-3-0,libnss3,libgconf-2-4,libxss1,libasound2,libxtst6,libdbus-glib-1-2,libcups2,libexif12,libx11-xcb1,libpango1.0-0,ca-certificates,fontconfig \
    stretch $OLD http://archive.debian.org/debian >/tmp/debootstrap.log 2>&1 || { tail -5 /tmp/debootstrap.log; exit 1; }
  sudo mkdir -p $OLD/opt/browsers $OLD/work $OLD/usr/share/fonts/host
  sudo cp -r /usr/share/fonts/truetype $OLD/usr/share/fonts/host/
  sudo chroot $OLD fc-cache -f; sudo touch $OLD/.ready
fi

# milestone:position where that release was branched from Chromium's main line
LIST="49:369907 53:403382 58:454471 61:488528 64:520840 67:550428 70:587811 73:625896 76:665002 79:706915 81:737173 84:768962 87:812852 91:870763 95:920003 99:961656 103:1002911 109:1070088 114:1135570 119:1204232 125:1287751 131:1368529 138:1465706 144:1552494"
LATEST=$(curl -s https://storage.googleapis.com/chromium-browser-snapshots/Linux_x64/LAST_CHANGE)
base=https://storage.googleapis.com/chromium-browser-snapshots/Linux_x64
get() { # name position
  [ -x $B/$1/chrome ] && return 0
  local c
  for i in $(seq 0 150); do c=$(($2 - i))
    [ "$(curl -s -o /dev/null -w '%{http_code}' -I $base/$c/chrome-linux.zip)" = 200 ] || continue
    curl -s $base/$c/chrome-linux.zip -o /tmp/b$1.zip && rm -rf /tmp/b$1 && unzip -q /tmp/b$1.zip -d /tmp/b$1 && mv /tmp/b$1/chrome-linux $B/$1
    echo $c > $B/$1/POSITION; rm -rf /tmp/b$1 /tmp/b$1.zip
    chmod -R a+rX $B/$1; echo "chrome $1 = build $c"; return 0
  done; echo "chrome $1 NOT FOUND"
}
n=0; for x in $LIST; do get ${x%:*} ${x#*:} & n=$((n+1)); [ $((n % 4)) = 0 ] && wait; done; wait
get today $LATEST
ls $B | sort -V | tr '\n' ' '; du -sh $B | cut -f1
