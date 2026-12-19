.DEFAULT_GOAL := up

SERVICE ?=

.PHONY: up build pull health stop down remove-containers remove-images restart ps services backup restore-test link-env

# Vite already reads the repository root via envDir. Local backend tools use cwd.
link-env:
	@test -f .env || { echo "Create the root .env first." >&2; exit 1; }
	@set -e; for package in micro-services/*/package.json; do \
		link="$${package%/*}/.env"; \
		if [ -L "$$link" ]; then \
			[ "$$(readlink "$$link")" = ../../.env ] || ln -sfn ../../.env "$$link"; \
		elif [ -e "$$link" ]; then \
			echo "Keeping existing file $$link. Resolve it before linking." >&2; exit 1; \
		else \
			ln -s ../../.env "$$link"; \
		fi; \
	done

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

remove-containers:
	@docker compose rm --stop --force $(SERVICE)

remove-images:
	@docker compose down --rmi all $(SERVICE)

restart:
	@docker compose restart $(SERVICE)

ps:
	@docker compose ps --all $(SERVICE)

services:
	@docker compose config --services

backup:
	@docker compose exec -T postgres-backup sh /scripts/backup-postgres.sh
	@docker compose exec -T redis-backup sh /scripts/backup-redis.sh