#!/bin/sh
# Creates (or resets the password of) the application's least-privilege MongoDB user: readWrite on ONE database only.
# Runs automatically on a fresh volume (as an init script) and is safe to run again.
set -eu

mongosh --quiet --port 27017 \
  -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin \
  --eval '
    const dbName = process.env.MONGO_DB_NAME;
    const user = process.env.MONGO_APP_USERNAME;
    const pwd = process.env.MONGO_APP_PASSWORD;
    const target = db.getSiblingDB(dbName);
    const roles = [{ role: "readWrite", db: dbName }];
    if (target.getUser(user)) { target.updateUser(user, { pwd, roles }); print("app user updated"); }
    else { target.createUser({ user, pwd, roles }); print("app user created"); }
  '