#!/usr/bin/env bash
set -Eeuo pipefail

cd "$(dirname "$0")/.."
dc() { docker compose --env-file .env.prod -f docker-compose.prod.yml "$@"; }
manage() { dc run --rm --no-deps backend python manage.py "$@"; }

step() {
  stage=$1
  printf '\n==> %s\n' "$stage"
}

fail() {
  printf 'Error: %s\n' "$1" >&2
  exit 1
}

update() {
  step "Revisar el VPS"
  exec 9>"$(git rev-parse --git-dir)/vektop-update.lock"
  flock -n 9 || fail "No se pudo tomar el bloqueo. Verificá si hay otra actualización en curso."
  [[ -r .env.prod ]] || fail "Falta .env.prod"
  [[ $(git branch --show-current) == main ]] || fail "Ejecutá el script desde main."
  git diff --quiet HEAD -- . ':(exclude)Caddyfile' ||
    fail "Hay cambios locales. Revisá git status antes de actualizar."
  if ! git diff --quiet HEAD -- Caddyfile; then
    echo "Se conserva el Caddyfile local."
  fi

  step "Actualizar main"
  git fetch origin main
  git merge-base --is-ancestor HEAD FETCH_HEAD || fail "main tiene commits locales o divergentes."
  git merge --ff-only FETCH_HEAD
  git log -1 --oneline

  step "Validar Compose y construir el backend"
  dc config --quiet
  dc build backend
  manage migrate --plan

  step "Respaldar PostgreSQL"
  local dir="$HOME/backups-vektop" backup
  (umask 077; mkdir -p "$dir")
  backup=$(mktemp "$dir/$(date +%Y%m%d-%H%M%S)-XXXXXX.dump")
  dc exec -T db sh -ec 'pg_dump -U postgres -Fc "$POSTGRES_DB"' > "$backup"
  [[ -s "$backup" ]] || fail "El respaldo está vacío."
  dc exec -T db pg_restore --list < "$backup" > /dev/null
  echo "Respaldo verificado: $backup"

  step "Aplicar migraciones"
  manage migrate --noinput
  manage migrate --check

  step "Activar Django y Celery"
  dc up -d --no-deps --no-build --wait --wait-timeout 180 backend celery celery-beat
  step "Verificar servicios"
  dc exec -T backend python manage.py check --database default
  dc exec -T backend python manage.py migrate --check
  local attempt
  for attempt in {1..6}; do
    if dc exec -T celery celery -A config.celery:app inspect ping --timeout=5; then
      dc ps
      echo "Actualización completada en $(git rev-parse --short HEAD)."
      return 0
    fi
    sleep 2
  done
  fail "Celery no respondió. Revisá los registros de los servicios."
}

trap 'printf "Actualización interrumpida en %s (línea %s).\n" "$stage" "$LINENO" >&2' ERR
update
