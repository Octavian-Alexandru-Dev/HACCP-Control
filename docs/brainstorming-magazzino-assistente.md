# Brainstorming: magazzino, assistente in linguaggio naturale, food cost

> Documento di lavoro, aperto. Raccoglie idee e decisioni da prendere per
> la prossima fase dell'ecosistema Masseria della Piana. Niente qui è
> ancora implementato, salvo dove indicato come **già esistente**.
> Ultimo aggiornamento: 27/11/2026 (aggiunta la predisposizione M1 e la
> proposta di collegamento menù ↔ HACCP, § 9).

---

## 1. La visione: un solo flusso, tre app

Oggi l'ecosistema ha due app con deploy separati:

| App | Cosa sa | 
|---|---|
| **Menù e cassa** (menu-masseria) | piatti, prezzi, **costo interno** per piatto, comande, vendite, statistiche |
| **HACCP Control** | fornitori, **lotti** in ingresso, scadenze, ricette con allergeni, **produzioni** con i lotti usati, registri di sicurezza |

Manca il pezzo che le unisce: il **magazzino**, cioè la versione digitale
di ciò che c'è fisicamente in dispensa e nelle celle. Con quello il flusso
diventa continuo:

```
consegna ──► carico a magazzino (lotti, quantità, prezzi) ──► produzione in cucina
   │                         │                                     │
   │ HACCP: accettazione     │ scadenze, giacenze, inventario      │ HACCP: scheda di tracciabilità
   ▼                         ▼                                     ▼
fornitore ◄─── rintracciabilità ───► lotto ◄──── food cost ────► piatto venduto in cassa
```

Ogni grammo che entra ed esce lascia una traccia, e da quella traccia
discendono automaticamente tracciabilità HACCP, giacenze, ordini e food
cost.

## 2. Cosa esiste già (base da cui partire)

- **Lotti** (`lots` in HACCP Control): codice, prodotto, fornitore,
  scadenza, quantità come testo libero, stato disponibile / esaurito /
  smaltito.
- **Accettazione merce**: ogni fornitura accettata crea un lotto.
- **Ricette**: ingredienti (solo nomi, senza quantità), allergeni, durata.
- **Produzioni**: scelgono i lotti in ordine FEFO, creano il lotto del
  prodotto finito, stampano l'etichetta e collegano ingredienti e
  prodotto (rintracciabilità a monte e a valle).
- **Costo interno dei piatti** nel menù (`menuCosts`), oggi inserito a
  mano.

Mancano: **quantità numeriche con unità di misura**, **prezzi di
acquisto**, **movimenti** di carico e scarico, **giacenza** calcolata.

> **Già predisposto** (27/11/2026): anagrafica articoli (`products`) con
> unità, prezzo e allergeni; ricette con ingredienti a righe collegati agli
> articoli e dosi; allergeni ereditati; food cost per ricetta, porzione e
> produzione; lotti collegati all'articolo; interruttore "Ingredienti solo
> da magazzino" (spento nel periodo transitorio). Mancano giacenze,
> movimenti e inventario.

## 3. Modulo Magazzino: requisiti

### 3.1 Funzioni

1. **Anagrafica articoli**: nome, categoria, unità di misura base (kg, l,
   pz), unità d'acquisto con fattore di conversione (cartone da 6 × 1 l),
   allergeni, fornitore abituale, scorta minima, ubicazione abituale.
2. **Carico (consegne)**: una consegna = DDT/fattura con più righe
   (articolo, lotto, scadenza, quantità, prezzo unitario). Il carico **è**
   l'accettazione merce HACCP: un solo gesto per due scopi, senza doppio
   inserimento.
3. **Giacenze per lotto e per ubicazione** (cella 1, dispensa, bar…),
   calcolate dai movimenti e mai scritte a mano.
4. **Scarichi**, ognuno con il suo motivo: produzione, vendita (dalla
   cassa), scarto/smaltimento, reso al fornitore, consumo interno.
5. **Inventario**: conta fisica periodica, con differenze registrate come
   rettifiche tracciate (chi, quando, perché).
6. **Sotto scorta e ordini suggeriti**: elenco di cosa riordinare, per
   fornitore, con le quantità consumate di solito.
7. **Storico movimenti** consultabile per articolo, lotto, fornitore e
   periodo.

### 3.2 Modello dati proposto

