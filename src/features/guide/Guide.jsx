// Guida HACCP: risposte rapide alle domande più frequenti in cucina e
// durante un controllo (temperature, tempi, allergeni, documenti).
// Contenuto statico e consultabile anche offline, con ricerca istantanea:
// niente chiamate a servizi esterni né dati del locale inviati fuori.
// È un promemoria operativo, non sostituisce il manuale di autocontrollo
// del locale né il parere del consulente.
//
// Un assistente conversazionale basato su un modello linguistico è in
// roadmap (ROADMAP.md, Fase 3): richiede un backend che custodisca la
// chiave API, che oggi questo progetto (solo client + Firestore) non ha.
import React, { useState, useMemo } from "react";
import { Search, BookOpen } from "lucide-react";
import { TopBar, TextInput, EmptyState, Chip, ChipRow, TYPE, SPACE } from "../../ui/shared";
import { normalize } from "../traceability/lots";
import { ALLERGENS } from "../catalog/recipes";

export const GUIDE = [
  { topic: "Temperature", q: "A che temperatura vanno tenuti i frigoriferi?", a: "Prodotti freschi deperibili 0/+4 °C; carni fresche 0/+3 °C; prodotti della pesca freschi 0/+2 °C (sotto ghiaccio fondente); latticini freschi 0/+4 °C. Il range esatto di ogni apparecchio si imposta in Anagrafica." },
  { topic: "Temperature", q: "E i congelatori?", a: "Prodotti congelati e surgelati a -18 °C o meno. Gelati -15/-18 °C in vetrina, -18 °C in conservazione." },
  { topic: "Temperature", q: "Quanto deve raggiungere una cottura?", a: "Almeno 75 °C al cuore del prodotto (70 °C per almeno 2 minuti è l'equivalente più citato). Misura con sonda pulita e disinfettata, al centro del pezzo più spesso." },
  { topic: "Temperature", q: "Mantenimento a caldo?", a: "Cibi pronti da servire caldi: almeno +60/65 °C fino al servizio." },
  { topic: "Abbattimento", q: "Quali sono i tempi dell'abbattimento?", a: "Positivo: da +70 °C a +3 °C al cuore entro 90 minuti. Negativo: da +70 °C a -18 °C al cuore entro 240 minuti. Registra temperatura iniziale, finale e durata nel registro Abbattimento." },
  { topic: "Abbattimento", q: "Il pesce crudo va abbattuto?", a: "Sì: il pesce da consumare crudo o poco cotto va sottoposto a bonifica per l'anisakis (es. -20 °C per almeno 24 ore, o -35 °C per almeno 15 ore), salvo fornitura già trattata e documentata." },
  { topic: "Decongelamento", q: "Come si decongela correttamente?", a: "In frigorifero a 0/+4 °C, oppure sotto acqua corrente fredda in confezione chiusa, al microonde se si cuoce subito, o con cottura diretta. Mai a temperatura ambiente. Un prodotto decongelato non si ricongela." },
  { topic: "Olio", q: "Quando va cambiato l'olio di frittura?", a: "Quando i composti polari totali superano il 25% (misurati con il tester), o se l'olio scurisce, fuma o fa schiuma. Registra controlli e sostituzioni nel registro Olio di frittura; l'olio esausto va smaltito con ditta autorizzata (registro Rifiuti)." },
  { topic: "Merci", q: "Cosa controllo quando arriva la merce?", a: "Temperatura di trasporto, integrità dell'imballo, etichetta (denominazione, lotto, scadenza, allergeni), scadenza residua sufficiente, aspetto del prodotto. Se qualcosa non va: respingi o accetta con riserva e annota il motivo." },
  { topic: "Merci", q: "FIFO o FEFO?", a: "FEFO (first expired, first out): si usa prima ciò che scade prima. Le Produzioni propongono già il lotto in magazzino più vicino alla scadenza." },
  { topic: "Tracciabilità", q: "Cosa serve in caso di richiamo di un prodotto?", a: "Sapere da chi è arrivato il lotto e dove è stato usato. Cerca il lotto in Lotti e tracciabilità: il dettaglio mostra fornitore, data di arrivo e tutte le produzioni che lo hanno usato (Reg. CE 178/2002, art. 18)." },
  { topic: "Etichette", q: "Cosa scrivo sull'etichetta di una preparazione?", a: "Nome del prodotto, lotto, data di produzione, data entro cui consumarlo, modalità di conservazione e allergeni evidenziati. L'etichetta generata dalle Produzioni contiene già tutti questi dati." },
  { topic: "Allergeni", q: "Quali sono gli allergeni da dichiarare?", a: `I 14 dell'Allegato II del Reg. UE 1169/2011: ${ALLERGENS.map((a) => a.label).join(", ")}. Vanno indicati per ogni piatto (anche a voce, se c'è un registro/documento consultabile dal cliente).` },
  { topic: "Pulizie", q: "Pulizia e sanificazione sono la stessa cosa?", a: "No: prima si pulisce (rimozione dello sporco con detergente), poi si sanifica (disinfettante, rispettando il tempo di posa indicato in scheda), poi si risciacqua se previsto. Prodotto, tempo di posa e DPI di ogni mansione sono nel Piano di pulizia." },
  { topic: "Infestanti", q: "Ogni quanto si controllano le trappole?", a: "Con la frequenza prevista dal piano di pest control (di solito mensile dalla ditta, più controlli visivi interni). Qualunque traccia va registrata e segnalata subito alla ditta." },
  { topic: "Personale", q: "La formazione HACCP scade?", a: "Sì: l'attestato per alimentaristi va aggiornato periodicamente secondo la normativa regionale (in molte regioni ogni 2-5 anni). Registra corsi e scadenze nel registro Formazione." },
  { topic: "Controlli", q: "Cosa chiede di solito un ispettore (ASL/NAS)?", a: "Manuale di autocontrollo, registri compilati (temperature, pulizie, accettazione, non conformità), attestati di formazione, piano infestanti, tracciabilità dei lotti, elenco allergeni. Da Esporta report generi il PDF di tutti i registri per qualsiasi periodo." },
  { topic: "Non conformità", q: "Cosa faccio se un valore è fuori limite?", a: "Non nasconderlo: registra il valore reale, descrivi l'azione correttiva (es. prodotto spostato, ricotto o eliminato, tecnico chiamato) e, se il problema è strutturale, apri una Non conformità e chiudila quando è risolto." },
];

