# Dati seed dell'emulatore (`seed-data/`)

Snapshot esportato dell'emulatore Firebase (Firestore + Auth): anagrafica
demo (zone, frigoriferi, task di pulizia) e gli account admin/operatore di
test (vedi `scripts/seed-emulator.js` per le credenziali fisse — non sono
segreti, sono validi solo dentro l'emulatore locale).

`Dockerfile.emulator` copia `seed-data/` nell'immagine e, se contiene già
uno snapshot valido, avvia l'emulatore con `--import=/app/seed-data`: il
container parte così già popolato, senza dover ricordarsi di lanciare
`npm run seed:emulator` a parte. Se lo snapshot non è ancora stato generato
(repo appena creata), l'emulatore parte vuoto e basta.

`npm run test:e2e`/`npm run dev:local` chiamano comunque sempre anche
`seed:emulator` come rete di sicurezza idempotente (riscrive gli stessi
dati, non duplica nulla) — è questo, non lo snapshot, a garantire che i dati
di test esistano sempre. Lo snapshot è solo una comodità per chi lancia
`docker compose up` da solo, senza passare da npm.

## Generare/rigenerare lo snapshot

Richiede Docker funzionante. Dopo aver cambiato l'anagrafica demo o gli
account in `scripts/seed-emulator.js`:

```
npm run seed:export
docker compose -f docker-compose.emulator.yml build
```

**Importante**: questo documento vive apposta FUORI dalla cartella
`seed-data/`, non dentro. `firebase emulators:export --force` (usato da
`scripts/export-seed-data.sh`) cancella tutto il contenuto della cartella
di destinazione prima di scriverci il nuovo export.
