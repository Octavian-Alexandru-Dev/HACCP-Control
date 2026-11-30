# Testing

Questo progetto usa Playwright per test di contratto end-to-end, eseguiti
contro un **emulatore Firebase locale** (Auth + Firestore, containerizzato —
vedi `docker-compose.emulator.yml`), mai contro un progetto reale. I test
vivono in `tests/*.spec.js`, JavaScript semplice (il progetto non usa
TypeScript).

Dopo aver implementato o modificato una feature UI (`TemperatureCheck.jsx`,
`CleaningPlan.jsx`, `Admin.jsx`, `Report.jsx`, `PrintReport.jsx`,
`Profile.jsx`, `shared.jsx`, `staff-shared.jsx`, `App.jsx`,
`RegisterView.jsx`, `Production.jsx`, `Traceability.jsx`, `Recipes.jsx`,
`Label.jsx`, `Guide.jsx`, `DemoData.jsx`, `Dashboard.jsx`, `PlanView.jsx`),
verifica tu
stesso prima di considerare il lavoro concluso:

```
npm run test:e2e       # headless — si avvia/semina/spegne l'emulatore da solo
npm run test:e2e:ui    # modalità UI interattiva, utile mentre si itera
```

Richiede Docker in esecuzione (CLI `docker` disponibile).
`playwright.config.js`'s `globalSetup`/`globalTeardown` avviano il container
dell'emulatore, lo seminano con dati demo (`scripts/seed-emulator.js`) e
avviano `npm run dev` contro di esso (`webServer` con
`VITE_USE_FIREBASE_EMULATOR=true`) — nessun `.env` o credenziale Firebase
reale necessari per eseguire la suite.

Per lo sviluppo manuale in locale contro lo stesso emulatore, usa
`npm run dev:local` invece di `npm run dev`.

Note:
- `tests/auth-login.spec.js` / `tests/admin-anagrafica.spec.js` /
  `tests/temperature-check.spec.js` / `tests/cleaning-plan.spec.js` /
  `tests/report-export.spec.js` coprono login/gating, CRUD anagrafica, il
  flusso di registrazione temperature (in range e fuori range con nota
  correttiva obbligatoria), l'assistente pulizie (incluso il vincolo
  esplicito di non segnalare mai mansioni "in ritardo") e l'esportazione
  report. Le asserzioni preferiscono struttura/ruolo/testo a contenuti
  hardcoded dove possibile.
- `tests/firestore-cleanup.js` elimina zone/apparecchiature/mansioni create
  durante i test tra un test e l'altro nello stesso run (isolamento in
  parallelo, `fullyParallel: true`); l'intero emulatore viene comunque
  distrutto a fine run.
- `tests/registers.spec.js` / `tests/traceability.spec.js` /
  `tests/admin-modules.spec.js` coprono i registri a modulo (conformità,
  blocco soft, campi obbligatori, non conformità aperta/chiusa), accettazione
  merce → lotti → scadenze → produzioni → etichetta → tracciabilità, e
  fornitori/ricette/moduli/backup/report/guida.
- `npm run emulators:up` ricostruisce l'immagine (`--build`): le regole
  Firestore sono copiate nell'immagine, quindi senza rebuild una regola
  nuova risulta negata nell'emulatore (`PERMISSION_DENIED` nel seed).
- Gli import lazy in `App.jsx` hanno l'estensione esplicita (`.jsx`): su
  macOS il filesystem non distingue maiuscole/minuscole e
  `import("./DemoData")` risolveva su `demoData.js` (pagina bianca).
- Le scritture dei moduli non si attendono (`recordRegisterEntry`,
  `createLot`, `recordProduction` restituiscono `{ id, saved }`): con la
  cache offline la promessa si risolve solo alla conferma del server.
  Non reintrodurre `await` prima di svuotare un modulo.
