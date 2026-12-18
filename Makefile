.DEFAULT_GOAL := up

SERVICE ?=

.PHONY: up build pull health stop down restart ps services backup restore-test

up:
	@docker compose up --build -d $(SERVICE)

build:
	@docker compose build $(SERVICE)

pull:
	@docker compose pull --ignore-buildable $(SERVICE)

health:
	@docker compose ps --all --format 'table {{.Service}}\t{{.State}}\t{{.Health}}' $(SERVICE)

stop:
	@docker compose stop $(SERVICE)

down:
	@docker compose down

restart:
	@docker compose restart $(SERVICE)

ps:
	@docker compose ps --all $(SERVICE)

services:
	@docker compose config --services

backup:
	@docker compose exec -T postgres-backup sh /scripts/backup-postgres.sh
	@docker compose exec -T redis-backup sh /scripts/backup-redis.sh

restore-test:
	@bash docker/backups/restore-postgres-test.sh "$(BACKUP)"

.PHONY: migrate-notification
migrate-notification:
	@bash docker/postgres/migrate-notification.sh
