#!/bin/sh
# Runs INSIDE the mongo container. Replaces the application database with /tmp/estateflow.archive.
set -eu
mongorestore --quiet --drop --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin --gzip --archive=/tmp/estateflow.archive --nsInclude "$MONGO_DB_NAME.*"
rm -f /tmp/estateflow.archive
echo "restore ok"