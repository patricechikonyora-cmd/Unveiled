#!/usr/bin/env bash
# Starts a throwaway local PostgreSQL cluster in ./.pgdata for development and tests.
# Prints a DATABASE_URL. Synthetic data only.
set -euo pipefail
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA_DIR="${PGDATA_DIR:-$(pwd)/.pgdata}"
PORT="${PGPORT:-54329}"
SOCK_DIR="${DATA_DIR}/sock"

# PostgreSQL refuses to run as root; drop to the 'postgres' system user when needed.
AS=()
if [ "$(id -u)" = "0" ]; then AS=(runuser -u postgres --); fi

if [ ! -d "$DATA_DIR/base" ]; then
  mkdir -p "$DATA_DIR"
  if [ ${#AS[@]} -gt 0 ]; then chown postgres "$DATA_DIR"; fi
  ${AS[@]+"${AS[@]}"} "$PGBIN/initdb" -D "$DATA_DIR" -U unveiled --auth=trust >/dev/null
fi
${AS[@]+"${AS[@]}"} mkdir -p "$SOCK_DIR"
if ! ${AS[@]+"${AS[@]}"} "$PGBIN/pg_ctl" -D "$DATA_DIR" status >/dev/null 2>&1; then
  ${AS[@]+"${AS[@]}"} "$PGBIN/pg_ctl" -D "$DATA_DIR" -l "$DATA_DIR/server.log" \
    -o "-p $PORT -k $SOCK_DIR -c listen_addresses=''" -w start >/dev/null
fi
echo "postgresql:///postgres?host=${SOCK_DIR}&port=${PORT}&user=unveiled"
