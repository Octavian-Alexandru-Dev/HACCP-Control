# Roadmap

## Fase 1 — MVP (in sviluppo)

- [x] Anagrafica zone configurabile dall'admin
- [x] Anagrafica apparecchiature con range di tolleranza per apparecchio
- [x] Registro temperature, check per fascia oraria, blocco soft + nota
      correttiva obbligatoria sui valori fuori range
- [x] Piano di pulizia: definizioni (prodotto/tempo di posa/DPI) e
      assistente di esecuzione non punitivo
- [x] Firma digitale del profilo, timbrata sui report PDF
- [x] Esportazione PDF flessibile (intervallo di date libero, filtro
      zona/apparecchio) per le ispezioni ASL
- [x] Funzionamento offline (cache locale Firestore)
- [ ] Deploy su un vero progetto Firebase (richiede setup manuale, vedi
      README.md → "Deploy")

## Fase 2 — Integrazione IoT (pianificata)

Lettura automatica e continua da sonde wireless/cablate (es. DS18B20 su
ESP32/ESP8266/Shelly), sincronizzazione in background, alert in tempo reale
su valori fuori range.

Lo schema dati è già pronto per questa fase: ogni voce di
`temperatureLogs` porta un campo `source: "manual" | "sensor" | "demo"`
(oggi solo `"manual"`, più `"demo"` per le voci fittizie generate
dall'admin — vedi "Dati demo" più sotto) — quando il gateway sarà pronto,
scriverà nella stessa collection con la stessa struttura, senza migrazione
dei dati storici né modifiche ai report esistenti (vedi
`src/temperatureLogs.js`).

## Dati demo (strumento admin)

Schermata "Dati demo" (`src/DemoData.jsx`, `src/demoData.js`): genera
letture di temperatura e completamenti pulizia fittizi ma plausibili per
popolare rapidamente l'app durante demo/sviluppo/test, senza inserirli a
mano. Ogni voce porta `source: "demo"` (temperatureLogs) o un campo
analogo su `cleaningLogs`, resta sempre distinguibile da una registrazione
reale, è esclusa dai PDF per le ispezioni ASL (`Report.jsx`) e può essere
rimossa in blocco dalla stessa schermata.

Non ancora definiti in questa fase: protocollo di comunicazione col
gateway, gestione degli alert push/SMS, autenticazione dispositivo-servizio.