| Collection | Campi principali |
|---|---|
| `products` | `name`, `category`, `baseUnit`, `purchaseUnits[]` (`{ label, factor }`), `allergens[]`, `supplierId`, `minStock`, `location` |
| `deliveries` | `supplierId`, `docType` (DDT/fattura), `docNumber`, `date`, `lines[]`, `registerEntryId` (accettazione HACCP), `attachmentUrl` |
| `lots` (esistente, esteso) | + `productId`, `unitCost`, `initialQty`, `baseUnit`, `location` |
| `stockMovements` | `type` (carico / produzione / vendita / scarto / reso / rettifica), `lotId`, `productId`, `qty` (con segno, in unità base), `unitCost`, `reason`, `refs` (`productionId`, `orderId`, `deliveryId`), `userId`, `createdAt` |

Regola chiave: **i movimenti sono un registro immutabile** (solo
aggiunte). La giacenza di un lotto è la somma dei suoi movimenti, così non
può "sparire" niente senza una riga che lo spieghi. È lo stesso principio
dei registri HACCP.

### 3.3 Dove vive il magazzino (decisione da prendere)

| Opzione | Pro | Contro |
|---|---|---|
| **A. Modulo dentro HACCP Control** | i lotti sono già lì; carico = accettazione; un solo database per la tracciabilità | HACCP diventa più grande; la cassa deve parlare con un altro progetto Firebase |
| **B. Terza app separata** | coerente con "un deploy per prodotto"; vendibile da sola | tre progetti da sincronizzare; i lotti andrebbero spostati o duplicati |
| **C. Progetto Firebase condiviso per i dati "di cucina"** (lotti, articoli, movimenti, ricette), app separate come interfacce | un solo luogo di verità, nessuna sincronizzazione; login unico possibile | va rivista la separazione dei progetti scelta finora |

**Proposta:** partire con **A**. Il magazzino nasce come modulo di HACCP
Control, perché i lotti sono già lì, e il menù e la cassa vi accedono
tramite una piccola API (Cloud Functions) per due cose sole: leggere il
food cost dei piatti e inviare gli scarichi delle vendite. Se l'ecosistema
cresce, si passa a **C** senza cambiare le interfacce.

## 4. L'assistente: "ho preparato una cacio e pepe…"

### 4.1 L'idea

In cucina nessuno ha tempo di compilare moduli. L'operatore dice (o
scrive):

> "Ho preparato 4 porzioni di cacio e pepe, pecorino del lotto PR-1124 e
> i tonnarelli dell'ultima consegna."

e l'assistente prepara la **scheda di produzione** già compilata:
ricetta riconosciuta, lotti abbinati, quantità scalate dalle dosi, lotto
del prodotto finito ed etichetta. L'operatore conferma con un tocco.

