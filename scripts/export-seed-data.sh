#!/usr/bin/env bash
# Rigenera seed-data/ (anagrafica demo + account admin/operatore già pronti,
# importati automaticamente dentro l'immagine Docker degli emulatori — vedi
# Dockerfile.emulator) dopo aver cambiato scripts/seed-emulator.js.
#
# Uso: npm run seed:export (poi ricorda di ricostruire l'immagine:
# docker compose -f docker-compose.emulator.yml build).
set -euo pipefail
cd "$(dirname "$0")/.."

CONTAINER=haccp-control-emulators-1

npm run emulators:up
npm run seed:emulator

docker exec "$CONTAINER" firebase emulators:export /app/seed-data --project demo-haccp-test --force
rm -rf seed-data
docker cp "$CONTAINER:/app/seed-data" ./seed-data

npm run emulators:down
echo "seed-data/ rigenerato. Ricostruisci l'immagine perché il cambiamento abbia effetto:"
echo "  docker compose -f docker-compose.emulator.yml build"
