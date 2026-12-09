#!/usr/bin/env bash
# Installs the PostgreSQL 17 server programs into the codespace (once, when
# it is created). No database is made here and no service is started: the
# database lives in .ledger/postgres inside the workspace, so it survives a
# codespace rebuild, and scripts/codespace.sh starts it.
set -euo pipefail

if ls /usr/lib/postgresql/*/bin/pg_ctl >/dev/null 2>&1; then
	echo "PostgreSQL is already installed."
	exit 0
fi

export DEBIAN_FRONTEND=noninteractive
sudo apt-get update -q
sudo apt-get install -yq --no-install-recommends postgresql-common ca-certificates
# Don't let the package make and start its own cluster: ours is in .ledger/.
sudo mkdir -p /etc/postgresql-common/createcluster.d
echo 'create_main_cluster = false' | sudo tee /etc/postgresql-common/createcluster.d/campaign-ledger.conf >/dev/null
# PostgreSQL 17 (the version the app is tested against) from the PostgreSQL
# project's own repository; the distribution's version if that fails.
if sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y >/dev/null && sudo apt-get install -yq --no-install-recommends postgresql-17; then
	echo "Installed PostgreSQL 17."
else
	echo "PostgreSQL 17 was not available; installing the distribution's PostgreSQL."
	sudo apt-get install -yq --no-install-recommends postgresql
fi
sudo rm -rf /var/lib/apt/lists/*
