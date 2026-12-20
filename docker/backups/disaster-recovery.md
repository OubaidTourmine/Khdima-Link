# KhdimaLink disaster recovery

Run commands from the repository root with Bash, Docker Compose, Make, gzip, Node.js 22 and OpenSSL. Only restore trusted backups. PostgreSQL dumps execute SQL. Keep an encrypted off-host copy of the backups and the matching credentials, JWT keys and TOTP key. Never commit them.

## Decide what to recover

- **Service failure** — Run `make health` and `docker compose logs --tail=100 hiring` (substitute the failing service). Check its dependencies and configuration. Try `make restart SERVICE=hiring` and check Gatus at http://localhost:3003. If data is intact, stop here.
- **Corruption or lost volume** — Stop writes with `docker compose stop`. Preserve the current volumes, logs and backup files. Never run `make down` during recovery because it requests volume deletion. Choose snapshots from before the incident. Avoid starting an empty application first.
- **Lost host** — Recover the same code revision, original private configuration and off-host backups on a clean Docker host. The jobs cover PostgreSQL and Redis only. RabbitMQ queues, monitoring history and external files require separate recovery or reconciliation.

## Practice and select snapshots

The two workers run on startup and every 24 hours, with roughly seven days of local retention. Check their logs for failures. A day of writes could be lost even with successful daily backups. The two snapshots are independent. Compare UTC timestamps and reconcile changes between them.

On a healthy stack after migrations, run `make backup` to take fresh snapshots. During an incident, use existing known-good files. Run `make restore-test` to test the newest timestamped file for each store. To choose a specific pair, replace the example names below.

```sh
PG_BACKUP=backups/postgres/postgres-20261219T120000Z.sql.gz
REDIS_BACKUP=backups/redis/redis-20261219T120005Z.rdb
make restore-test PG_BACKUP="$PG_BACKUP" REDIS_BACKUP="$REDIS_BACKUP"
```

The tests use private Docker volumes and containers without network access. They remove test data on exit. If database names differ from the repository defaults, export the original values of `POSTGRES_DB`, `COMPANY_DB`, `HIRING_DB`, `IDENTITY_DB`, `COMMUNICATION_DB` and `NOTIFICATION_DB` before testing. The scripts do not source `.env`.

Expect two PASS messages. Check the PostgreSQL monitoring grant and the reported counts for Job, Application, User, Message and Notification against known records. Empty tables are valid for a new installation. Redis validates the RDB, loads it, builds an append-only file, then restarts and compares persistent key counts per database. Expiring keys may vanish. If validation fails, investigate or select an earlier pair and repeat.

## Recover onto fresh volumes

1. Keep traffic stopped. Record the previous Compose configuration and volume IDs for rollback. Use the tested filenames from above. Each command prints a volume ID only after successful verification.

   ```sh
   bash docker/backups/restore-postgres-test.sh "$PG_BACKUP" --stage
   bash docker/backups/restore-redis-test.sh "$REDIS_BACKUP" --stage
   ```

2. Save the following settings in the root `.env`, substituting the printed IDs. This selects the recovered volumes for subsequent Make and Compose commands on macOS or Linux. For a single-store incident, use the confirmed existing healthy volume name for the unaffected store instead of rolling it back. Keep the original volumes until recovery is accepted.

   ```dotenv
   COMPOSE_FILE=compose.yaml:compose.recovery.yaml
   RECOVERED_POSTGRES_VOLUME=verified-postgres-volume-id
   RECOVERED_REDIS_VOLUME=verified-redis-volume-id
   ```

3. Verify that both volume names in the rendered configuration match the intended IDs. Stop if either differs. Start only the databases and check access.

   ```sh
   docker compose config --format json | node -e 'const v=JSON.parse(require("fs").readFileSync(0)).volumes; console.log(v.postgres_data,v.redis_data)'
   docker compose up -d --force-recreate --wait khdimalinkdb redis
   docker compose exec -T khdimalinkdb sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\l"'
   docker compose exec -T redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli INFO keyspace'
   ```

4. Run `make up` and `make health`. Check all five Gatus routes, sign in with a known account and verify a job, application, message and notification. Check for missing or duplicated events before reopening traffic. Run `make backup` and `make restore-test` after acceptance. Record the recovery time, files used and any missing data.

## Roll back a failed cutover

Keep writes disabled. Run `docker compose stop`, restore the previous three Compose settings in `.env` (remove them if previously absent), verify the volume mappings again and repeat step 3 with the original healthy volumes. If those volumes are lost or corrupted, stage an earlier verified pair instead. Preserve any writes made since cutover for reconciliation. Staged volumes persist until explicitly removed. Never prune volumes during recovery.