- `tests/piano-haccp.spec.js` gira nel progetto Playwright `piano`, che
  dipende da `chromium`: importare un piano cambia stato globale
  (settings/plan, moduli attivi), quindi deve girare da solo dopo gli
  altri spec. Il piano di test elenca tutti i registri dell'app come
  controlli "al bisogno" per non nasconderne nessuno.
- Il formato del piano HACCP è un contratto con l'agente esterno:
  se cambi `src/features/plan/plan.js` (validazione) aggiorna anche
  `docs/piano-haccp.schema.json`, `docs/piano-haccp.md` e l'esempio.
- Calendario: mai linguaggio di "ritardo" (Da fare / Fatto), vale per
  tutto `schedule.js` e `Dashboard.jsx`, non solo per le pulizie.
- Ogni correzione e ogni funzionalità arriva con almeno un test E2E che
  la valida (richiesta esplicita del proprietario del progetto): niente
  commit senza.
- `tests/production-build.spec.js` usa il secondo webServer di
  `playwright.config.js` (build in `dist-prodlike/` + `vite preview` sulla
  4174, senza `VITE_DEMO_MODE`): copre il service worker e l'assenza dei
  dati demo in produzione. Se un dev server è già acceso sulla 5173 con
  un'altra configurazione, Playwright lo riusa: spegnilo prima.
- La barra laterale è presente su ogni schermata (AppLayout): nei test,
  per le voci di navigazione usa `getByRole("navigation", { name:
  "Sezioni" })` e nomi esatti, altrimenti un pulsante della pagina con
  testo simile (es. "Non conformi" / "Non conformità") diventa ambiguo.
- `magazzino-rigoroso.spec.js` gira nel progetto `piano` (impostazione
  globale settings/inventory): lo spegne sempre in `finally`.
- Interruttori che scrivono impostazioni (moduli, modalità rigorosa):
  stato locale ottimistico, altrimenti la spunta "non cambia" finché il
  server non risponde (e Playwright `check()` fallisce).
- `demo-data.spec.js` è seriale: la pulizia rimuove TUTTI i dati demo.
- Dati demo: pagina secondaria di Impostazioni (`?sezione=demo`, solo admin
  e solo con `DEMO_TOOLS`); nel progetto del locale Impostazioni mostra solo
  la spiegazione. Genera temperature, pulizie e registri a modulo
  (`demoValues.js`: valori passati dalla stessa regola `check` dell'app, al
  ritmo dei `controls` del piano). Il piano di esempio non si carica più
  dall'app: resta in `docs/` come riferimento per l'agente.
- Le query per data usano `recordedAt` (ora di rilevazione, valida
  offline); `createdAt` (serverTimestamp) è solo la prova di ricezione.
  Una query su un serverTimestamp non ancora confermato esclude la voce
  offline: non tornare a filtrare su `createdAt`.
- Assistente (Automation-BOT): `bot/plugin.js` e `src/core/` non importano
  mai Firebase o React (lo verifica `tests/bot-contract.spec.js`). Le
  funzioni che scrivono documenti dei registri costruiscono i dati con
  `src/core/records.js`, così app e bot scrivono la stessa forma: se cambi
  un campo, cambialo lì. Se cambi una funzione che ha uno strumento nel
  manifest, aggiorna strumento e test nello stesso commit.
  `bot/contract/validateManifest.js` è una copia: si modifica in
  Automation-BOT/contract e si ricopia.
- Ogni test Playwright usa un browser nuovo: una scrittura non attesa
  (offline-first) fatta alla fine di un test può non arrivare al server
  prima che il browser si chiuda. Se un test successivo la legge (es. il
  PDF), aspettala dal server con `expect.poll` e un helper di
  `tests/firestore-cleanup.js` (es. `countRegisterEntriesByType`).
- Firma e logo stanno in Firestore come PNG in data URL già ridotti da
  `src/ui/imageTools.js` (firma 600×200, logo ≤ 600×240, < 400 KB): non
  reintrodurre servizi di immagini esterni né salvare l'originale.