> **Architettura decisa** (27/11/2026): il bot è un servizio a sé stante e
> ogni app espone le proprie funzioni rispettando un'interfaccia comune
> (MCP, nomi, bozza → conferma, risposta ed errori comuni, test di
> contratto): [Automation-BOT/contract](https://github.com/Octavian-Alexandru-Dev/Automation-BOT/blob/main/contract/README.md); il bot è nella repo [Automation-BOT](https://github.com/Octavian-Alexandru-Dev/Automation-BOT) (gratuito: Cloudflare Workers + Gemini).

### 4.2 Come funziona

1. **Input**: testo, oppure voce (dettatura del sistema o trascrizione:
   in cucina si hanno le mani occupate).
2. **Modello linguistico con strumenti** (tool use), eseguito su un
   backend (Cloud Function) che custodisce la chiave API, mai nel
   browser. Strumenti che l'assistente può chiamare:
   - `cerca_ricetta(nome)`: trova "cacio e pepe" tra le ricette;
   - `cerca_lotti(articolo)`: lotti disponibili, in ordine FEFO;
   - `prepara_produzione(ricetta, porzioni, lotti)`: crea una **bozza**,
     senza scrivere nulla;
   - `giacenza(articolo)`, `scadenze(giorni)`, `registra_controllo(…)`,
     per frasi come "frigo carni 3 gradi" o "cosa scade domani?".
3. **Conferma obbligatoria**: l'assistente non scrive mai da solo. Mostra
   la scheda pronta ("4 porzioni · Pecorino PR-1124 (180 g) · Tonnarelli
   TN-0091 (400 g) · Pepe PP-0007 (8 g) → Confermi?") e la produzione si
   registra solo dopo il tocco, con la nota "compilata con l'assistente".
4. **Ambiguità**: se mancano dati, chiede invece di indovinare: "Di
   pecorino ci sono due lotti, PR-1124 (scade venerdì) e PR-1130: uso il
   primo?". Se non trova la ricetta: "Vuoi crearla con questi
   ingredienti?".

### 4.3 Dove compare

- In **HACCP Control**: un pulsante microfono / chat fisso nella
  dashboard e nelle Produzioni.
- Nell'**app staff del menù** (telefono dei cuochi e dei camerieri):
  stesso assistente, stesse funzioni, così il personale non cambia app.
- In seguito anche per i controlli ("ho controllato le celle, tutte a
  posto, la 2 era a 5 gradi" → bozze di 4 letture, una fuori range con la
  richiesta dell'azione correttiva).

### 4.4 Perché è un differenziatore

I software HACCP che abbiamo guardato (ad esempio myhaccppro.it) offrono
produzioni da ricetta con lotti, e alcuni la lettura delle fatture con
l'AI e un assistente che risponde a domande sulla normativa. L'insieme
**produzione dettata a voce + tracciabilità automatica + scarico di
magazzino + food cost + collegamento con menù e cassa** in un unico gesto
non risulta tra le funzioni dichiarate di quelli visti. Prima di usarlo
come argomento commerciale va però verificato con un'analisi di mercato
più ampia.

## 5. Food cost automatico

### 5.1 Come si calcola

Per farlo servono le **dosi** nelle ricette, cioè una distinta base:

```
Cacio e pepe (1 porzione)
  Tonnarelli        100 g   × 4,20 €/kg  (prezzo del lotto TN-0091) = 0,42 €
  Pecorino romano    45 g   × 18,50 €/kg (lotto PR-1124)            = 0,83 €
  Pepe nero           2 g   × 32,00 €/kg                            = 0,06 €
                                                     food cost porzione = 1,31 €
  Prezzo in menù 12,00 € → food cost 10,9 % · margine lordo 10,69 €
```

- **Costo standard**: dosi della ricetta × ultimo prezzo d'acquisto
  dell'articolo. Serve per il menù e per i prezzi.
- **Costo effettivo**: dosi dichiarate in produzione × prezzo dei lotti
  realmente usati. Serve per il controllo di gestione: lo stesso piatto
  costa di più se il pecorino è aumentato.
- **Rese e cali** per articolo (es. carne: −25% in cottura, pulizia del
  pesce), così il costo è per grammo servito e non per grammo comprato.

### 5.2 Cosa ci si fa

- Il **costo interno** del piatto nel menù si aggiorna da solo, invece di
  inserirlo a mano come oggi.
- **Food cost %** per piatto e per categoria, con una soglia (es. 30%)
  oltre la quale il piatto viene segnalato.
- **Avviso aumento prezzi**: "il fornitore X ha aumentato il pecorino del
  12%: 6 piatti superano la soglia".
- **Consumo teorico e consumo reale**: vendite della cassa × dosi
  confrontate con l'inventario. La differenza è lo spreco (o un errore
  di dosi) e diventa visibile.
- Nelle **statistiche** del menù: margine per piatto, cameriere e fascia
  oraria, oltre al fatturato.

## 6. Altre idee collegate

- **Lettura di DDT e fatture** (foto → OCR + modello linguistico): righe,
  lotti, scadenze e prezzi diventano una bozza di carico da confermare.
- **QR sull'etichetta di produzione**: scansionandolo si apre il lotto con
  la sua tracciabilità e si può scaricarlo ("usato tutto", "buttato").
- **Allergeni propagati**: dagli articoli alle ricette ai piatti del
  menù, in automatico. Se cambia il fornitore di un ingrediente, si
  aggiorna anche l'informativa allergeni del menù pubblico.
- **Suggerimenti anti-spreco**: "3 lotti scadono entro domani: piatto del
  giorno?", con le ricette che li usano.
- **Scarico automatico dalla cassa**: ogni piatto venduto scarica dal
  magazzino le dosi della ricetta (scarico teorico), così la giacenza
  resta aggiornata senza inserimenti.
- **Ordini ai fornitori** generati dal sotto scorta, inviati per email o
  WhatsApp.
- **Sonde di temperatura** (già in roadmap HACCP, Fase 2) collegate al
  magazzino: una cella fuori range segnala quali lotti contiene.

## 7. Fasi proposte

| Fase | Contenuto | Dipende da |
|---|---|---|
| **M1** | Articoli con unità; consegne multi-riga = accettazione HACCP; lotti con quantità numerica e prezzo; movimenti; giacenze; inventario | — |
| **M2** | Dosi nelle ricette; produzioni che scaricano le quantità; food cost standard ed effettivo; costo interno sincronizzato col menù | M1 + API tra i progetti |
| **M3** | Assistente (testo, poi voce) con strumenti e conferma, in HACCP e nell'app staff del menù | backend Cloud Functions + chiave API |
| **M4** | Scarico dalla cassa, consumo teorico e reale, avvisi prezzi, ordini suggeriti, lettura DDT/fatture | M2, M3 |

## 8. Domande aperte

1. Opzione **A, B o C** per collocare il magazzino (§ 3.3)?
2. Le dosi delle ricette le inserisce lo chef una volta, oppure le
   ricaviamo con l'assistente dalle produzioni dettate?
3. Unità e confezioni: quante varianti per articolo servono davvero
   (sfuso, cartone, pezzo)?
4. Lo scarico dalla cassa deve essere automatico da subito o prima va
   validato con l'inventario per qualche settimana?
5. L'assistente deve capire anche il dialetto e i nomi "di casa" dei
   piatti? Serve un glossario per locale.
6. Per i costi: IVA esclusa, e trasporto ripartito sulle righe della
   consegna?
7. Accesso unico (stesso login) tra le app: diventa necessario con
   l'assistente in entrambe?

## 9. Collegamento con il menù: allergeni e food cost dei piatti

**Domanda**: elencare nel menù i piatti dichiarati in HACCP, per avere food
cost e allergeni rigorosi, oppure inserirli a mano?

**Situazione oggi nel menù**: nessun allergene strutturato per piatto (ci
sono solo le note libere sulla comanda, "Note (allergie, richieste…)") e
un "costo interno" per piatto inserito a mano (`menuCosts`), usato solo per
i margini nelle statistiche.

**Proposta: collegare, non ricopiare.** A mano si finisce con due verità
che divergono (si cambia il fornitore del pecorino, l'allergene cambia in
HACCP ma non nel menù), e sugli allergeni l'errore ha conseguenze sanitarie
e legali (Reg. UE 1169/2011). Il collegamento invece:

1. ogni piatto del menù può essere **collegato a una ricetta HACCP**
   ("scheda piatto"); il collegamento si fa una volta;
2. per un piatto collegato **allergeni e costo interno arrivano da HACCP**
   e nel menù sono in sola lettura; un piatto non collegato resta gestito a
   mano, come oggi (periodo transitorio, stesso principio degli
   ingredienti);
3. il menù pubblico mostra gli allergeni per piatto (oggi assenti), e le
   statistiche calcolano i margini con il food cost reale.

**Come, tecnicamente** (i due progetti Firebase sono separati):

| Passo | Cosa | Infrastruttura |
|---|---|---|
| 1 | HACCP esporta il "catalogo schede piatto" (id ricetta, nome, allergeni, food cost per porzione, data di aggiornamento) in JSON; il menù lo importa e permette di collegare ogni piatto a una scheda | nessuna: funziona subito |
| 2 | Sincronizzazione automatica: una Cloud Function di HACCP, a ogni modifica di ricetta/articolo, aggiorna il catalogo nel progetto del menù | Cloud Functions (piano Blaze) + service account tra i progetti |
| 3 | (con il magazzino) i piatti venduti in cassa scaricano le dosi dal magazzino | come sopra |

**Contratto dati proposto** (catalogo schede piatto):

```json
{
  "exportedAt": "2026-11-27T10:00:00Z",
  "recipes": [
    { "id": "rec-ragu", "name": "Ragù di carne", "allergens": ["sedano"],
      "costPerPortion": 1.28, "costComplete": true, "updatedAt": "2026-11-27T09:58:00Z" }
  ]
}
```

Nel menù, sul piatto: `haccpRecipeId` (collegamento). Allergeni e costo
non si salvano sul piatto: si leggono dal catalogo, così non possono
divergere.

**Valutazione**: non è troppo complicato. Il passo 1 è poco lavoro e dà
subito il valore (allergeni corretti nel menù pubblico, food cost vero
nelle statistiche); il passo 2 toglie l'ultimo gesto manuale.
