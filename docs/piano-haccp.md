# Piano HACCP: dal manuale PDF all'app

Ogni attività alimentare ha un **manuale di autocontrollo HACCP**, che
descrive punti critici, limiti, controlli, frequenze, pulizie e fornitori.
HACCP Control non chiede di ricopiarlo a mano: un agente (un modello
linguistico con il PDF allegato) lo traduce in un file **JSON** con uno
schema fisso, e l'app lo importa.

```
manuale.pdf ──► agente + prompt qui sotto ──► piano.json ──► App: Anagrafica → Piano HACCP → Importa
```

- Schema formale (JSON Schema 2020-12): [`piano-haccp.schema.json`](./piano-haccp.schema.json)
- Esempio completo: [`esempio-piano-haccp.json`](./esempio-piano-haccp.json)
  (riferimento per l'agente; l'app importa solo il piano vero del locale)

## Se hai il manuale in Markdown o in PDF

Non serve conoscere lo schema: dai il manuale (PDF o testo) all'agente con
il prompt qui sotto, oppure chiedilo a Claude Code in questo repo. Prima di
importarlo puoi verificarlo direttamente nell'app: l'anteprima elenca gli
errori e non salva niente finché il file non è valido.

## Cosa fa l'app con il piano

| Sezione del JSON | Effetto nell'app |
|---|---|
| `establishment` | intestazione della dashboard e del Piano HACCP |
| `zones`, `equipment`, `cleaningTasks`, `suppliers` | create o aggiornate in Anagrafica, abbinate a quelle esistenti per `id` del piano o per nome, quindi niente doppioni |
| `limits` | sostituiscono i limiti predefiniti nelle regole di conformità (cottura, abbattimento, olio, …) |
| `ccp` | tabella CCP nel Piano HACCP; il limite e l'azione correttiva compaiono sopra il modulo quando si apre un controllo collegato |
| `customRegisters` | registri nuovi con i loro campi e regole di non conformità, compresi nei report PDF |
| `controls` | il calendario della dashboard "Oggi": cosa fare, quando, dove registrarlo |
| `documents` | scadenze in dashboard (attestati, contratti, analisi…) |
| registri usati dai `controls` | attivati; gli altri vengono nascosti (riattivabili in Moduli attivi) |

Reimportare una revisione aggiornata del manuale aggiorna gli elementi
con lo stesso `id`. Le registrazioni già fatte non vengono mai toccate.
"Rimuovi piano" fa tornare la dashboard ai controlli di base, senza
cancellare anagrafiche né registrazioni.

## Quando cambiano apparecchi, zone o pulizie

Il piano si può anche **esportare dall'app**: si aggiorna l'Anagrafica
(apparecchi nuovi o dismessi, limiti di temperatura, pulizie, fornitori),
poi *Impostazioni → Piano HACCP → Esporta piano aggiornato*:

- **Scarica il piano (JSON)**: stesso formato di questo documento, con gli
  `id` del piano importato conservati (quelli nuovi ricavati dal nome) e
  l'elenco delle modifiche in `notes`. Si può reimportare, o dare
  all'agente / al consulente insieme al manuale per la revisione.
- **Stampa l'allegato**: zone, apparecchi con i limiti, piano di pulizia,
  fornitori, controlli e modifiche, con lo spazio per la firma del
  responsabile HACCP.

Limiti, CCP, registri del manuale e documenti restano quelli del piano
importato; i controlli che puntavano a un apparecchio o a una pulizia
tolti perdono quel riferimento (o spariscono) e sono elencati tra le
modifiche da rivedere.

## Prompt per l'agente

Allega il PDF del manuale e il file `piano-haccp.schema.json`, poi incolla:

````text
Sei un tecnologo alimentare esperto di HACCP. Ti allego il manuale di
autocontrollo HACCP di un'attività alimentare (PDF) e uno JSON Schema
(piano-haccp.schema.json).

