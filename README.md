# HACCP Control

Registro di autocontrollo HACCP digitale per la ristorazione, da tablet e
smartphone. **Si configura dal manuale HACCP del locale**: un agente
traduce il PDF del manuale in un piano JSON, e l'app ne ricava
anagrafiche, limiti critici e il calendario dei controlli della dashboard
"Oggi". Sostituisce i registri cartacei (temperature, pulizie, cotture,
abbattimento, accettazione merce, non conformità…), gestisce lotti,
scadenze, ricette, produzioni ed etichette, e genera in un tap il PDF da
mostrare durante un controllo ASL/NAS.

Fa parte dell'ecosistema di applicazioni sviluppato per **Masseria della
Piana** (agriturismo a Candidoni, RC), insieme al
[menù digitale e cassa](https://github.com/octavian-alexandru-dev/menu-masseria):
stessa infrastruttura (React + Vite, Firebase, emulatore Docker), stesso
linguaggio visivo, ma deploy e progetto Firebase separati (vedi
[Ecosistema e infrastruttura](#ecosistema-e-infrastruttura)).

> **Stato:** Fase 1 completa: tutti i registri si compilano a mano, sono
> validati e funzionano anche offline. Le sonde di temperatura automatiche
> (Fase 2) e l'assistente AI e la lettura delle fatture (Fase 3) sono in
> [ROADMAP.md](./ROADMAP.md).

---

## Indice

- [Funzionalità in sintesi](#funzionalità-in-sintesi)
- [Dal manuale HACCP all'app](#dal-manuale-haccp-allapp)
- [Funzionalità nel dettaglio](#funzionalità-nel-dettaglio)
- [Ruoli e permessi](#ruoli-e-permessi)
- [Piani Base / Pro e moduli attivi](#piani-base--pro-e-moduli-attivi)
- [Interfaccia e tema](#interfaccia-e-tema)
- [Principi di progettazione](#principi-di-progettazione)
- [Stack](#stack)
- [Modello dati (Firestore)](#modello-dati-firestore)
- [Struttura del progetto](#struttura-del-progetto)
- [Provarla in locale](#provarla-in-locale-nessuna-credenziale-reale)
- [Test](#test)
- [Ecosistema e infrastruttura](#ecosistema-e-infrastruttura)
- [Deploy](#deploy)

---

## Funzionalità in sintesi

| Area | Cosa fa | Piano |
|---|---|---|
| **Piano HACCP da manuale** | Importa il JSON generato dal manuale: anagrafiche, limiti critici, CCP, calendario dei controlli, registri aggiuntivi, documenti con scadenza | tutti |
| **Dashboard "Oggi"** | Controlli del giorno per momento (apertura, servizio, chiusura), settimana e mese; indicatori; avvisi; scadenze; attività recente | tutti |
| **Temperature frigo e congelatori** | Check per fascia oraria (ore 10 / 13 / 18 / 21, come le colonne del report), range di tolleranza per apparecchio, nota correttiva obbligatoria fuori range | Base |
| **Pulizia e sanificazione** | Checklist per zona con prodotto, tempo di posa e DPI; un tap per segnare "Fatto" | Base |
| **Cotture** | Temperatura al cuore, durata, lotto; non conforme sotto i 75 °C | Base |
| **Abbattimento** | Ciclo positivo/negativo, temperatura iniziale e finale, durata; limiti +3 °C in 90' e -18 °C in 240' | Base |
| **Decongelamento** | Metodo, temperatura finale, "da consumare entro"; non conforme se a temperatura ambiente | Base |
| **Olio di frittura** | Composti polari %, intervento (controllo / rabbocco / filtrazione / sostituzione); non conforme oltre il 25% senza sostituzione | Base |
| **Produzioni ed etichette** | Da una ricetta: lotti degli ingredienti proposti in ordine FEFO, nuovo lotto del prodotto finito, etichetta stampabile | Base |
| **Ricette** | Ingredienti, i 14 allergeni UE, durata, conservazione | Base |
| **Lotti, scadenze, tracciabilità** | Magazzino lotti, avvisi in scadenza/scaduti, ricerca istantanea, catena a monte e a valle | Base |
| **Accettazione merce** | Fornitore, lotto, scadenza, temperatura, imballo ed etichetta, esito; la merce accettata diventa un lotto | Pro |
| **Manutenzione attrezzature** | Ordinaria, straordinaria, taratura; tecnico e prossima scadenza | Pro |
| **Controllo infestanti** | Punto di controllo, esito, ditta | Pro |
| **Non conformità** | Anomalia, causa, azione correttiva, stato aperta/chiusa con chi e quando | Pro |
| **Formazione del personale** | Dipendente, corso, ente, ore, scadenza attestato | Pro |
| **Rifiuti e scarti** | Tipologia (organico, olio esausto, SOA…), quantità, ditta, n. formulario | Pro |
| **Report PDF** | Qualsiasi periodo, filtro zona/apparecchio, scelta dei registri, firma dell'operatore | tutti |
| **Guida HACCP** | Risposte rapide su limiti, tempi, allergeni, documenti; ricerca istantanea, offline | tutti |
| **Anagrafica** | Zone, apparecchiature, mansioni di pulizia, fornitori, moduli attivi, backup JSON | tutti |
| **Offline** | Si registra senza rete, indicatore di sincronizzazione, invio automatico, app apribile offline, ora di rilevazione distinta dall'ora di ricezione | tutti |
| **Dati demo** (solo ambiente di demo) | Locali e frigoriferi personalizzabili, letture sempre nel range, identiche a quelle reali anche nei PDF, rimozione in blocco | — |

---

## Dal manuale HACCP all'app

Ogni locale ha un **manuale di autocontrollo** che dice cosa controllare,
quando, con quali limiti. Invece di configurare l'app a mano:

```
manuale.pdf ──► agente (prompt + schema) ──► piano.json ──► Anagrafica → Piano HACCP → Importa
```

- **Schema** del piano: [`docs/piano-haccp.schema.json`](docs/piano-haccp.schema.json) (JSON Schema 2020-12).
- **Prompt pronto per l'agente** e regole di traduzione: [`docs/piano-haccp.md`](docs/piano-haccp.md).
- **Esempio completo** (Masseria della Piana): [`docs/esempio-piano-haccp.json`](docs/esempio-piano-haccp.json),
  caricabile anche dall'app con "Usa il piano di esempio".

Cosa contiene il piano e cosa ne fa l'app:

| Sezione | Effetto |
|---|---|
| `establishment` | intestazione della dashboard e del Piano HACCP (nome, revisione del manuale, responsabile) |
| `zones`, `equipment`, `cleaningTasks`, `suppliers` | create o aggiornate in Anagrafica, abbinate a quelle esistenti per id del piano o per nome: **reimportare una revisione aggiorna, non duplica** |
| `limits` | sostituiscono i limiti predefiniti (cottura al cuore, abbattimento, decongelamento, olio, preavviso scadenze) in tutte le regole di conformità |
| `ccp` | tabella dei punti critici; limite e azione correttiva compaiono sopra il modulo quando si esegue un controllo collegato |
| `customRegisters` | registri che l'app non ha (es. lavastoviglie, acqua potabile) con campi e regole di non conformità dichiarative (`min`/`max`, `mustBe`, opzioni non conformi); compaiono in navigazione e nei PDF |
| `controls` | **il calendario della dashboard**: registro, frequenza (giornaliera con momenti e giorni di apertura, settimanale, mensile, annuale, al bisogno), apparecchi o mansione, CCP, responsabile, istruzioni e riferimento al manuale |
| `documents` | adempimenti con scadenza (attestati, contratti, analisi) nelle scadenze della dashboard |

L'importazione avviene in tre passi e **non scrive nulla prima della
conferma**:
1. scelta del file;
2. validazione, con errori in italiano e il percorso del campo (es.
   `controls[3].cleaningTaskId: mansione "pavimenti" inesistente`, da
   ripassare all'agente), oppure riepilogo di cosa verrà creato,
   aggiornato, attivato e nascosto;
3. "Importa piano", in un'unica scrittura atomica.

"Rimuovi piano" fa tornare ai controlli di base e lascia intatte
anagrafiche e registrazioni. La sezione **Piano HACCP** (per tutto il
personale, utile da mostrare a un ispettore) presenta il piano in uso:
dati del manuale, CCP, calendario dei controlli, limiti critici con la
fonte (manuale o predefinito), registri aggiuntivi, documenti e scadenze.

---

## Funzionalità nel dettaglio

### Home e navigazione

- **Home** è la schermata iniziale e la prima voce della barra laterale.
  Contiene il cruscotto "Oggi" descritto sotto e la sezione **Situazione
  per area**: un mini-cruscotto per ogni area, ognuno con "Apri".
  - **Temperature**: letture di oggi, fuori range negli ultimi 7 giorni,
    ultima lettura di oggi per ogni apparecchio (valore, ora, "Nessuna
    lettura oggi");
  - **Pulizia e sanificazione**: eseguite oggi, mansioni nel piano;
  - **Registri**: per ogni registro attivo l'ultima registrazione, quante
    negli ultimi 7 giorni e le non conformi;
  - **Magazzino lotti**: disponibili, in scadenza, scaduti;
  - **Produzioni**: oggi e negli ultimi 7 giorni, ultimi lotti prodotti;
  - **Non conformità** aperte;
  - **Piano HACCP**: manuale in uso, controlli, CCP, documenti in
    scadenza.
- **Barra laterale fissa** su tablet e computer (da 1024px): resta
  visibile in ogni sezione, con la voce attiva evidenziata
  (`aria-current`). Su telefono la navigazione completa è in fondo alla
  Home e ogni sezione ha la freccia indietro.
- **Impostazioni** (voce in fondo al menu, per ogni utente):
  - **Aspetto**: gli stessi sette temi del menù digitale (Essenziale,
    Bianco Terracotta, Bianco Oliva, Bianco Vino, Calabria Rustica,
    Uliveto, Notte di Cirò) con anteprima dei colori, e **Automatico /
    Chiaro / Scuro** (ogni tema ha la sua versione scura; Notte di Cirò è
    sempre scuro). Si applica subito, senza "Salva"; è salvato
    sull'utente (`haccpStaff/{uid}.appearance`) e ricordato dal dispositivo,
    così si vede già nella schermata di accesso e offline. Report PDF ed
    etichette restano sempre su bianco.
  - **Menu laterale**: nascondere o mostrare le voci e cambiarne l'ordine
    dentro ogni gruppo (pulsanti su/giù da 40px, niente trascinamento:
    funziona anche al tocco). Salvato sull'utente
    (`haccpStaff/{uid}.navPrefs`), la barra si aggiorna subito e non cambia
    quella degli altri. "Ripristina ordine predefinito" torna all'inizio.
    Una voce nascosta resta raggiungibile da Home e via URL; Impostazioni
    non si può nascondere.

### Cruscotto "Oggi" (in Home)

Progettato secondo i principi dei cruscotti operativi: prima ciò che
richiede un'azione, poi la sintesi, poi il dettaglio.

1. **Avvisi** toccabili: lotti scaduti (rosso), lotti in scadenza e non
   conformità aperte (arancio).
2. **Indicatori**:
   - controlli di oggi fatti sul totale, con barra di avanzamento;
   - conformità degli ultimi 7 giorni (registrazioni conformi sul totale);
   - non conformità aperte;
   - lotti da controllare.
3. **Da fare**: il calendario del piano diviso in *Apertura*, *Durante il
   servizio*, *Chiusura*, *In giornata*, *Questa settimana* e *Questo
   mese*, con il conteggio per gruppo. Ogni riga mostra:
   - il controllo e cosa riguarda (es. "4 apparecchi");
   - il giorno consigliato e il responsabile, se è l'amministratore;
   - chi l'ha fatto e a che ora;
   - lo stato scritto: **Da fare**, **Fatto** oppure "2 di 4" per le
     temperature parziali.

   Un tocco apre il registro giusto, già collegato al controllo: la
   temperatura con la fascia oraria preimpostata, il registro con le
   istruzioni del manuale.
4. **Quando serve**: i controlli legati a un evento (cotture,
   abbattimento, merce in arrivo…) come azioni rapide.
5. **Scadenze** entro 30 giorni: lotti, prossime manutenzioni, attestati
   di formazione, documenti del piano.
6. **Attività recente**: le ultime registrazioni di tutti i registri, con
   le non conformità evidenziate.

Senza un piano importato, la dashboard usa i **controlli di base**:
temperature in apertura e chiusura, il piano di pulizia con le sue
frequenze, cotture, abbattimento e merce come azioni rapide.

Linguaggio volutamente **neutro**: un controllo è "Da fare" o "Fatto",
mai "in ritardo" o "saltato". L'app aiuta a non dimenticare, non
sorveglia, e un test lo verifica.

**Layout responsive**:
- **da 1024px**: barra laterale con tutte le sezioni raggruppate e
  contenuto su due colonne (calendario a sinistra; azioni, scadenze e
  attività a destra);
- **su telefono**: una colonna, con la navigazione completa in fondo.

Viene resa una sola navigazione alla volta. Righe e pulsanti misurano
almeno 48px, e non c'è scorrimento laterale a 393px. Ogni schermata ha il
suo URL (`?sezione=…&registro=…&controllo=…`), quindi il tasto Indietro
funziona e si possono salvare preferiti sul tablet.

### Registro temperature

- Zone (Cucina, Bar, Magazzino, …) e apparecchiature configurabili
  dall'admin, ognuna con il **proprio range di tolleranza** (es. frigo
  carni 0/+4 °C, freezer -22/-18 °C).
- Si sceglie la zona e la **fascia oraria**: Ore 10:00, 13:00, 18:00 e
  21:00, le stesse colonne della scheda nel report. Viene proposta la più
  vicina all'ora attuale, ma si può cambiare: un controllo delle 18 fatto
  alle 19:40 resta nella colonna delle 18, anche nel PDF. Le letture
  registrate prima, con le fasce apertura / metà giornata / chiusura,
  finiscono nella colonna più vicina all'ora in cui sono state prese.
- **Blocco soft fuori range**: il valore non viene mai rifiutato. Se è
  fuori dal range, il modulo chiede un'azione correttiva e salva valore e
  nota **insieme**. Il registro serve a far emergere i problemi, non a
  nasconderli.
- Sotto ogni apparecchio compaiono le letture di oggi in quella fascia:
  valore, ora, operatore, nota.
- **Elemento probatorio**: ogni lettura è firmata da chi è collegato e
  datata dal server. Si corregge solo da chi l'ha registrata, entro 15
  minuti; la correzione resta scritta (chi, quando, valore di prima) anche
  nel PDF. Dopo, nessuno può modificarla o cancellarla: lo impongono le
  regole Firestore, non solo l'interfaccia. Unica eccezione la **modalità
  demo** (Impostazioni, solo admin e solo nell'ambiente di demo).
- **Nomi distinti**: due apparecchi non possono chiamarsi allo stesso modo
  (es. "Freezer 1 cucina", "Freezer 2 cucina"), perché nel registro e nel
  report ogni lettura si riconosce dal nome.
- Ogni lettura porta `source: "manual"`. Le sonde automatiche della Fase 2
  scriveranno `"sensor"` nella stessa collection, senza migrare nulla.

### Check-list inizio lavoro

Digitalizza la scheda del manuale del locale (modello del consulente
SIGRA), da compilare ogni giorno prima di iniziare. È un **percorso
guidato**: una domanda per volta con due pulsanti grandi Sì / No.

| Domanda | Regolare | Azioni correttive previste |
|---|---|---|
| I locali sono puliti? | Sì | 1. Non iniziare la lavorazione · 2. Provvedere alla pulizia dei locali |
| Sono presenti rifiuti o materiali estranei alla lavorazione? | No | 1. Allontanarli · 2. Ripristinare le condizioni igieniche di locali e superfici |
| Gli utensili sono puliti e sanificati? | Sì | 1. Non utilizzarli · 2. Provvedere alla pulizia degli utensili |
| Le celle frigorifere/armadi sono pulite? | Sì | 1. Spostare i prodotti · 2. Pulire celle/armadi |
| I piani di lavoro e i banchi espositivi sono puliti e sanificati? | Sì | 1. Non iniziare · 2. Pulire i piani di lavoro |
| Vesti, sopravvesti e copricapo chiari e puliti? | Sì | 1. Non iniziare · 2. Sostituire gli indumenti · 3. Indossare il copricapo |
| Le mani sono prive di anelli, braccialetti ecc.? | Sì | 1. Non iniziare · 2. Togliersi anelli ecc. · 3. Guanti, ove previsto |
| Le mani sono state lavate? | Sì | 1. Non iniziare · 2. Lavare e asciugare le mani |
| Le mani presentano escoriazioni, foruncoli, piaghe? | No | 1. Non iniziare · 2. Coprire con protezioni impermeabili (guanti) |
| Temperature di cella, armadi e banco idonee (0 / +4 °C)? | Sì | 1. Verificare termostato o termometro · 2. Verificare la cella |

- Una risposta anomala apre le azioni correttive della scheda: senza
  sceglierne almeno una (o scrivere una nota) non si va avanti.
- Alla fine c'è un riepilogo: si può riaprire una domanda e si torna al
  riepilogo; "Registra" salva la voce (non conforme se c'è un'anomalia, con
  l'azione correttiva scritta per esteso).
- Compare nel calendario di Home come controllo di apertura, ed è
  disponibile anche dall'assistente (`haccp_checklist_prepara`).
- Nel PDF è la **griglia della settimana** come sul foglio: righe =
  domande, colonne = giorni, "✓" o "Anomalia · AC 1, 2", e in fondo
  **data e firma del rilevatore** di ogni giorno.
- Le domande sono dati (`src/core/checklists.js`): un'altra scheda a
  domande si aggiunge allo stesso modo.

### Piano di pulizia e sanificazione

- Mansioni per zona con **frequenza** (giornaliera / settimanale /
  mensile), **prodotto**, **tempo di posa** e **DPI**, visibili come chip
  sulla card.
- Un tap su **Fatto** registra chi e quando. Sotto la card compaiono le
  esecuzioni di oggi.
- Per scelta esplicita è un **assistente, non un sorvegliante**: non esiste
  il concetto di mansione "in ritardo" o "saltata". Nessun contatore
  rosso, nessuna colpa: lo storico mostra solo ciò che è stato fatto. Un
  test E2E impedisce che questo linguaggio ricompaia.

### Registri a modulo

Cotture, abbattimento, decongelamento, olio di frittura, accettazione
merce, manutenzioni, infestanti, non conformità, formazione e rifiuti
condividono un unico motore (`src/core/registers.js` + `src/features/registers/RegisterView.jsx`).
Ogni registro è **solo una definizione dichiarativa**: campi (testo,
numero, data, scelta, spunta, fornitore, lotto con suggerimenti dal
magazzino), piano di appartenenza e regola di conformità. Da questa
definizione derivano automaticamente il modulo, lo storico e la tabella
del PDF. Aggiungere un registro nuovo vuol dire aggiungere un oggetto, non
una schermata.

Comportamento comune a tutti i registri:

- campi obbligatori segnati con `*`. Se ne manca uno, il messaggio dice
  esattamente quali ("Compila: Prodotto, Scadenza.");
- **regola di conformità** con i limiti di buona prassi (Reg. CE 852/2004 e
  manuali di settore):

  | Registro | Non conforme se… |
  |---|---|
  | Cotture | temperatura al cuore < 75 °C |
  | Abbattimento positivo | finale > +3 °C o durata > 90 minuti |
  | Abbattimento negativo | finale > -18 °C o durata > 240 minuti |
  | Decongelamento | a temperatura ambiente, oppure in frigo con finale > +4 °C |
  | Olio di frittura | composti polari > 25% senza sostituzione |
  | Accettazione merce | imballo non integro, etichetta non conforme, merce respinta o accettata con riserva |
  | Controllo infestanti | tracce o presenza |

- la voce non conforme **non viene rifiutata**: il modulo elenca i motivi e
  chiede l'azione correttiva (blocco soft, come per le temperature);
- **storico** delle ultime 50 voci, con badge testuale "Conforme" / "Non
  conforme" e filtro "Non conformi";
- **funziona offline**: il modulo si svuota subito e la voce compare nello
  storico anche senza rete. La sincronizzazione avviene in background, e
  un eventuale errore di scrittura viene comunque segnalato.

Le **non conformità** hanno uno stato *aperta / chiusa*. Una voce aperta
compare negli avvisi della dashboard e si chiude con un tap ("Chiudi non
conformità"), registrando chi l'ha chiusa e quando. È l'unica modifica
ammessa su una voce già registrata: un registro di autocontrollo non si
riscrive.

### Accettazione merce → lotti

Ogni fornitura **accettata** (anche con riserva) crea automaticamente un
**lotto in magazzino** con fornitore, lotto del fornitore, scadenza e
quantità. La merce **respinta** resta solo nel registro, con il motivo, e
non entra mai in magazzino.

### Articoli di magazzino (predisposizione del Magazzino)

Anagrafica di ciò che entra in cucina, base del futuro modulo Magazzino
(giacenze, movimenti e inventario arriveranno sopra questa stessa
anagrafica: vedi [`docs/brainstorming-magazzino-assistente.md`](docs/brainstorming-magazzino-assistente.md)).

- **Articolo**: nome, categoria, unità di misura (kg, g, l, ml, pz),
  prezzo per unità, fornitore abituale, **allergeni contenuti** (i 14 del
  Reg. UE 1169/2011). Ricerca istantanea; validazione di nome e prezzo.
- **Lotti collegati all'articolo**: in Accettazione merce il campo
  Prodotto suggerisce gli articoli. Il lotto creato porta `productId` e il
  prezzo d'acquisto (quello della consegna, se indicato, altrimenti quello
  dell'articolo). Il dettaglio lotto mostra "Articolo di magazzino: …"
  oppure "non collegato".
- **"Ingredienti solo da magazzino"** (interruttore in Articoli):
  - **spento**, nel periodo transitorio: un ingrediente o una merce si
    può ancora scrivere a mano e viene segnalato come "non collegato";
  - **acceso**: ricette e accettazione accettano solo articoli in elenco,
    così allergeni, food cost e tracciabilità sono sempre completi.

### Ricette, produzioni ed etichette

- **Ricette** (admin):
  - **ingredienti a righe**: articolo di magazzino (oppure "scritto a mano",
    solo nel periodo transitorio), dose e unità;
  - **resa in porzioni**, durata, conservazione.
- **Allergeni ereditati**: quelli degli articoli usati sono calcolati e
  non si possono togliere ("dal magazzino"). A mano si aggiungono solo
  quelli degli ingredienti non collegati. Se cambia un articolo, la
  ricetta si aggiorna da sola.
- **Food cost**: dose × prezzo dell'articolo, convertendo g↔kg e ml↔l,
  per ricetta e per porzione. Se manca un collegamento, una dose o un
  prezzo è dichiarato "parziale", con l'elenco di cosa manca.
- **Produzioni**: si scelgono la ricetta e le **porzioni prodotte**.
  - Le dosi vengono riportate alle porzioni (es. 20 porzioni di un ragù
    da 10 → carne 2 kg).
  - Per ogni ingrediente sono proposti i lotti **dello stesso articolo**,
    preselezionando quello che scade prima (FEFO), anche se i lotti
    arrivano dopo la scelta della ricetta. Una scelta fatta a mano non
    viene sovrascritta.
  - Un tap registra la produzione con dosi, lotti, allergeni e food cost,
    crea il lotto del prodotto finito (`P-AAAAMMGG-XXXX`, scadenza = oggi
    + durata) e propone **"Stampa etichetta"**.
- **Etichetta** (100×70 mm, adatta alle etichettatrici termiche, si stampa
  anche su A4): nome, lotto, data e ora di produzione, operatore,
  quantità, ingredienti, **allergeni in maiuscolo grassetto**,
  conservazione, "da consumare entro". Si può ristampare dal dettaglio del
  lotto.

### Lotti, scadenze e tracciabilità

- **Ricerca istantanea** per codice lotto, prodotto o fornitore, senza
  distinguere maiuscole e accenti.
- Filtri: *In magazzino*, *In scadenza*, *Scaduti*, *Tutti*. Ogni lotto ha
  un badge di stato testuale ("Scade tra 2 g", "Scaduto", "Valido",
  "Esaurito", "Smaltito").
- **Dettaglio lotto**: origine (ingresso o produzione interna), fornitore,
  scadenza, quantità, chi l'ha registrato, allergeni.
  - **A monte**: per un prodotto finito, i lotti degli ingredienti
    (toccabili, quindi si risale fino al fornitore).
  - **A valle**: tutte le produzioni che hanno usato quel lotto. È quello
    che serve in caso di **richiamo** (Reg. CE 178/2002, art. 18).
- Un lotto **non si cancella mai**: si chiude come *Esaurito* o
  *Smaltito*, con chi e quando, e resta consultabile.

### Report PDF per i controlli

- Periodo **libero** (nessun vincolo mensile o settimanale: l'ispettore
  chiede quello che chiede), filtro per zona e apparecchio, scelta dei
  registri da includere (temperature, pulizie e ognuno dei registri a
  modulo, produzioni comprese).
- **Intestazione con il logo del locale.**
- **Temperature nel formato della scheda del manuale**: un blocco per
  giorno con le colonne **Ore 10:00, 13:00, 18:00, 21:00** e una riga per
  apparecchio (nome, zona, range). Ogni lettura va nella colonna più vicina
  all'ora in cui è stata presa, con ora e operatore; i fuori range sono
  evidenziati e le loro azioni correttive elencate sotto il blocco; in
  fondo la **firma del responsabile** (chi ha registrato quel giorno).
- **Check-list inizio lavoro** come griglia settimanale (vedi sopra).
- Per gli altri registri una tabella con data, ora, tutti i campi, esito
  con motivi e azione correttiva, operatore e **firma digitale**.
- "Genera PDF" si attiva solo quando zone e apparecchi sono stati letti,
  così nomi e range non escono mai vuoti.
- La firma (immagine caricata nel Profilo) compare **solo sulle voci che
  quell'operatore ha compilato da autenticato**. Data e ora sono sempre
  quelle reali del server.
- Il PDF lo genera il browser ("Stampa → Salva come PDF"): nessuna libreria
  PDF da mantenere. Le voci demo sono sempre escluse.

### Guida HACCP

Promemoria operativo consultabile anche offline: temperature di
conservazione, cotture, abbattimento, decongelamento, olio, controllo
merci, FEFO, richiami, etichette, i 14 allergeni, pulizia e sanificazione,
infestanti, formazione, cosa chiede un ispettore, cosa fare con un valore
fuori limite. Ha la ricerca istantanea e i filtri per argomento. Non invia
dati all'esterno e non sostituisce il manuale di autocontrollo del locale.

### Anagrafica (admin)

- **Zone**: aggiungi, rinomina, elimina (solo se non hanno più
  apparecchi).
- **Apparecchiature**: nome, zona, range min/max; si possono disattivare
  senza perdere lo storico.
- **Mansioni di pulizia**: zona, frequenza, prodotto, tempo di posa, DPI;
  attiva/disattiva.
- **Fornitori**: ragione sociale, P.IVA, telefono, email, prodotti forniti.
- **Logo del locale**: compare nella barra laterale, nella schermata di
  accesso, nella Home e nell'intestazione dei report. Predefinito
  `public/logo.jpg`; l'admin ne carica un altro, salvato nel database
  (`settings/branding`) come PNG senza perdita, al massimo 600×240.
- **Moduli attivi**: vedi [Piani](#piani-base--pro-e-moduli-attivi).
- **Backup**: scarica in un unico JSON tutte le collection, da archiviare
  o consegnare al consulente HACCP.

### Profilo

Nome, ruolo e **firma**, salvata **direttamente nel database**
(`haccpStaff/{uid}.signatureUrl`, nessun servizio esterno):

- **firma sullo schermo** con il dito o il mouse, oppure **foto** della
  firma su un foglio;
- l'immagine viene ripulita nel browser (`src/ui/imageTools.js`): margini
  tolti, sfondo chiaro reso trasparente, tratto centrato in un riquadro
  **allungato 600×200** (3:1, la forma di una firma), salvata in **PNG
  senza perdita** e sotto i 400 KB (il limite di un documento Firestore è
  1 MB);
- un'immagine senza tratto viene rifiutata con un messaggio chiaro.

### Dati demo (admin, solo ambiente di demo, in Impostazioni → Modalità demo)

Per preparare in pochi minuti un'app "piena" da presentare al cliente,
**identica alla versione finale**:

1. **Locali e frigoriferi** si aggiungono, rinominano, modificano (range
   min/max) ed eliminano direttamente dalla schermata, con conferma prima
   di eliminare;
2. si scelgono **periodo** (oggi → ultimi 3 mesi) e **apparecchi da
   includere**, e si generano le letture: **sempre dentro il range di ogni
   apparecchio**, addensate verso il centro come un frigo che lavora bene.
   I fuori range, con la loro azione correttiva, compaiono solo attivando
   l'opzione apposita. Ogni giorno ha una lettura per apparecchio in
   ciascuna fascia (ore 10, 13, 18, 21), quindi la scheda del report è
   piena, senza caselle vuote. Le pulizie seguono la frequenza di ogni
   mansione: le giornaliere ogni giorno, senza giorni saltati;
3. le voci generate sono **indistinguibili da quelle inserite a mano** in
   ogni schermata, negli indicatori e nei **PDF esportati**. Si rimuovono
   in blocco quando servono dati puliti.

La sezione esiste **solo in un ambiente di demo** (`VITE_DEMO_MODE=true`:
`npm run dev:local`, i test E2E, oppure un deploy dedicato con un
progetto Firebase di demo). In una build senza quel flag, cioè la
produzione del locale, non compare né in navigazione né via URL. Così
letture inventate non possono mai finire nei registri che si mostrano
all'ASL. Internamente le voci generate portano `source: "demo"` solo per
la rimozione in blocco; il campo non viene mai mostrato.

### Offline e sincronizzazione

Pensato per il tablet in cucina con il wifi che va e viene:

- **Le registrazioni non aspettano mai il server.** Temperature, pulizie,
  registri, produzioni e anagrafiche si salvano subito nella cache
  persistente del dispositivo (IndexedDB) e il modulo si svuota. Senza
  rete la voce compare comunque in elenco, con la nota "in attesa di
  invio".
- **Indicatore di sincronizzazione** sempre visibile quando serve, con
  testo esplicito:
  - "Offline · 2 registrazioni salvate sul dispositivo, verranno inviate
    al ritorno della connessione";
  - "Sincronizzazione in corso…";
  - "Tutte le registrazioni sono sincronizzate".
- **Invio automatico** al ritorno della rete, anche dopo aver chiuso e
  riaperto l'app nel frattempo.
- **L'app si apre anche senza rete**: un service worker (`public/sw.js`,
  solo nella build di produzione) tiene in cache l'interfaccia, mentre i
  dati arrivano dalla cache di Firestore.
- **Ora di rilevazione e ora di ricezione**:
  - ogni voce salva `recordedAt` (orologio del dispositivo: quando
    l'operatore ha misurato) e `createdAt` (ora del server: quando il dato
    è arrivato);
  - schermate, calendario e report usano l'ora di rilevazione, quindi una
    lettura fatta alle 8:00 senza rete resta delle 8:00;
  - se il dato è arrivato al server più di 10 minuti dopo, il PDF lo
    dichiara ("inviata il 27/11/2026 alle 14:05").

---

## Ruoli e permessi

| | Operatore | Admin |
|---|---|---|
| Temperature, pulizie, tutti i registri, produzioni, lotti, guida, profilo | ✓ | ✓ |
| Anagrafica (zone, apparecchi, mansioni, fornitori, moduli, backup) | | ✓ |
| Ricette | | ✓ |
| Report PDF | | ✓ |
| Dati demo | | ✓ |

Gli account si creano a mano: non esiste l'autoregistrazione pubblica. Un
documento `haccpStaff/{uid}` assegna il ruolo. Un account senza ruolo vede un
messaggio dedicato invece dell'app.

## Piani Base / Pro e moduli attivi

Ogni registro appartiene a un piano (`plan` in `src/core/registers.js`). In
**Anagrafica → Moduli attivi** l'admin accende o spegne i singoli registri.
Uno spento sparisce dalla dashboard, ma le voci già registrate restano nei
report. Serve sia a proporre il prodotto in due piani commerciali, sia a
nascondere ciò che un locale non usa (es. niente friggitrice, niente
registro olio). Un modulo mai configurato è attivo.

---

## Interfaccia e tema

Gli stessi temi del menù digitale, perché chi passa dalla cassa al tablet
HACCP si ritrovi a casa. Il predefinito è **Essenziale**; ognuno può
sceglierne un altro in Impostazioni (`src/ui/themes.js`: colori chiari e
scuri di ogni tema, `src/ui/appearance.js`: scelta corrente). Essenziale:

- **sfondo bianco**, testo quasi nero, un solo colore d'accento
  terracotta, font **Roboto**;
- palette costruita sulla regola **60-30-10** (bianco dominante, grigi
  neutri per testo e filetti, un accento) e verificata **WCAG 2.1 AA** sul
  bianco: testo 17:1, testo secondario 7:1, accento `#A14A22` 6:1;
- **colori di stato fissi**, identici a quelli della cassa (`STATUS`: ok,
  attesa, pericolo, info, neutro) e **sempre accompagnati da un testo**;
- bersagli touch **≥ 48px**, campi alti 44px, filtri a "pillole";
- **modalità scura** automatica (preferenza di sistema) o scelta a mano,
  per le cucine poco illuminate a fine servizio;
- ogni tema verificato **WCAG 2.1 AA** in chiaro e in scuro dai test
  (testo ≥ 4,5:1 su sfondo, schede e righe evidenziate, accento ≥ 3:1,
  testo dei pulsanti ≥ 4,5:1);
- `prefers-reduced-motion` rispettato, focus da tastiera visibile.

Token e componenti condivisi sono in `src/ui/shared.jsx`: `TOKENS`, `STATUS`,
`TYPE`, `SPACE`, `Field` (etichetta collegata via `htmlFor`),
`PrimaryButton`, `StatusPill`, `Chip`, `TopBar`, `EmptyState`.

## Principi di progettazione

1. **Il registro non nasconde nulla**: un valore fuori limite si registra
   sempre, insieme all'azione correttiva.
2. **Le pulizie non puniscono**: si registra ciò che è stato fatto, mai ciò
   che manca.
3. **La firma non compila al posto tuo**: compare solo sulle voci del suo
   autore, con data e ora reali.
4. **Nulla si cancella dalla storia**: lotti chiusi e non cancellati, non
   conformità chiuse e non modificate, apparecchi disattivati e non
   eliminati.
5. **Funziona senza rete**: nessuna attesa del server per compilare.
6. **Dati, non schermate**: i registri sono definizioni dichiarative.

## Stack

- **React 18** + **Vite 5**, JavaScript (niente TypeScript), stili inline
  con variabili CSS: nessun framework CSS, nessun router (hook
  `useUrlState`).
- **Firebase Authentication** (email/password) e **Cloud Firestore** con
  cache persistente offline.
- Firme e logo **salvati in Firestore** come PNG già ridotti nel browser
  (nessun servizio di immagini esterno).
- **lucide-react** per le icone.
- **Playwright** per i test E2E, contro l'**emulatore Firebase in Docker**.
- **ESLint 9**.

## Modello dati (Firestore)

| Collection | Contenuto |
|---|---|
| `haccpStaff/{uid}` | `name`, `role` (`admin` / `operatore`), `signatureUrl` |
| `zones` | `name`, `order` |
| `equipment` | `name`, `zoneId`, `tMin`, `tMax`, `active` |
| `temperatureLogs` | `equipmentId`, `zoneId`, `value`, `slot`, `outOfRange`, `correctiveNote`, `source` (`manual` / `sensor` / `demo`), `userId`, `userName`, `recordedAt` (ora di rilevazione, dispositivo), `createdAt` (ora di ricezione, server) |
| `cleaningTasks` | `name`, `zoneId`, `frequency`, `product`, `dwellTime`, `ppe`, `active` |
| `cleaningLogs` | `taskId`, `taskName`, `zoneId`, `userId`, `userName`, `createdAt` (`source: "demo"` solo per i dati demo) |
| `registerEntries` | `registerType` (id in `registers.js`, oppure `produzione`), `values` (campi del modulo), `nonConforming`, `reasons[]`, `correctiveNote`, `lotId`, `source`, `userId`, `userName`, `createdAt`; per le non conformità anche `closedBy`, `closedAt` |
| `suppliers` | `name`, `vat`, `phone`, `email`, `products`, `active` |
| `lots` | `origin` (`ingresso` / `produzione`), `code`, `product`, `supplierId`, `recipeId`, `expiry` (`AAAA-MM-GG`), `quantity`, `status` (`disponibile` / `esaurito` / `smaltito`), `ingredientLotIds[]`, `ingredients[]`, `allergens[]`, `storage`, `registerEntryId`, `userName`, `createdAt` |
| `products` | `name`, `category`, `baseUnit`, `unitCost` (€/unità), `supplierId`, `allergens[]`, `active` |
| `recipes` | `name`, `ingredients[]` (`{ productId, name, qty, unit }`; le ricette precedenti con `string[]` restano leggibili), `allergens[]` (solo quelli aggiunti a mano), `portions`, `shelfLifeDays`, `storage` |
| `settings/modules` | `{ <registroId>: boolean }` |
| `settings/branding` | `logo` (PNG in data URL, `null` = predefinito), `updatedBy`, `updatedAt` |
| `settings/inventory` | `strictIngredients` (ingredienti solo da magazzino) |
| `settings/plan` | `plan` (il JSON importato), `maps` (id del piano → id dei documenti per zone, apparecchi, mansioni, fornitori), `importedAt`, `importedBy`, `fileName` |

Zone, apparecchi, mansioni e fornitori creati dal piano portano `planId`.
Le voci dei registri compilate da un controllo del calendario portano
`controlId`.

Le regole sono in `firestore.rules`; gli indici compositi (report filtrati
per zona o apparecchio, storico per registro) in `firestore.indexes.json`.

## Struttura del progetto

```
src/
  App.jsx                 # login/ruoli, navigazione, routing via URL
  Dashboard.jsx           # dashboard "Oggi": avvisi, indicatori, calendario, scadenze, attività
  plan.js                 # piano HACCP: validazione, anteprima, importazione, lettura
  schedule.js             # calendario dei controlli e stato Da fare/Fatto (funzioni pure)
  PlanView.jsx            # piano HACCP in lettura (CCP, controlli, limiti, documenti)
  shared.jsx              # stili globali (variabili del tema), STATUS, componenti UI, formattazione
  themes.js               # i temi del menù in chiaro e scuro, CSS delle variabili, contrasto
  appearance.js           # tema scelto su questo dispositivo (localStorage)
  Settings.jsx            # Impostazioni: aspetto e menu laterale
  staff-shared.jsx        # sessione, login, ruoli
  TemperatureCheck.jsx    # registro temperature
  CleaningPlan.jsx        # piano di pulizia
  registers.js            # catalogo dichiarativo dei registri a modulo + regole di conformità
  RegisterView.jsx        # modulo + storico generati dalla definizione
  Production.jsx          # produzioni da ricetta (FEFO) + etichetta
  Traceability.jsx        # lotti, scadenze, tracciabilità a monte/valle
  Recipes.jsx             # ricette e allergeni (admin)
  Label.jsx               # etichetta stampabile (?print=label)
  Report.jsx, PrintReport.jsx  # esportazione PDF (?print=1)
  Guide.jsx               # guida HACCP consultabile
  Admin.jsx               # anagrafica, fornitori, moduli, backup
  Profile.jsx             # firma (sullo schermo o da foto), salvata nel database
  ChecklistWizard.jsx     # percorso guidato delle check-list a domande
  CompanyLogo.jsx, LogoPanel.jsx, branding.js  # logo del locale
  imageTools.js           # firma e logo: ritaglio, trasparenza, ridimensionamento, PNG
  DemoData.jsx            # dati demo (admin)
  zones.js, equipment.js, temperatureLogs.js, cleaningTasks.js, cleaningLogs.js,
  registerEntries.js, suppliers.js, lots.js, recipes.js, productions.js,
  labels.js, settings.js, backup.js, demoData.js, staffProfile.js  # data layer
  firebase-db.js, firebase-auth.js, cloudinary.js                  # client dei servizi
  core/                   # logica pura senza Firebase, condivisa con il bot:
    lotLogic.js           #   codici lotto, scadenze, ricerca, FEFO
    inventory.js          #   unità, conversioni, abbinamento articoli, euro
    recipeLogic.js        #   allergeni, ingredienti, dosi, food cost
    records.js            #   forma dei documenti dei registri (temperature, pulizie, voci, lotti, produzioni)
    checklists.js         #   domande e regole della check-list inizio lavoro
    temperatureGrid.js    #   griglia del report: un giorno per riga, colonne 10/13/18/21
bot/
  haccp.manifest.json     # strumenti esposti all'assistente (interfaccia comune v1.1)
  plugin.js               # gestori degli strumenti (solo ctx.db, nessun import di Firebase)
  files.json              # moduli puri che il bot copia insieme al plugin
  contract/               # copia del validatore del contratto (fonte: Automation-BOT/contract)
scripts/  seed-emulator.js (dati demo), export-seed-data.sh
tests/    spec Playwright + helper e pulizia dati
```

---

## Provarla in locale (nessuna credenziale reale)

Richiede Node 20+ e Docker.

```bash
npm install
npm run dev:local     # avvia emulatore (Docker) + dati demo + dev server
```

Account dell'emulatore (validi solo in locale):

| Ruolo | Nome | Email | Password |
|---|---|---|---|
| Admin | Valentin | `admin@test.local` | `Test1234!` |
| Operatore | Operatore di test | `operatore@test.local` | `Test1234!` |

I dati demo comprendono 3 zone, 3 apparecchi, 2 mansioni di pulizia, 2
fornitori, 3 lotti (uno in scadenza tra 2 giorni, per vedere l'avviso) e
la ricetta "Ragù di carne". Per popolare anche lo storico delle
temperature e delle pulizie: **Dati demo** dalla dashboard admin.

Per collegarsi a un progetto Firebase reale: copia `.env.example` in
`.env`, compila i valori e usa `npm run dev`.

| Comando | Cosa fa |
|---|---|
| `npm run dev` | dev server contro il progetto Firebase di `.env` |
| `npm run dev:local` | emulatore + seed + dev server in ambiente di demo, senza `.env` |
| `npm run build` | build di produzione in `dist/` |
| `npm run lint` | ESLint |
| `npm run test:e2e` | suite Playwright completa (avvia, popola e spegne l'emulatore) |
| `npm run test:e2e:ui` | Playwright in modalità interattiva |
| `npm run emulators:up` / `emulators:down` | avvia (ricostruendo l'immagine con le regole aggiornate) / ferma l'emulatore |
| `npm run seed:emulator` | ripopola l'emulatore (idempotente) |

## Test

57 test Playwright (47 E2E e di logica, più 7 di contratto sull'interfaccia del bot e 3 sulle schede del manuale), eseguiti contro l'emulatore e mai contro un
progetto reale. Ogni funzionalità e ogni correzione arriva con il suo test
di contratto:

| Spec | Copre |
|---|---|
| `magazzino` | articolo (validazione, prezzo, allergeni, modifica); accettazione merce → lotto collegato all'articolo con prezzo; food cost del ragù (1,28 € a porzione); produzione da 20 porzioni con dosi raddoppiate, lotto FEFO dell'articolo preselezionato anche se i lotti arrivano dopo, food cost 25,60 € registrato |
| `magazzino-rigoroso` (progetto `piano`, da solo) | con "Ingredienti solo da magazzino" acceso: niente ingrediente "scritto a mano", merce fuori anagrafica rifiutata, nessuna voce scritta |
| `bot-contract` | manifest e plugin del bot rispettano l'interfaccia comune; il validatore rifiuta prefisso errato, scrittura diretta senza bozza, strumenti obbligatori mancanti, verbi non comuni, duplicati, versione, regole, ruoli non dichiarati e gestori orfani; plugin e `src/core/` senza Firebase e `bot/files.json` completo; temperatura fuori range senza azione → NEEDS_ACTION; apparecchio ambiguo → AMBIGUOUS; produzione dal bot con FEFO, dosi, allergeni, food cost e stessa forma dei documenti dell'app |
| `home-nav` | Home con la situazione per area (lettura appena fatta, lotti in scadenza, registri); barra laterale fissa con voce attiva; "Apri" di un'area; Impostazioni → menu laterale (nascondi, sposta, barra aggiornata subito, Impostazioni non nascondibile, persistenza dopo ricaricamento, ripristina); Home su telefono |
| `settings` | stessi temi del menù e contrasti AA in chiaro e scuro; valori salvati non validi → predefinito; tema e scuro applicati subito, salvati sull'account, restano dopo il ricaricamento; Automatico segue il dispositivo; su un browser nuovo il tema arriva dall'account; Notte di Cirò sempre scuro; report su bianco |
| `dashboard` | controlli di base, indicatori, gruppi per momento, nessun linguaggio punitivo, scadenze, azioni rapide, navigazione; telefono senza scorrimento laterale e righe ≥ 48px |
| `piano-haccp` (progetto Playwright separato, gira da solo dopo gli altri) | file non valido → errori e nulla importato; importazione → anagrafiche create → intestazione e calendario in dashboard → controllo del manuale con istruzioni e CCP → regola di non conformità del registro personalizzato → "Fatto" → limiti del manuale applicati → Piano HACCP consultabile → rimozione |
| `auth-login` | login, errori, account senza ruolo |
| `offline` | temperatura registrata senza rete: campo svuotato, voce "in attesa di invio", avviso offline, sincronizzazione al ritorno della rete, dato presente dopo un ricaricamento |
| `production-build` (build di produzione servita da `vite preview`) | niente "Dati demo" né in navigazione né via URL; l'app si riapre offline grazie al service worker e lo segnala |
| `admin-anagrafica` | zona + apparecchio; nome duplicato rifiutato; eliminazione con conferma (annulla / conferma) di apparecchio e locale |
| `temperature-check` | lettura in range, fuori range con nota obbligatoria |
| `cleaning-plan` | prodotto/posa/DPI, "Fatto", nessun linguaggio di ritardo |
| `registers` | cottura conforme, non conforme con azione correttiva e filtro, campi obbligatori, non conformità aperta → avviso in dashboard → chiusura |
| `traceability` | accettazione → lotto ricercabile con fornitore, merce respinta fuori magazzino, ricerca per fornitore e nessun risultato, avviso scadenze → filtro, produzione FEFO → storico → etichetta con allergeni → tracciabilità a valle e a monte |
| `admin-modules` | fornitore → accettazione, ricetta con ingrediente scritto a mano e articolo di magazzino (allergene ereditato non modificabile, food cost parziale, "1 non collegato") → produzioni, moduli on/off in dashboard, backup JSON, PDF con registri a modulo, guida |
| `report-export` | PDF con temperature nel formato della scheda (blocco per giorno, colonne 10/13/18/21, riga per apparecchio con zona, firma del responsabile), pulizie e firma; ora di rilevazione con dicitura "inviata …" per i dati arrivati in ritardo |
| `checklist` | check-list inizio lavoro: percorso domanda per domanda, anomalia senza azione correttiva bloccata, riapertura dal riepilogo, voce conforme / non conforme con l'azione scelta, griglia settimanale nel PDF con firma del rilevatore |
| `report-grid` | logica pura: colonna oraria più vicina, griglia per giorno e apparecchio, domande e verso delle risposte della check-list, azioni correttive, settimana da lunedì |
| `profile-signature` | firma disegnata a schermo e da foto: PNG 600×200 salvato nel database, sfondo trasparente, sotto i 400 KB, ancora presente dopo il ricaricamento; immagine vuota rifiutata |
| `branding` | logo predefinito in accesso, app e report; logo caricato dall'admin salvato nel database, mostrato nella barra laterale e nel report, ripristino del predefinito |
| `demo-data` | locale e frigo creati, rinominati e modificati dalla schermata demo; generazione solo sugli apparecchi scelti; tutte le letture nel range; PDF filtrato con tutte le letture generate, "Regolare" e nessuna traccia di "demo"; rimozione in blocco; eliminazione del frigo; pulizie e opzione fuori range |

Regole di contract testing del repo: [CLAUDE.md](./CLAUDE.md).

---

## Prossimi passi

Magazzino digitale (carichi, giacenze per lotto, inventario), assistente
in linguaggio naturale ("ho preparato una cacio e pepe con il pecorino del
lotto…" → scheda di produzione e tracciabilità compilate) e food cost
automatico dalle dosi delle ricette: vedi il documento di lavoro
[`docs/brainstorming-magazzino-assistente.md`](docs/brainstorming-magazzino-assistente.md)
e [ROADMAP.md](./ROADMAP.md).

### Assistente (bot)

L'assistente è un servizio a sé, nella repo
[Automation-BOT](https://github.com/Octavian-Alexandru-Dev/Automation-BOT)
(Cloudflare Workers e modello linguistico gratuiti, senza carta di credito).
HACCP Control gli **espone le sue funzioni** nella cartella `bot/`,
rispettando l'[interfaccia comune](https://github.com/Octavian-Alexandru-Dev/Automation-BOT/blob/main/contract/README.md):

- `bot/haccp.manifest.json` dichiara 23 strumenti, 19 già disponibili (16 di dominio più i 3 obbligatori):
  riepilogo di oggi, apparecchi e temperature, pulizie, registri a modulo
  (anche l'accettazione merce, che crea il lotto), non conformità
  (elenco e chiusura), ricette con allergeni e food cost, articoli, lotti e
  scadenze, tracciabilità a monte e a valle, produzione da ricetta, chiusura
  lotti, check-list inizio lavoro. In arrivo: report PDF, ricette e articoli nuovi, giacenze.
- `bot/plugin.js` li implementa senza Firebase, con il client che gli passa
  il bot (Firestore REST con il token della persona: **valgono queste stesse
  `firestore.rules`**). Nessuno strumento scrive: prepara una bozza che la
  persona conferma con un tocco.
- La logica è quella dell'app, spostata in `src/core/` e usata sia
  dall'interfaccia sia dal plugin: una voce registrata dall'assistente è
  **identica** a una registrata a mano (report, PDF, tracciabilità), con in
  più `via: "assistente"` e `conversationId`.
- Chi modifica una funzione dell'app aggiorna nello stesso commit il suo
  strumento e `tests/bot-contract.spec.js`.

## Ecosistema e infrastruttura

| | Menù digitale e cassa | HACCP Control |
|---|---|---|
| Pubblico | clienti (menù) + staff | solo staff |
| Stack | React + Vite + Firebase | React + Vite + Firebase |
| Tema | temi selezionabili, "Essenziale" in uso | stessi temi, scelti da ognuno in Impostazioni (predefinito "Essenziale") |
| Progetto Firebase | dedicato | **dedicato** |
| Deploy | GitHub Actions su push a `main` | manuale (vedi sotto) |

I **progetti Firebase sono separati** di proposito: una regola sbagliata o
un incidente in uno non può mai toccare l'altro, e i due prodotti restano
deployabili e vendibili separatamente. Gli account staff vanno creati in
entrambi, con le stesse credenziali per comodità.

## Struttura del codice

```
src/
  main.jsx            avvio (service worker, tema)
  app/                guscio: App, barra laterale, stato di sincronizzazione
  firebase/           collegamento ad Auth e Firestore (emulatore nei test)
  ui/                 componenti comuni, icone, temi, immagini, logo
  staff/              chi è collegato: ruolo (haccpStaff/{uid}), profilo, firma
  core/               logica pura senza Firebase né React (la usa anche il bot)
  features/
    temperature/      rilevazione temperature
    cleaning/         piano pulizie
    registers/        registri a modulo e check-list
    traceability/     accettazione merce, lotti, produzioni, etichette
    catalog/          articoli, ricette, fornitori
    report/           report e stampa
    plan/             piano HACCP importato
    dashboard/        home
    admin/            anagrafica (zone, apparecchiature)
    settings/         impostazioni, logo, backup
    guide/            guida
    demo/             dati demo
```

## Deploy

Automatico a ogni push su `main` (`.github/workflows/deploy.yml`): lint e
test E2E, poi regole, indici e sito. L'app sta nel progetto Firebase del menù
(`menu-masseria-della-pian`, stessi account) sul sito
`haccp-masseria-della-piana` → https://haccp.masseria-della-piana.it.

- Secrets del repo: le sei `VITE_FIREBASE_*` (web app "HACCP Control" del
  progetto del menù) e `FIREBASE_SERVICE_ACCOUNT_MENU` (account di servizio
  `github-haccp-deploy`, solo permessi di hosting, regole e indici).
- Le regole pubblicate sono quelle del menù + queste, unite da
  `scripts/merge-rules.js` (vedi CLAUDE.md → Deploy).
- Primo accesso: un account del menù entra nell'HACCP solo con un documento
  `haccpStaff/{uid}` con `role: "admin"` o `"operatore"`.
