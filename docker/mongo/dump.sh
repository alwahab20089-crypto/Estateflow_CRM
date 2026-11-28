#!/bin/sh
# Runs INSIDE the mongo container. Dumps the application database to /tmp/estateflow.archive and proves it is readable.
set -eu
mongodump --quiet --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin --db "$MONGO_DB_NAME" --archive=/tmp/estateflow.archive --gzip
mongorestore --quiet --dryRun --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin --gzip --archive=/tmp/estateflow.archive
echo "dump ok"