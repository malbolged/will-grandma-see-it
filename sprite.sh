#!/bin/bash
# Helpers around `ssh ORG@sprites.dev`. ORG and KEY can be set in the environment.
ORG=${ORG:-malbolged}; KEY=${KEY:-$HOME/.ssh/sprites_hackmas}
S="-T -i $KEY -o IdentitiesOnly=yes -o ServerAliveInterval=15 -o LogLevel=ERROR"
case $1 in
  ctl)  shift; exec ssh $S $ORG@sprites.dev "$@" ;;
  in)   n=$2; shift 2; exec ssh $S $n--default--$ORG@sprites.dev "$@" ;;
  push) exec scp -q -r -i $KEY -o IdentitiesOnly=yes $3 $2--default--$ORG@sprites.dev:$4 ;;
  pull) exec scp -q -r -i $KEY -o IdentitiesOnly=yes $2--default--$ORG@sprites.dev:$3 $4 ;;
  *) echo "sprite.sh ctl|in|push|pull"; exit 1 ;;
esac
