# Campaign Ledger database image: ghcr.io/kollindrake/campaign-ledger:db-<tag>
#
# The official PostgreSQL 17 image plus a start-up script (entrypoint.sh) that
# sets up the app's own database account on every start, using
# POSTGRES_PASSWORD (passed in as LEDGER_DB_PASSWORD) or a password generated
# once into the shared app-data volume mounted at /ledger-config.
# Keeping this here, not in compose, keeps the compose files short.
FROM postgres:17.12-alpine
ENV POSTGRES_DB=campaign_ledger \
    LEDGER_DB_USER=ledger
COPY --chmod=755 entrypoint.sh /usr/local/bin/ledger-db-entrypoint.sh
# Healthy only after the app's account and database are set up.
HEALTHCHECK --interval=5s --timeout=5s --start-period=60s --retries=30 \
  CMD test -f /tmp/ledger-db-ready && pg_isready -q -h 127.0.0.1 -U "$LEDGER_DB_USER" -d "$POSTGRES_DB"
ENTRYPOINT ["ledger-db-entrypoint.sh"]
CMD []
