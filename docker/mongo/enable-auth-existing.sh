#!/bin/sh
# ONE-TIME migration for an install whose MongoDB volume was created BEFORE authentication existed.
# MongoDB allows creating the first user from inside the container (localhost exception); this does that,
# then creates the application user. Take a backup first. See docs/SELF_HOSTED_DEPLOYMENT.md.
set -eu

mongosh --quiet --port 27017 --eval '
  try {
    db.getSiblingDB("admin").createUser({
      user: process.env.MONGO_INITDB_ROOT_USERNAME,
      pwd: process.env.MONGO_INITDB_ROOT_PASSWORD,
      roles: [{ role: "root", db: "admin" }],
    });
    print("root user created");
  } catch (e) {
    print("root user step skipped: " + e.message);
  }
'

sh /estateflow/create-app-user.sh