- Check-list a domande (`kind: "checklist"` in registers.js, domande in
  `src/core/checklists.js`): percorso in `ChecklistWizard.jsx`, griglia
  settimanale in `PrintReport.jsx`. Il report temperature è la griglia di
  `src/core/temperatureGrid.js` (colonne 10/13/18/21): i test contano le
  letture con `getByTestId("temperature-reading")`. Le fasce della
  compilazione (`TEMPERATURE_SLOTS`, id `ore-10`…`ore-21`) sono quelle
  colonne: usale ovunque (app, bot, schedule, demo) con `columnForLog`, che
  gestisce anche le letture vecchie (apertura/metà giornata/chiusura).
  I momenti del piano (apertura/servizio/pomeriggio/chiusura → ore
  10/13/18/21) restano: sono il
  contratto con l'agente esterno, mappati in `MOMENT_TO_SLOT`.
- Dal manuale della Masseria (modello SIGRA): check-list inizio lavoro a 12
  domande (§ 8.6.1, anche attrezzature e congelatori); accettazione merce
  con categoria e limite di trasporto (`TRANSPORT_LIMITS` in registers.js,
  § 3.2.3: oltre la deroga → non conforme); ritiro di un prodotto (§ 7.5)
  dal dettaglio del lotto: stato `ritirato` per il lotto e le produzioni
  disponibili che lo contengono (`recallChain` in lotLogic.js) e una non
  conformità aperta con `lotId`. Il piano di un locale reale non va nel
  repo (è pubblico): resta fuori, con i dati del locale.
- Temi (`src/ui/themes.js`): gli stessi del menù (stessi id), ognuno con
  `light` e `dark`; i colori arrivano ai componenti solo come variabili
  CSS (`var(--bg)`, `var(--font-body)`…) scritte da GlobalStyle. Niente
  colori fissi nelle schermate dell'app (le schede di stampa invece sì,
  sempre su bianco). `tests/settings.spec.js` verifica i contrasti AA di
  ogni tema: un tema nuovo deve passarli.
- L'importazione del manuale HACCP (`src/features/plan/PlanImport.jsx`) sta
  in Impostazioni, sezione "Per tutto il locale" (solo admin), anche via
  `?sezione=impostazioni&scheda=piano` (il vecchio `anagrafica&scheda=piano`
  ci porta ancora). Nella Home, finché il piano manca, l'admin vede un
  banner con "Ricordamelo domani" / "Non ricordarmelo più", salvati in
  `haccpStaff/{uid}.hints` (`saveHint`, `hintVisible` in staffProfile.js).
- Stato dei registri (`src/core/statusReport.js`, pura): resoconto degli
  ultimi 30 giorni (oggi escluso) in cima alla Home (`MonthSummary.jsx`) e
  scontrino da 42 colonne per la stampante della cassa del menù, con
  anteprima in `?sezione=scontrino` (`ReceiptPreview.jsx`, mucca anonima in
  `src/ui/receiptCow.js`: felice/triste/disperata; "Adesso", "Domani alle
  11:30" o un altro giorno: `now` del resoconto spostato all'ora di
  `config/haccpPrint` del menù, se leggibile). Riusa `buildSchedule`
  giorno per giorno; i giorni senza nessuna registrazione si contano a
  parte; "fermo" = controllo giornaliero senza voci da più di 7 giorni.
  Solo dati oggettivi, niente nome alla mucca, niente "ritardo". La cassa
  ne userà una copia: se cambi il formato, ricopia. Test:
  `status-report.spec.js` (logica) e `status-receipt.spec.js` (UI).
- Modalità installazione (`src/app/installMode.js`): il documento
  `demo/installazione` (creato solo a mano dalla console) dà nel progetto
  del locale gli strumenti demo e le eccezioni delle regole di
  `demo/progetto`; niente banner (tolto su richiesta del titolare: lo stato
  è in Impostazioni → Dati demo); l'admin la chiude da lì con "Termina
  installazione" (rimuove solo le voci `source: "demo"`, poi il documento:
  le regole lasciano solo cancellarlo; anagrafica, piano e registrazioni a
  mano restano). Le voci demo non si trasformano mai in vere: sarebbero
  registri inventati da mostrare all'ASL.
  `installazione.spec.js` gira nel progetto Playwright `installazione`,
  dopo `piano`, da solo (toglie e rimette `demo/progetto`).
