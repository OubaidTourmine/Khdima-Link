.DEFAULT_GOAL := up

SERVICE ?=
COMPOSE := ./scripts/compose.sh

.PHONY: up build pull health stop down remove-containers remove-images restart ps services backup restore-test

up:
	@$(COMPOSE) up --build -d $(SERVICE)

build:
	@$(COMPOSE) build $(SERVICE)

pull:
	@$(COMPOSE) pull --ignore-buildable $(SERVICE)

health:
	@$(COMPOSE) ps --all --format 'table {{.Service}}\t{{.State}}\t{{.Health}}' $(SERVICE)

stop:
	@$(COMPOSE) stop $(SERVICE)

down:
	@$(COMPOSE) down -v

remove-containers:
	@$(COMPOSE) rm --stop --force $(SERVICE)

remove-images:
	@docker rmi -f $$(docker images -q)

restart:
	@$(COMPOSE) restart $(SERVICE)

ps:
	@$(COMPOSE) ps --all $(SERVICE)

services:
	@$(COMPOSE) config --services

backup:
	@$(COMPOSE) exec -T postgres-backup sh /scripts/backup-postgres.sh
	@$(COMPOSE) exec -T redis-backup sh /scripts/backup-redis.sh

restore-test:
	@bash docker/backups/restore-postgres-test.sh "$$PG_BACKUP"
	@bash docker/backups/restore-redis-test.sh "$$REDIS_BACKUP"