const TOPICS = ["Tutti", ...Array.from(new Set(GUIDE.map((g) => g.topic)))];

export default function Guide({ onBack }) {
  const [q, setQ] = useState("");
  const [topic, setTopic] = useState("Tutti");

  const results = useMemo(() => {
    const needle = normalize(q);
    return GUIDE.filter((g) => (topic === "Tutti" || g.topic === topic) && (!needle || normalize(`${g.q} ${g.a} ${g.topic}`).includes(needle)));
  }, [q, topic]);

  return (
    <div className="hc-root">
      <TopBar title="Guida HACCP" onBack={onBack} />
      <div style={{ maxWidth: 760, margin: "0 auto", padding: SPACE.lg }}>
        <div style={{ position: "relative", marginBottom: SPACE.md }}>
          <Search size={16} style={{ position: "absolute", left: 12, top: 14, color: "var(--ink-soft)" }} />
          <TextInput aria-label="Cerca nella guida" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Es. abbattimento, olio, allergeni" style={{ paddingLeft: 36 }} />
        </div>
        <ChipRow>
          {TOPICS.map((t) => <Chip key={t} selected={topic === t} onClick={() => setTopic(t)}>{t}</Chip>)}
        </ChipRow>
        {results.length === 0 ? (
          <EmptyState icon={BookOpen} title="Nessuna risposta trovata" message="Prova con un'altra parola." />
        ) : results.map((g) => (
          <details key={g.q} className="hc-card" style={{ padding: SPACE.md, marginBottom: SPACE.sm }} open={!!q}>
            <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: TYPE.body, minHeight: 32, display: "flex", alignItems: "center" }}>{g.q}</summary>
            <div style={{ fontSize: TYPE.body, lineHeight: 1.55, marginTop: SPACE.sm, color: "var(--ink)" }}>{g.a}</div>
          </details>
        ))}
        <div style={{ fontSize: TYPE.tiny, color: "var(--ink-soft)", marginTop: SPACE.lg, lineHeight: 1.5 }}>
          Promemoria operativo basato sulle buone prassi di settore: il riferimento resta il manuale di autocontrollo del locale.
        </div>
      </div>
    </div>
  );
}