- Ruolo `cassa` in `haccpStaff` (`isReader()` in firestore.rules): l'account
  della cassa del menù legge apparecchi, pulizie, impostazioni e registri
  per lo scontrino dello stato HACCP, non scrive e non entra nell'app. Si
  assegna dalla console (non c'è una schermata dei ruoli).
- Piano aggiornato dall'anagrafica (`src/core/planExport.js`, pura; UI in
  `PlanImport.jsx` → "Esporta piano aggiornato", allegato `PrintPlan.jsx`
  in `?print=piano`): stesso formato dell'importazione, id del piano
  conservati, elenco delle modifiche nelle note. Se cambi lo schema del
  piano, aggiornalo anche lì. Test: `plan-export.spec.js` (logica) e
  l'ultimo test di `piano-haccp.spec.js` (scarica → reimporta → stampa).
- Allarmi push ai responsabili (`src/core/pushAlarms.js`, puro; testo dal
  resoconto di statusReport.js): `scripts/push-alarms.js` (`npm run
  push:alarms -- --mode mattina|sera|stato|prova [--dry-run] [--force]
  [--roles admin,operatore]`) li manda con FCM ai dispositivi attivati in
  Impostazioni → Notifiche (`src/features/push/push.js`, solo admin;
  `haccpPushTokens/{sha256 del token}`), registra gli invii in
  `haccpPushRuns` (mattina/sera una volta al giorno) e toglie i token
  scaduti. Programmato da `.github/workflows/push-alarms.yml` (10:00 e
  21:30 di Roma, due cron UTC per ora solare/legale, `TZ=Europe/Rome`;
  anche a mano da Actions). Messaggi solo dati: la notifica la mostra
  `public/sw.js` (`push`, `notificationclick`). Nell'emulatore token finto e
  invio simulato (token `invalido-…` = scaduto). L'account di servizio del
  workflow (`FIREBASE_SERVICE_ACCOUNT_MENU`) deve avere
  `roles/datastore.user` e `roles/firebasecloudmessaging.admin`. Test:
  `push-alarms.spec.js` (Chromium headless nuovo, `channel: "chromium"`:
  quello classico nega le notifiche; push vera via CDP
  `ServiceWorker.deliverPushMessage`).
- Le impostazioni personali (tema, menu laterale) stanno in
  `haccpStaff/{uid}` (`appearance`, `navPrefs`) e si modificano in
  Impostazioni (`Settings.jsx`), non nella barra laterale.
- Sicurezza (`firestore.rules`, provate da `tests/firestore-rules.spec.js`):
  conta solo chi ha `haccpStaff/{uid}` con un ruolo; anagrafica e impostazioni
  le scrive solo l'admin; le voci dei registri sono firmate da chi è
  collegato (`userId`, `userName` = nome del profilo), `createdAt` = ora del
  server, correggibili solo dall'autore entro 15 minuti (campi `editedAt`,
  `editedBy`, `editedByName`, `original`) e mai cancellabili. La modalità
  demo (Impostazioni, `staff.demoMode`) sblocca tutto solo se esiste
  `demo/progetto`, che l'app non può creare: c'è nell'emulatore (seed) e va
  creato a mano dalla console solo nel progetto di demo, mai in produzione.
- Il seed scrive con il token "owner" dell'emulatore (salta le regole). La
  pulizia dei test usa l'account tecnico `pulizia@test.local` (admin in
  modalità demo): è l'unico che può cancellare voci di registro.
  `demo-data.spec.js` gira nel progetto `piano` (stato globale).
- Quando aggiungi una nuova feature UI, aggiungi o estendi uno spec in
  `tests/` accanto ad essa.

# Contract testing E2E — regola obbligatoria

