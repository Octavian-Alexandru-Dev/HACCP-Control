# Interfaccia comune del bot (v1.0)

> Contratto che **ogni applicazione dell'ecosistema** (HACCP Control, menù e
> cassa, futuro magazzino…) rispetta per esporre le proprie funzioni
> all'assistente. Il bot è un servizio a sé stante: non conosce i database
> né la logica delle app, usa solo ciò che ciascuna dichiara qui.
>
> Stato: **bozza approvata nei principi**, non ancora implementata.
> Schema verificabile: [`tool-manifest.schema.json`](./tool-manifest.schema.json).
> Primo manifest: [`../../bot/haccp.manifest.json`](../../bot/haccp.manifest.json),
> controllato da `tests/bot-contract.spec.js`.

## 1. Architettura

```
            ┌──────────────── Bot (deploy separato) ────────────────┐
 utente ──► │ chat / voce · modello linguistico · orchestrazione    │
            └───────┬──────────────────┬──────────────────┬─────────┘
                    │ MCP              │ MCP              │ MCP
             ┌──────▼──────┐    ┌──────▼──────┐    ┌──────▼──────┐
             │ HACCP /mcp  │    │ Menù /mcp   │    │ Magazzino…  │
             │ bot/ + test │    │ bot/ + test │    │ bot/ + test │
             └─────────────┘    └─────────────┘    └─────────────┘
```

