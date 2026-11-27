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
- [x] Registri a modulo dichiarativi (`src/registers.js`): cotture,
      abbattimento, decongelamento, olio di frittura, accettazione merce,
      manutenzioni, infestanti, non conformità (aperta/chiusa),
      formazione, rifiuti — con regole di conformità e blocco soft
- [x] Fornitori, magazzino lotti, scadenze con avvisi in dashboard,
      tracciabilità a monte/valle con ricerca istantanea
- [x] Ricette con i 14 allergeni UE, produzioni FEFO, etichette di lotto
- [x] Report PDF esteso a tutti i registri
- [x] Moduli attivabili (piani Base / Pro), backup JSON, guida HACCP
- [x] Tema allineato al menù digitale ("Essenziale", WCAG AA)
- [x] Piano HACCP dal manuale: schema JSON per l'agente, importazione
      validata e idempotente, limiti critici, CCP, registri personalizzati,
      calendario dei controlli (`docs/piano-haccp.md`)
- [x] Dashboard "Oggi": calendario per momento, indicatori, scadenze,
      attività recente, layout responsive con barra laterale
- [ ] Collegamento con il menù digitale (link reciproco tra le due app,
      percorso speculare)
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

## Fase 3 — Magazzino, assistente, food cost (in discussione)

Documento di lavoro con requisiti, modello dati, opzioni architetturali e
domande aperte: [`docs/brainstorming-magazzino-assistente.md`](docs/brainstorming-magazzino-assistente.md).
In sintesi: magazzino con carichi = accettazione HACCP, movimenti
immutabili e inventario; assistente che compila la scheda di produzione da
una frase ("ho preparato una cacio e pepe…") con conferma obbligatoria;
food cost standard ed effettivo dalle dosi delle ricette, sincronizzato
con il costo interno dei piatti nel menù.

## Fase 4 — Automazioni (pianificata)

- **Assistente HACCP conversazionale**: oggi la Guida è una base di
  conoscenza statica e offline (`src/Guide.jsx`). Un assistente basato su
  un modello linguistico richiede un backend (es. Cloud Function) che
  custodisca la chiave API: mai nel client.
- **Scansione fatture**: foto della fattura → riconoscimento di prodotti,
  lotti e scadenze → bozza di Accettazione merce da confermare. Stesso
  vincolo di backend.
- **Notifiche push** per scadenze e non conformità aperte (oggi solo
  avvisi in dashboard).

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
