# HACCP Control

Modulo verticale per la digitalizzazione del registro temperature e del
piano di pulizia HACCP di un locale di ristorazione. Fase 1 (MVP):
inserimento manuale assistito da tablet/mobile, nessuna integrazione IoT
ancora attiva (vedi [ROADMAP.md](./ROADMAP.md)).

Progetto gemello di [menu-masseria](https://github.com/octavian-alexandru-dev/menu-masseria)
(menù digitale): stessa infrastruttura (React + Vite, Firebase Auth/Firestore,
emulatore Docker per test/sviluppo locale), ma **progetto Firebase separato**
— vedi "Infrastruttura" più sotto per il perché.

## Funzionalità

- **Registro temperature**: anagrafica zone/apparecchiature configurabile,
  check giornaliero per fascia oraria (apertura/metà giornata/chiusura), con
  range di tolleranza per apparecchio. Un valore fuori range non viene mai
  scartato: il modulo chiede una nota di azione correttiva prima di poter
  salvare (blocco soft), poi registra valore e nota insieme.
- **Piano di pulizia**: assistente, non sorvegliante — checklist con
  prodotto/tempo di posa/DPI a portata di tocco, un tap per segnare una
  mansione fatta. Nessun concetto di mansione "in ritardo" o "saltata": lo
  storico mostra solo cosa è stato fatto.
- **Esportazione report**: PDF (stampa del browser) per le ispezioni ASL,
  filtri liberi per intervallo di date/zona/apparecchio, firma digitale
  dell'operatore timbrata solo sulle voci che ha effettivamente compilato lui
  da autenticato.
- **Funzionamento offline**: cache locale persistente di Firestore — una
  rilevazione fatta con la connessione instabile in cucina non va persa, si
  sincronizza da sola al ritorno della rete.
- **Dati demo (solo admin)**: genera in un tap letture di temperatura e
  completamenti pulizia fittizi ma plausibili, per popolare rapidamente
  l'app durante demo/sviluppo/test. Le voci restano marcate come demo,
  sono escluse dall'esportazione PDF per le ispezioni ASL e si possono
  rimuovere in blocco dalla stessa schermata.

## Infrastruttura

Stesso pattern del menù digitale, **progetto Firebase separato**: un
incidente o una regola sbagliata qui non può mai toccare il menù (o
viceversa), e i due prodotti restano deployabili/scalabili in modo
indipendente. Gli account staff (admin/operatore) sono ricreati a mano nel
progetto Firebase di questo modulo — non condivisi automaticamente con
quello del menù, che è un progetto diverso — con le stesse credenziali per
comodità operativa di chi gestisce il locale.

## Sviluppo locale

Richiede Docker (emulatore Firebase locale, nessun progetto reale
necessario per sviluppare/testare):

```
npm install
npm run dev:local     # avvia emulatore + seed demo + dev server
```

Per collegarsi a un vero progetto Firebase, copia `.env.example` in `.env` e
compila i valori (console Firebase del progetto HACCP), poi `npm run dev`.

## Test

```
npm run test:e2e       # headless, avvia/seed/spegne l'emulatore da solo
npm run test:e2e:ui    # modalità interattiva
```

Vedi [CLAUDE.md](./CLAUDE.md) per le regole di contract testing di questo
repo (stesse del progetto gemello).

## Deploy

Nessuna pipeline CI/CD ancora configurata in questo repo (a differenza del
menù digitale, che deploya automaticamente su push a `main` — vedi il suo
`.github/workflows/firebase-hosting-merge.yml`). Prima del primo deploy:

1. Crea un progetto Firebase dedicato (console Firebase), abilita
   Authentication (email/password) e Firestore.
2. Aggiorna `.firebaserc` con l'id del progetto reale.
3. `firebase deploy --only firestore:rules,firestore:indexes,hosting`
   (richiede Firebase CLI autenticato in locale — non eseguibile da qui).
4. Crea a mano gli account staff reali in Authentication + i relativi
   documenti `staff/{uid}` in Firestore (stesso meccanismo del menù
   digitale: nessuna auto-registrazione pubblica).
