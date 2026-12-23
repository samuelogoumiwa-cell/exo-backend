#!/usr/bin/env bash
set -Eeuo pipefail

DEPLOY_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$DEPLOY_DIR"

image="${1:?Usage: deploy.sh taskd-backend:<commit-sha> development|production}"
environment="${2:?Usage: deploy.sh taskd-backend:<commit-sha> development|production}"
if [[ ! "$image" =~ ^taskd-backend:[a-f0-9]{40}$ ]]; then
  echo 'Tag d’image invalide.' >&2
  exit 2
fi
if [[ "$environment" != development && "$environment" != production ]]; then
  echo 'Environnement invalide.' >&2
  exit 2
fi
if [[ ! -f .env ]]; then
  echo "Fichier de configuration absent : $DEPLOY_DIR/.env" >&2
  exit 2
fi
if ! grep -Eq '^DATABASE_URL=.+$' .env; then
  echo 'DATABASE_URL doit être défini dans deploy/.env.' >&2
  exit 2
fi
if ! grep -Eq '^FRONTEND_ORIGIN=https://[^[:space:]]+$' .env; then
  echo 'FRONTEND_ORIGIN doit être une origine HTTPS dans deploy/.env.' >&2
  exit 2
fi
if ! grep -Eq '^COOKIE_SECURE=true$' .env; then
  echo 'COOKIE_SECURE=true est obligatoire.' >&2
  exit 2
fi
if ! grep -Eq '^SMTP_URL=.+$' .env || ! grep -Eq '^EMAIL_FROM=.+$' .env; then
  echo 'SMTP_URL et EMAIL_FROM doivent être définis dans deploy/.env.' >&2
  exit 2
fi

compose() {
  TASKD_IMAGE="${TASKD_IMAGE:?}" docker compose --project-name "taskd-$environment" -f compose.yaml "$@"
}

if [[ "$environment" == production ]]; then
  mkdir -p backups
  backup="backups/taskd-$(date -u +%Y%m%dT%H%M%SZ).dump"
  echo 'Création et vérification de la sauvegarde PostgreSQL de production.'
  docker run --rm --network host --env-file .env postgres:16-alpine \
    sh -eu -c 'pg_dump --dbname="$DATABASE_URL" --format=custom --no-owner --no-privileges' > "$backup"
  if [[ ! -s "$backup" ]]; then
    echo 'La sauvegarde PostgreSQL est vide; déploiement annulé.' >&2
    rm -f "$backup"
    exit 1
  fi
  docker run --rm --network host -v "$DEPLOY_DIR/backups:/backups:ro" postgres:16-alpine \
    pg_restore --list "/backups/$(basename "$backup")" >/dev/null
  mapfile -t old_backups < <(find backups -maxdepth 1 -type f -name 'taskd-*.dump' -printf '%T@ %p\n' | sort -nr | tail -n +8 | cut -d' ' -f2-)
  if ((${#old_backups[@]})); then rm -f -- "${old_backups[@]}"; fi
fi

previous=""
if [[ -s .current-tag ]]; then
  previous="$(<.current-tag)"
  printf '%s\n' "$previous" > .previous-tag.tmp
  mv .previous-tag.tmp .previous-tag
fi

export TASKD_IMAGE="$image"
echo "Application des migrations pour $image."
if ! compose run --rm --no-deps api node scripts/migrate.cjs; then
  echo 'Les migrations ont échoué; le service actuellement actif est conservé.' >&2
  exit 1
fi

echo "Démarrage de $image."
if ! compose up -d --no-deps api; then
  echo 'Le démarrage de la nouvelle image a échoué.' >&2
else
  container="$(compose ps -q api || true)"
  for attempt in {1..10}; do
    status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container" 2>/dev/null || true)"
    running_image="$(docker inspect --format '{{.Config.Image}}' "$container" 2>/dev/null || true)"
    if [[ "$status" == healthy && "$running_image" == "$image" ]]; then
      printf '%s\n' "$image" > .current-tag.tmp
      mv .current-tag.tmp .current-tag
      echo 'Déploiement sain.'
      mapfile -t images < <(docker image ls --format '{{.Repository}}:{{.Tag}}' taskd-backend | grep -v ':<none>$' || true)
      if ((${#images[@]} > 3)); then docker image rm -f -- "${images[@]:3}" >/dev/null || true; fi
      exit 0
    fi
    if [[ -z "$container" || "$status" == exited || "$status" == dead ]]; then break; fi
    echo "Vérification de santé $attempt/10 : $status"
    sleep 6
  done
fi

compose logs --tail=100 api >&2 || true
if [[ -n "$previous" ]]; then
  echo "Échec de santé; retour à $previous."
  export TASKD_IMAGE="$previous"
  compose up -d --no-deps api || true
  rollback_container="$(compose ps -q api || true)"
  rollback_healthy=false
  for attempt in {1..10}; do
    rollback_status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$rollback_container" 2>/dev/null || true)"
    rollback_image="$(docker inspect --format '{{.Config.Image}}' "$rollback_container" 2>/dev/null || true)"
    if [[ "$rollback_status" == healthy && "$rollback_image" == "$previous" ]]; then
      rollback_healthy=true
      break
    fi
    sleep 6
  done
  if [[ "$rollback_healthy" == true ]]; then
    printf '%s\n' "$previous" > .current-tag.tmp
    mv .current-tag.tmp .current-tag
    printf '%s\n' "$image" > .previous-tag.tmp
    mv .previous-tag.tmp .previous-tag
  else
    echo 'Le service précédent ne redevient pas sain; vérifier les journaux du serveur.' >&2
  fi
else
  echo 'Aucune image précédente disponible pour le retour arrière.' >&2
fi
exit 1
