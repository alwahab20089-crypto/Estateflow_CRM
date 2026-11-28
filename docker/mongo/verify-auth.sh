#!/bin/sh
# Runs INSIDE the mongo container. Proves that authentication is really enforced and the app user is least-privilege.
set -u
fail=0
DB="$MONGO_DB_NAME"

expect_fail() { # name, then the mongosh arguments
  name="$1"; shift
  if mongosh --quiet --port 27017 "$@" >/dev/null 2>&1; then echo "FAIL  $name"; fail=1; else echo "PASS  $name"; fi
}
expect_ok() {
  name="$1"; shift
  if mongosh --quiet --port 27017 "$@" >/dev/null 2>&1; then echo "PASS  $name"; else echo "FAIL  $name"; fail=1; fi
}

APP="-u $MONGO_APP_USERNAME -p $MONGO_APP_PASSWORD --authenticationDatabase $DB"
ROOT="-u $MONGO_INITDB_ROOT_USERNAME -p $MONGO_INITDB_ROOT_PASSWORD --authenticationDatabase admin"

expect_fail "anonymous read is denied"                  --eval "db.getSiblingDB('$DB').getCollectionNames()"
expect_fail "wrong password is rejected"                -u "$MONGO_APP_USERNAME" -p "wrong-password" --authenticationDatabase "$DB" --eval "1"
# shellcheck disable=SC2086
expect_ok   "app user can read and write its database"  $APP --eval "const c=db.getSiblingDB('$DB').auth_probe; c.insertOne({t:1}); c.drop()"
# shellcheck disable=SC2086
expect_fail "app user cannot read the admin database"   $APP --eval "db.getSiblingDB('admin').getCollectionNames()"
# shellcheck disable=SC2086
expect_fail "app user cannot create users"              $APP --eval "db.getSiblingDB('admin').createUser({user:'x',pwd:'y',roles:['root']})"
# shellcheck disable=SC2086
expect_fail "app user cannot use another database"      $APP --eval "db.getSiblingDB('other_db').c.insertOne({t:1})"
# shellcheck disable=SC2086
expect_ok   "replica set has a PRIMARY"                 $ROOT --eval "if (rs.status().myState !== 1) throw new Error('not primary')"

[ "$fail" = 0 ] && echo "ALL CHECKS PASSED" || echo "SOME CHECKS FAILED"
exit "$fail"