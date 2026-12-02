# HireFlow — Backup and Disaster Recovery

## 1. Overview

This document describes the automated backup and disaster recovery procedures for HireFlow.

The system protects two data stores:

- **PostgreSQL 17:** Application databases, tables, records, roles, and permissions.
- **Redis 7.4:** Redis key-value data using RDB snapshots.

The backup infrastructure runs independently of the application microservices and does not require modifications to backend code.

### Objectives

- Automatically create database backups.
- Verify backup file integrity.
- Retain backups for approximately seven days.
- Restore databases after data loss or corruption.
- Verify recovery without affecting production data.
- Document the recovery procedure for maintainers and evaluators.

## 2. Architecture

The system uses two dedicated Docker Compose services.

| Service | Responsibility | Backup format |
|---|---|---|
| `postgres-backup` | Backup all PostgreSQL databases and roles | `.sql.gz` |
| `redis-backup` | Create Redis RDB snapshots | `.rdb` |

Both services run a backup when started and repeat the operation approximately every 24 hours while running.

The backup interval is relative to container startup, not a fixed daily clock time.

### Project structure

```text
docker/
└── backups/
    ├── README.md
    ├── backup-postgres.sh
    ├── backup-redis.sh
    └── restore-postgres-test.sh

backups/
├── postgres/
│   └── postgres-TIMESTAMP.sql.gz
└── redis/
    └── redis-TIMESTAMP.rdb
```

The `backups/` directory is excluded from Git because database backups may contain sensitive information.

All backup and restoration scripts are version-controlled.

## 3. Automated PostgreSQL Backups

### Implementation

The `postgres-backup` container uses PostgreSQL's `pg_dumpall` utility to export:

- PostgreSQL databases
- Database schemas and tables
- Application records
- Database roles
- Database permissions

Backups are compressed using gzip.

### Start the backup service

From the project root:

```bash
docker compose up -d postgres-backup
```

### View backup logs

```bash
docker compose logs --tail=30 postgres-backup
```

Expected output:

```text
[POSTGRES BACKUP] Starting TIMESTAMP
[POSTGRES BACKUP] Success: /backups/postgres-TIMESTAMP.sql.gz
```

### List backups

```bash
ls -lh backups/postgres/
```

### Verify archive integrity

```bash
gzip -t backups/postgres/*.sql.gz
```

A successful command exits with status `0`.

This confirms compression integrity, not full database recoverability.

## 4. Automated Redis Backups

### Implementation

The `redis-backup` container uses:

```bash
redis-cli --rdb
```

This requests an RDB snapshot from the Redis server.

The script validates the snapshot using `redis-check-rdb` before treating the backup as complete.

### Start the backup service

```bash
docker compose up -d redis-backup
```

### View backup logs

```bash
docker compose logs --tail=30 redis-backup
```

Successful output includes:

```text
Checksum OK
RDB looks OK!
[REDIS BACKUP] Success: /backups/redis-TIMESTAMP.rdb
```

### List Redis backups

```bash
ls -lh backups/redis/
```

### Verify an RDB snapshot

```bash
docker compose exec -T redis-backup sh -c '
  file=$(find /backups -type f -name "*.rdb" | sort | tail -1)
  test -n "$file" || exit 1
  redis-check-rdb "$file"
'
```

An RDB checksum check does not replace an actual restoration test.

## 5. Backup Retention

Both backup scripts implement approximately seven-day retention.

Expired files matching their respective backup patterns are automatically deleted following a successful backup.

The retention logic uses:

```bash
find "$BACKUP_DIR" -type f -name 'postgres-*.sql.gz' -mtime +6 -delete
```

For Redis:

```bash
find "$BACKUP_DIR" -type f -name 'redis-*.rdb' -mtime +6 -delete
```

**Important:** Retention applies only when the backup script executes successfully. The current scheduler runs every 24 hours while its container remains running; missed executions are not automatically replayed.

Retention rules are configured but have not yet been independently validated using aged backup files.

## 6. PostgreSQL Disaster Recovery

### Recovery strategy

Restore PostgreSQL into an isolated temporary Docker container before attempting any production recovery.

This allows us to:

- Verify the backup is readable.
- Recreate application databases.
- Recover tables and records.
- Verify database roles.
- Detect SQL restoration errors.
- Protect the running application from accidental data loss.

### Automated recovery test

The project includes:

```text
docker/backups/restore-postgres-test.sh
```

Run:

```bash
./docker/backups/restore-postgres-test.sh \
  "$(ls -t backups/postgres/postgres-*.sql.gz | head -1)"
```

The script automatically:

1. Creates an isolated PostgreSQL 17 container.
2. Waits for PostgreSQL readiness.
3. Restores the compressed SQL backup.
4. Verifies the application databases.
5. Checks monitoring role permissions.
6. Queries the restored Company-Jobs database.
7. Removes the temporary test container.

### PostgreSQL role restoration compatibility

Our database backup contained the following statement:

```sql
GRANT pg_read_all_stats TO telegraf_monitor
WITH INHERIT TRUE GRANTED BY hireflow;
```

On a fresh PostgreSQL instance, this produced a permission error.

The recovery script removes the explicit `GRANTED BY hireflow` clause during restoration, allowing the restoring superuser to issue the grant.

The original backup remains unchanged.

This adjustment is specific to the observed PostgreSQL role-grant issue and should be reviewed if database roles or PostgreSQL versions change.

### Verified recovery results

The recovery test completed successfully.

| Verification | Result |
|---|---|
| Restore execution | Exit code 0 |
| `hireflow` database | Restored |
| `khdimalink_communication` | Restored |
| `khdimalink_company_jobs` | Restored |
| PostgreSQL monitoring role | Restored |
| Company-Jobs records | 18 recovered |

