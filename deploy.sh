#!/bin/sh
# Creates the Sprite on the first run, updates it on the next ones.
# Usage: ORG=my-org ./deploy.sh   (needs flyctl 0.5.34 or later, signed in)
set -eu
: "${ORG:?Set ORG to your Fly.io organization slug}"
S=${SPRITE:-yes-or-no}
REPO=${REPO:-https://github.com/Zacaria/yes-or-no}
APP=/home/sprite/yes-or-no

if ! fly sprites info -o "$ORG" "$S" >/dev/null 2>&1; then
  fly sprites create -o "$ORG" "$S" --max-cpus 2 --max-ram-gb 4 --idle-timeout 30s --skip-console
fi
# Below the 1 $ welcome credit: using up the Free plan's credit can move the account to a paid plan.
fly sprites spend-limit set -o "$ORG" "$S" 0.90

fly sprites exec -o "$ORG" -s "$S" --timeout 5m -- sh -lc \
  "if [ -d $APP/.git ]; then git -C $APP pull --ff-only; else git clone --depth 1 $REPO $APP; fi"

fly sprites services register -o "$ORG" "$S" http --port 8080 --cwd "$APP" -- python3 web.py public
fly sprites services register -o "$ORG" "$S" desk --port 3000 --cwd "$APP" -- python3 web.py desk
fly sprites services restart -o "$ORG" "$S" http
fly sprites services restart -o "$ORG" "$S" desk

# Only the read-only page is public. The desk stays behind the Fly.io sign-in, for organization admins.
fly sprites config update -o "$ORG" "$S" --url-auth public --private-service desk

fly sprites automations get -o "$ORG" "$S" morning >/dev/null 2>&1 ||
  fly sprites automations create -o "$ORG" "$S" morning --cron '0 7 * * *' --timezone Europe/Paris \
    --exec --after sleep_if_woken --timeout 10m -- sh -lc "cd $APP && python3 agent.py look"

fly sprites url -o "$ORG" "$S"
echo "Desk: https://desk--$S--default--$ORG.sprites.app/"
