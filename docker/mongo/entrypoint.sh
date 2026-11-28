#!/bin/sh
# Wraps the official MongoDB entrypoint: makes sure the replica-set keyfile exists, then starts MongoDB.
# The keyfile is generated once and stored in the mongo-config volume, so it survives container recreation.
set -eu

KEYFILE=/data/configdb/keyfile

if [ ! -s "$KEYFILE" ]; then
  umask 077
  head -c 756 /dev/urandom | base64 | tr -d '\n' > "$KEYFILE"
fi

chown mongodb:mongodb "$KEYFILE"
chmod 400 "$KEYFILE"

exec docker-entrypoint.sh "$@"