The script reported:

```text
[RESTORE] SUCCESS: Isolated PostgreSQL recovery verified.
```

### Production recovery

The included restoration script is designed for **isolated recovery verification**, not automatic replacement of the production PostgreSQL instance.

For an actual production incident:

1. Stop application writes.
2. Preserve the existing database volume for investigation.
3. Identify the last known-good backup.
4. Verify its gzip integrity.
5. Run the isolated restoration test.
6. Prepare a separate clean PostgreSQL instance.
7. Restore the selected backup into the clean instance.
8. Verify databases, roles, and application records.
9. Reconnect the application only after validation.

Never overwrite or delete the production PostgreSQL volume without preserving the original data and verifying the replacement.

## 7. Redis Disaster Recovery

### Recovery strategy

Redis snapshots are restored by placing a valid RDB file into a fresh Redis container before starting the Redis server.

The restore test uses Redis with AOF disabled so that Redis loads the supplied RDB snapshot.

### Step 1 — Create a temporary container

```bash
docker create \
  --name hireflow-redis-restore-test \
  --network none \
  redis:7.4-alpine \
  redis-server --appendonly no
```

### Step 2 — Copy the latest RDB backup

```bash
docker cp \
  "$(ls -t backups/redis/redis-*.rdb | head -1)" \
  hireflow-redis-restore-test:/data/dump.rdb
```

### Step 3 — Start Redis

```bash
docker start hireflow-redis-restore-test
```

### Step 4 — Verify Redis availability

```bash
docker exec hireflow-redis-restore-test redis-cli PING
```

Expected:

```text
PONG
```

Check the loading logs:

```bash
docker logs --tail=30 hireflow-redis-restore-test
```

Confirm that Redis successfully loaded the RDB snapshot.

### Step 5 — Inspect recovered data

```bash
docker exec hireflow-redis-restore-test redis-cli DBSIZE
```

The number of recovered keys depends on the snapshot.

### Step 6 — Clean up

```bash
docker rm -f hireflow-redis-restore-test
```

This procedure affects only the temporary restore container.

### Verified recovery results

We performed an isolated Redis recovery test using a nonempty RDB snapshot.

The source container stored:

```text
hireflow:recovery-test = backup-verified
```

After restoring the RDB into a fresh Redis container, the command:

```bash
redis-cli GET hireflow:recovery-test
```

returned:

```text
backup-verified
```

The Redis logs confirmed:

```text
Done loading RDB, keys loaded: 1, keys expired: 0.
```

This verifies that Redis can recover persisted key-value data from an RDB snapshot.

**Limitation:** This nonempty-data test used a manually generated snapshot. A complete nonempty recovery test through the scheduled `redis-backup` service remains recommended.

### Production recovery

For production Redis recovery:

1. Stop clients that write to Redis.
2. Preserve the current Redis data volume.
3. Select and validate a known-good RDB backup.
4. Create a separate Redis instance.
5. Restore and verify the snapshot.
6. Ensure the intended AOF/RDB persistence configuration is compatible.
7. Reconnect clients only after confirming the recovered data.

Do not copy an RDB directly into the running production Redis volume.

## 8. Recovery Verification Checklist

Before declaring a recovery successful:

- [ ] Backup archive exists.
- [ ] Backup integrity validation passes.
- [ ] Restoration completes without errors.
- [ ] Required databases or Redis keys are available.
- [ ] Application data matches the expected backup state.
- [ ] Database roles and permissions are correct.
- [ ] Application services reconnect successfully.
- [ ] No production volumes were accidentally modified.

For an isolated recovery test, application reconnection may be omitted because the test environment is intentionally disconnected.

## 9. Security

Backup files can contain sensitive application data.

Security measures include:

- Backups excluded from Git.
- PostgreSQL and Redis credentials supplied through environment variables.
- No new public network ports for backup containers.
- Backup files created with restrictive permissions.
- Backup validation performed in isolated containers.

Never commit database dumps, Redis snapshots, `.env` files, or credentials.

## 10. Limitations and Future Improvements

The current solution provides working local backups and verified isolated restoration procedures.

It does **not** yet provide full protection against a complete host failure.

### Off-host backups

Local backup files can be lost if the host disk fails or the machine is destroyed.

A production deployment should copy encrypted backups to separate storage, such as an object-storage bucket or independent backup server.

### Backup scheduling

The current implementation repeats backups approximately every 24 hours.

It does not guarantee execution at a fixed time or replay missed jobs after downtime.

### Retention testing

Seven-day retention is configured but should be tested independently.

### Recovery objectives

Formal recovery point objectives (RPO) and recovery time objectives (RTO) have not yet been established or measured.

With daily backups, up to approximately 24 hours of changes may be lost under normal uninterrupted scheduling, potentially more if the backup service has been stopped.

### Additional validation

Before production use, validate:

- Recovery of a nonempty snapshot created by the scheduled Redis backup service.
- Backup retention expiration.
- Restoration following host or disk loss.
- Full application recovery against restored databases.

## 11. Summary

HireFlow implements automated PostgreSQL and Redis backups with integrity checks and documented recovery procedures.

**Successfully demonstrated:**

- Automated PostgreSQL backups.
- Automated Redis RDB backups.
- PostgreSQL recovery into a fresh isolated container.
- Recovery of three application databases.
- Recovery of 18 Company-Jobs records.
- Restoration of monitoring role permissions.
- Redis restoration with verified key-value data.

**Configured but not fully validated:**

- Seven-day backup retention.
- Complete scheduled-backup-to-restore testing with nonempty Redis data.
- Host-independent backup storage.

The backup and recovery infrastructure is implemented independently of the application's business logic and supports the ft_transcendence DevOps Minor module: **Health check and status page system with automated backups and disaster recovery procedures**.