- **Protocollo**: [Model Context Protocol](https://modelcontextprotocol.io)
  (MCP), trasporto HTTP. Ogni app espone **un** endpoint `/mcp`, per
  esempio una Cloud Function nel suo progetto Firebase. Il bot ne è il
  client. Si usa uno standard esistente invece di un formato nostro.
- **Ogni app possiede i suoi strumenti**: dichiarazione (manifest),
  esecuzione e test stanno nella cartella `bot/` della repo dell'app.
  Chi modifica l'app aggiorna lì anche gli strumenti, nello stesso commit.
- **Il bot non ha logica di dominio**: sceglie e concatena gli strumenti,
  gestisce la conversazione e mostra bozze e conferme. Non scrive mai in un
  database.

## 2. Regole obbligatorie per ogni app

### 2.1 Nomi

`<app>_<area>_<azione>`, in minuscolo, con trattini bassi, al massimo 64
caratteri (vincolo dei client MCP). Esempi: `haccp_lotti_cerca`,
`haccp_produzione_prepara`, `menu_piatti_cerca`.

- `<app>` è il prefisso dichiarato nel manifest (`haccp`, `menu`,
  `magazzino`…): due app non possono condividerlo.
- Le azioni usano verbi fissi: `cerca`, `leggi`, `prepara` (bozza),
  `conferma`, `annulla`, `riepilogo`.

### 2.2 Strumenti obbligatori

Ogni app espone sempre questi tre, con questi nomi e queste forme:

| Strumento | Cosa fa |
|---|---|
| `<app>_info` | Nome, versione dell'interfaccia, versione dell'app, descrizione e **istruzioni di dominio** per il modello (es. "non inventare mai una temperatura") |
| `<app>_bozza_conferma` | `{ draftId }` → esegue la scrittura preparata da uno strumento `prepara` |
| `<app>_bozza_annulla` | `{ draftId }` → scarta la bozza |

### 2.3 Tipo di ogni strumento

Ogni strumento dichiara `kind`:

| `kind` | Effetto | Annotazioni MCP |
|---|---|---|
| `read` | sola lettura | `readOnlyHint: true` |
| `draft` | prepara una bozza, **non scrive nulla** | `readOnlyHint: true` |
| `commit` | scrive: solo `<app>_bozza_conferma` | `readOnlyHint: false` |

**Regola d'oro**: nessuno strumento scrive direttamente. Ogni scrittura
passa da **bozza → conferma esplicita della persona** (un tocco su
"Conferma" nell'interfaccia del bot). Una voce scritta così porta sempre
`via: "assistente"` e l'id della conversazione.

### 2.4 Risposta comune

Ogni strumento risponde con lo stesso involucro (`structuredContent` MCP):

```json
{
  "ok": true,
  "data": { },
  "draft": {
    "draftId": "d_7f3a…",
    "summary": "Produzione: 4 porzioni di Cacio e pepe · Pecorino PR-1124 (180 g) · Tonnarelli TN-0091 (400 g)",
    "preview": { },
    "warnings": ["Il lotto PR-1124 scade venerdì"],
    "expiresAt": "2026-11-27T12:30:00Z"
  },
  "warnings": [],
  "error": null
}
```

- `draft` è presente solo per gli strumenti `draft`. `summary` è il testo
  che la persona legge prima di confermare: completo, in italiano, senza
  sigle interne.
- Gli errori hanno `ok: false` e `error: { code, message }`, con `code`
  scelto solo tra quelli comuni:

| `code` | Quando |
|---|---|
| `INVALID_INPUT` | parametri mancanti o non validi |
| `NOT_FOUND` | ricetta, lotto, piatto… inesistente |
| `AMBIGUOUS` | più corrispondenze: `data.candidates` le elenca, il bot chiede alla persona |
| `FORBIDDEN` | il ruolo dell'utente non lo permette |
| `NEEDS_ACTION` | serve un'informazione obbligatoria per la regola di dominio (es. azione correttiva per un fuori range) |
| `DRAFT_EXPIRED` | bozza scaduta o già usata |
| `CONFLICT` | i dati sono cambiati nel frattempo (es. lotto esaurito) |
| `UNAVAILABLE` | servizio non raggiungibile, riprovare |

### 2.5 Formati

- Testi e descrizioni **in italiano**, scritti per il modello e per chi
  legge: cosa fa lo strumento, quando usarlo, cosa non fa.
- Date e ore ISO 8601 (`2026-11-27T10:00:00Z`; solo data `2026-11-27`).
- Quantità con unità esplicita (`{ "qty": 0.18, "unit": "kg" }`, unità
  `kg g l ml pz`); temperature in °C; importi in euro come numero con due
  decimali.
- Identificativi sempre stringhe opache, mai nomi.

### 2.6 Identità e permessi

- Il bot agisce **sempre come la persona che parla**, mai con poteri
  propri. Ogni chiamata porta l'identità dell'utente (token) e l'app
  applica i suoi ruoli e le sue regole, come nell'interfaccia normale.
- Ogni strumento dichiara `roles` (es. `["operatore", "admin"]`).
- Decisione aperta: con progetti Firebase separati il token di un'app non
  vale nell'altra. Servono un login per app oppure un'identità comune
  (progetto di autenticazione condiviso). Vedi § 5.

### 2.7 Versioni

- `interfaceVersion` (questa specifica, oggi `1.0`) e `appVersion` sono
  dichiarate in `<app>_info`; il bot rifiuta un'app con versione
  d'interfaccia incompatibile (major diversa).
- Cambiare parametri o significato di uno strumento è una modifica
  incompatibile: nuovo nome (`…_v2`) oppure aumento di major, mai un
  cambio silenzioso.

### 2.8 Test di contratto obbligatori

Per ogni app, nella sua suite:

1. il manifest rispetta lo schema e le regole di questo documento
   (nomi, prefisso, strumenti obbligatori, `kind` coerente);
2. per ogni strumento: input valido → risposta nell'involucro comune;
   input non valido → `INVALID_INPUT`; ruolo insufficiente → `FORBIDDEN`;
3. per ogni `draft`: la bozza **non scrive nulla**; `bozza_conferma`
   scrive esattamente l'anteprima; una seconda conferma → `DRAFT_EXPIRED`;
4. le regole di dominio valgono anche passando dal bot (es. fuori range
   senza azione correttiva → `NEEDS_ACTION`).

## 3. Cosa resta al bot

- Raccogliere i manifest delle app registrate (`<app>_info` + elenco
  strumenti) e passare al modello istruzioni e strumenti.
- Pianificare le catene tra app ("ho preparato…" → HACCP; in futuro →
  menù, magazzino).
- Mostrare ogni bozza con il suo `summary` e i pulsanti **Conferma /
  Annulla**; non confermare mai al posto della persona.
- Gestire voce, cronologia, errori comuni (§ 2.4) e "chiedi invece di
  indovinare" su `AMBIGUOUS` e `NEEDS_ACTION`.
- Una raccolta di conversazioni campione (valutazioni) per verificare che
  scelga gli strumenti giusti.

## 4. Esempio: "Ho preparato 4 porzioni di cacio e pepe"

```
bot → haccp_ricette_cerca { "testo": "cacio e pepe" }
    ← ok, data.ricette = [{ id: "rec-cacio", nome: "Cacio e pepe", porzioni: 4 }]
bot → haccp_produzione_prepara { "ricettaId": "rec-cacio", "porzioni": 4 }
    ← ok, draft { draftId, summary: "4 porzioni · Pecorino PR-1124 (180 g) …", warnings: [...] }
bot mostra summary + [Conferma] [Annulla]
persona tocca Conferma
bot → haccp_bozza_conferma { "draftId": "…" }
    ← ok, data { lotto: "P-20261127-K3QZ", etichetta: true }
```

Se la ricetta è ambigua: `AMBIGUOUS` con i candidati, e il bot chiede quale
delle due. Se un ingrediente non ha lotti: la bozza lo segnala in
`warnings` e il bot lo dice prima della conferma.

## 5. Decisioni aperte

1. **Identità comune** tra le app (§ 2.6): login per app o progetto di
   autenticazione condiviso?
2. **Dove vive questo contratto**: oggi qui, in HACCP Control. Quando
   esistono due implementazioni conviene spostarlo in un pacchetto
   condiviso (schema + validatore + aiuti per i test), usato da tutte le
   repo.
3. **Modello e costi**: quale modello, limiti di spesa, cosa inviare
   (minimo indispensabile, niente dati personali dei clienti).