Compito: produci UN SOLO file JSON, valido rispetto allo schema, che
traduca il manuale in un piano operativo per l'app HACCP Control.

Regole:
1. Rispondi solo con il JSON, senza testo prima o dopo e senza commenti.
   "schemaVersion": "1.0".
2. Usa SOLO informazioni presenti nel manuale. Se un dato non c'è, ometti
   il campo facoltativo. Non inventare temperature, frequenze o nomi.
   Annota dubbi e ambiguità in "notes".
3. id: slug minuscoli con trattini (es. "cella-latticini"), stabili e
   leggibili, unici nella propria sezione. Ogni riferimento (zoneId,
   equipmentIds, cleaningTaskId, ccpId, register) deve puntare a un id
   esistente nel file.
4. zones: tutte le aree citate. equipment: ogni apparecchio con controllo
   temperatura, con tMin/tMax del manuale.
5. cleaningTasks: il piano di pulizia, con frequenza, prodotto, tempo di
   posa e DPI quando indicati.
6. limits: solo i limiti critici numerici che il manuale fissa
   esplicitamente (cottura al cuore, abbattimento, decongelamento, olio,
   preavviso scadenze).
7. ccp: ogni CCP dell'analisi dei pericoli, con fase, pericolo, limite
   critico, monitoraggio, azione correttiva e verifica.
8. controls: ogni controllo che il personale deve eseguire e registrare.
   - register: usa un registro dell'app quando corrisponde
     (temperature, pulizie, inizio-lavoro, cotture, abbattimento,
     decongelamento, olio, accettazione, manutenzione, infestanti, nonconformita, formazione,
     rifiuti, produzione). Solo se nessuno corrisponde, crea un
     customRegister e usa il suo id.
   - inizio-lavoro: la check-list d'inizio lavoro (locali, utensili,
     celle, igiene personale, temperature 0/+4 °C), di solito giornaliera
     in apertura.
   - temperature: elenca gli apparecchi in equipmentIds (vuoto = tutti).
   - pulizie: un controllo per mansione con cleaningTaskId.
   - frequency: giornaliera (con moments apertura/servizio/pomeriggio/
     chiusura, cioè le letture delle ore 10/13/18/21, e,
     se il locale non apre tutti i giorni, weekdays), settimanale,
     mensile (dayOfMonth), annuale (month), oppure "al-bisogno" per i
     controlli legati a un evento (ogni consegna, ogni cottura, ogni
     ciclo di abbattimento).
   - instructions: come si esegue, in una o due frasi operative.
     manualRef: paragrafo/pagina del manuale.
   - responsible "admin" solo per ciò che il manuale assegna al
     responsabile (es. verifiche mensili, pest control).
9. customRegisters: campi minimi e chiari. Rendi esplicita la non
   conformità con min/max (number), mustBe (checkbox) o
   options[].nonConforming (select).
10. documents: adempimenti con scadenza citati nel manuale (attestati,
    contratti, analisi, manutenzioni periodiche), con expiry AAAA-MM-GG
    se la data è indicata.

Prima di rispondere, verifica che tutti i riferimenti tra id siano
coerenti e che ogni campo obbligatorio dello schema sia presente.
````

## Se l'importazione segnala errori

L'app non importa nulla finché il file non è valido, ed elenca ogni
problema con il percorso del campo, ad esempio:

```
controls[3].cleaningTaskId: mansione "pavimenti" inesistente
equipment[1]: tMin maggiore di tMax
customRegisters[0].id: "olio" è già un registro dell'app: usalo nei controlli senza ridefinirlo
```

Si possono ripassare all'agente così come sono ("correggi questi errori e
restituisci di nuovo il JSON completo").

## Controlli senza piano

Senza un piano importato, la dashboard usa i **controlli di base**:
temperature di tutti gli apparecchi in apertura e chiusura, il piano di
pulizia con le sue frequenze e, come azioni "quando serve", cotture,
abbattimento e accettazione merce.