> 1. Prima di considerare completata qualsiasi implementazione che tocchi
>    l'interfaccia utente, esegui l'intera suite di test E2E Playwright — o
>    quantomeno i test relativi alle funzionalità toccate, se la suite è
>    molto ampia e serve un'esecuzione mirata per motivi di tempo. In tal
>    caso specifica quali test sono stati eseguiti e perché non l'intera
>    suite.
> 2. Se un test fallisce dopo una modifica:
>    - **(a)** Analizza se il fallimento è dovuto a un cambiamento
>      intenzionale dell'interfaccia/comportamento (la modifica richiesta ha
>      legittimamente cambiato il contratto). In questo caso aggiorna il
>      test, spiegando esplicitamente cosa è cambiato e perché, mostrando il
>      diff minimo necessario.
>    - **(b)** Se invece il fallimento rivela una regressione o un bug
>      introdotto dall'implementazione appena fatta, **non modificare il
>      test per farlo passare**. Segnala il problema, fermati e chiedi
>      conferma su come procedere prima di continuare.
>    - **(c)** In caso di dubbio tra (a) e (b), tratta il fallimento come
>      potenziale bug (opzione b) finché non c'è conferma esplicita che si
>      tratti di un cambiamento intenzionale.
> 3. Ogni nuova funzionalità o interazione UI aggiunta deve essere
>    accompagnata da almeno un test E2E corrispondente prima di considerare
>    la feature completa. Nessuna funzionalità va considerata "fatta" senza
>    il relativo contract test.
> 4. Non eliminare o disabilitare test esistenti senza segnalarlo
>    esplicitamente e motivarlo (es. funzionalità rimossa — non "test che
>    dava fastidio").
> 5. Mantieni la matrice di copertura aggiornata: se una modifica introduce
>    nuovi stati o interazioni, aggiorna la checklist di copertura, non solo
>    il codice dei test.

# Deploy — firestore.rules e firestore.indexes.json

L'HACCP vive nel **progetto Firebase del menù** (`menu-masseria-della-pian`,
stessi account Auth = accesso unificato), su un sito suo: target hosting
`haccp` → sito `haccp-masseria-della-piana` (dominio
`haccp.masseria-della-piana.it`). Deploy automatico a ogni push su `main`
(`.github/workflows/deploy.yml`): lint + E2E, poi
`firebase deploy --only firestore:rules,firestore:indexes,hosting:haccp`.
Mai `--only hosting` senza target: pubblicherebbe sopra il sito del menù.

Il database (default, `nam5`) è condiviso con il menù e ha **un solo file di
regole**. `scripts/merge-rules.js` unisce `masseria-menu-firebase/firestore.rules`
e `firestore.rules` di questo repo, ognuno nel suo blocco `match /databases/...`
con le sue funzioni; lo fanno entrambi i workflow (menù e HACCP), e i test E2E
qui girano già con le regole unite. I permessi di blocchi diversi si
**sommano**: nessuna collezione può comparire in entrambe le app (lo script
si ferma). Per questo lo staff dell'HACCP è `haccpStaff/{uid}`, non `staff`
(che è del menù). Una collezione nuova va scelta con un nome che il menù non usa.
Non pubblicare mai a mano `firestore.rules` di questo repo da solo: toglierebbe
le regole del menù (stesso discorso al contrario).

Gli indici compositi servono ancora (vedi `firestore.indexes.json`): alcune
query dei report filtrano per `zoneId`/`equipmentId` con un range, e un indice
mancante fallisce in silenzio solo in produzione (l'emulatore li costruisce al
volo).

# Working directory

Questo repo può essere aperto in più sessioni Claude Code contemporaneamente
(anche insieme al progetto gemello menu-masseria, che condivide pattern
architetturali ma non stato). Prima di eliminare o ripristinare file che
sembrano scaffolding non familiare (specialmente non tracciati), controlla
`git log`/l'attività recente o chiedi — potrebbe essere lavoro in corso di
una sessione parallela.
