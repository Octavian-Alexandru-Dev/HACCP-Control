// Valori plausibili per le voci demo dei registri a modulo (check-list,
// cotture, abbattimento, olio…, e i registri del manuale importato).
// Logica pura, senza Firebase: la usano demoData.js (scrittura) e i test.
//
// Ogni voce passa dalla stessa regola di conformità dell'app
// (`register.check`): una voce "regolare" lo è davvero secondo i limiti
// del piano in uso, e una non conforme ha i suoi motivi e un'azione
// correttiva, come se l'avesse scritta il personale.
import { CHECKLIST_INIZIO_LAVORO } from "../../core/checklists.js";

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const round1 = (n) => Math.round(n * 10) / 10;
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const fmt = (n) => String(n).replace(".", ",");
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Registri che il generatore sa riempire. Restano fuori quelli che nella
// realtà nascono da un evento con conseguenze (l'accettazione crea lotti,
// le produzioni consumano ingredienti) o che non hanno senso inventati
// (non conformità, formazione): si registrano a mano anche nella demo.
export const DEMO_BUILTIN_REGISTERS = ["inizio-lavoro", "cotture", "abbattimento", "decongelamento", "olio", "infestanti", "manutenzione", "rifiuti"];
export const DEMO_EXCLUDED_REGISTERS = ["accettazione", "produzione", "nonconformita", "formazione"];

// Ritmo predefinito, se il piano non ha un controllo per quel registro.
// perDay: [minimo, massimo] voci al giorno; perWeek / perMonth: voci per
// settimana / mese.
const DEFAULT_RATES = {
  "inizio-lavoro": { perDay: [1, 1] },
  cotture: { perDay: [1, 3] },
  abbattimento: { perDay: [0, 2] },
  decongelamento: { perDay: [0, 1] },
  olio: { perDay: [1, 1] },
  infestanti: { perWeek: 1 },
  manutenzione: { perMonth: 1 },
  rifiuti: { perWeek: 1 },
};

// Ritmo di un registro: dal calendario del piano se c'è un controllo che
// lo usa (giornaliero con i suoi momenti, settimanale, mensile; "al
// bisogno" = qualche volta al giorno), altrimenti quello predefinito.
export function demoRate(registerId, planControls = []) {
  const control = planControls.find((c) => c.register === registerId && c.frequency?.type !== "annuale");
  if (control) {
    const f = control.frequency;
    if (f.type === "giornaliera") {
      const n = Math.max(1, f.moments?.length || 1);
      return { perDay: [n, n], weekdays: f.weekdays || null };
    }
    if (f.type === "settimanale") return { perWeek: 1 };
    if (f.type === "mensile") return { perMonth: 1 };
    return DEFAULT_RATES[registerId] || { perDay: [0, 2] };
  }
  return DEFAULT_RATES[registerId] || { perDay: [0, 1] };
}

const DISHES = ["Arrosto di maiale", "Pollo al forno", "Lasagne", "Polpette al sugo", "Parmigiana di melanzane", "Salsiccia alla brace"];
const CHILLED = ["Ragù", "Sugo di pomodoro", "Brodo di carne", "Crema pasticcera", "Lasagne"];
const THAWED = ["Filetti di orata", "Gamberi", "Petto di pollo", "Calamari"];
const BAIT_POINTS = ["Esca 1 · Cucina", "Esca 2 · Magazzino", "Esca 3 · Sala", "Esca 4 · Esterno"];
const MAINTENANCE = ["Pulizia condensatore", "Sostituzione guarnizione porta", "Controllo termostato", "Taratura termometro a sonda"];
const CORRECTIVE = [
  "Ripetuto il controllo dopo l'intervento: valore rientrato.",
  "Prodotto valutato dal responsabile e scartato.",
  "Procedura ripassata con l'operatore.",
  "Intervento correttivo eseguito subito, annotato.",
];

// Valori di un registro del manuale (customRegisters): numeri dentro
// min/max (o fuori, se si chiede una non conformità), caselle come devono
// essere, nelle select un'opzione conforme.
function customValues(register, nonConforming) {
  const values = {};
  const numeric = register.fields.filter((f) => f.type === "number" && (f.min !== undefined || f.max !== undefined));
  const broken = nonConforming && numeric.length ? pick(numeric).key : null;
  for (const f of register.fields) {
    if (f.type === "number") {
      const lo = f.min ?? (f.max !== undefined ? f.max - 10 : 0);
      const hi = f.max ?? lo + 10;
      let v = round1(rand(lo, hi));
      if (f.key === broken) v = f.min !== undefined ? round1(f.min - rand(1, 5)) : round1(f.max + rand(1, 5));
      else if (f.min === undefined && f.max === undefined) v = Number(f.placeholder) || randInt(1, 20);
      values[f.key] = fmt(v);
    } else if (f.type === "checkbox") {
      values[f.key] = typeof f.mustBe === "boolean" ? f.mustBe : true;
    } else if (f.type === "select") {
      const ok = (f.options || []).filter((o) => !o.nonConforming);
      const bad = (f.options || []).filter((o) => o.nonConforming);
      values[f.key] = (nonConforming && !broken && bad.length ? pick(bad) : pick(ok.length ? ok : f.options || [{ id: "" }])).id;
    } else if (f.type === "date") {
      values[f.key] = isoDay(new Date());
    } else {
      values[f.key] = f.placeholder || (f.required ? "Controllo eseguito" : "");
    }
  }
  if (nonConforming && !broken && register.fields.some((f) => f.type === "checkbox" && typeof f.mustBe === "boolean")) {
    const f = pick(register.fields.filter((x) => x.type === "checkbox" && typeof x.mustBe === "boolean"));
    values[f.key] = !f.mustBe;
  }
  return values;
}

// Valori di una voce. `at` serve alle date relative (da consumare entro).
export function demoValues(register, { limits, nonConforming = false, at = new Date(), equipmentNames = [] }) {
  const L = limits;
  switch (register.id) {
    case "inizio-lavoro": {
      const answers = Object.fromEntries(CHECKLIST_INIZIO_LAVORO.questions.map((q) => [q.id, q.ok]));
      if (!nonConforming) return { answers, actions: {}, notes: {} };
      const q = pick(CHECKLIST_INIZIO_LAVORO.questions);
      return { answers: { ...answers, [q.id]: !q.ok }, actions: { [q.id]: [q.actions.length - 1] }, notes: {} };
    }
    case "cotture":
      return {
        product: pick(DISHES), lot: "",
        coreTemp: fmt(nonConforming ? round1(L.cookingCoreMin - rand(2, 8)) : round1(L.cookingCoreMin + rand(2, 15))),
        minutes: fmt(randInt(30, 90)),
      };
    case "abbattimento":
      return {
        product: pick(CHILLED), lot: "", mode: "positivo",
        startTemp: fmt(randInt(65, 85)),
        endTemp: fmt(round1(rand(Math.max(0, L.chillPositiveEndMax - 3), L.chillPositiveEndMax))),
        minutes: fmt(nonConforming ? L.chillPositiveMinutesMax + randInt(10, 40) : randInt(Math.round(L.chillPositiveMinutesMax / 2), L.chillPositiveMinutesMax)),
      };
    case "decongelamento": {
      const useBy = new Date(at);
      useBy.setDate(useBy.getDate() + 1);
      return {
        product: pick(THAWED), lot: "", method: "frigo", useBy: isoDay(useBy),
        temp: fmt(nonConforming ? round1(L.thawFridgeMax + rand(1, 4)) : round1(rand(1, L.thawFridgeMax))),
      };
    }
    case "olio":
      return nonConforming
        // Non conforme per la regola dell'app: oltre il limite e olio non sostituito.
        ? { fryer: "Friggitrice 1", polar: fmt(L.fryingPolarMax + randInt(1, 6)), action: "controllo" }
        : { fryer: "Friggitrice 1", polar: fmt(randInt(6, L.fryingPolarMax - 3)), action: pick(["controllo", "controllo", "filtrazione"]) };
    case "infestanti":
      return { point: pick(BAIT_POINTS), outcome: nonConforming ? "tracce" : "assente", company: "" };
    case "manutenzione":
      return { equipment: pick(equipmentNames.length ? equipmentNames : ["Abbattitore", "Frigo cucina"]), kind: "ordinaria", description: pick(MAINTENANCE), technician: "", nextDue: "" };
    case "rifiuti":
      return { kind: pick(["organico", "imballaggi", "olio"]), quantity: fmt(randInt(5, 30)), company: "Servizio comunale", form: "" };
    default:
      return customValues(register, nonConforming);
  }
}

// Voce completa (valori, motivi, azione correttiva) secondo la regola
// dell'app. Se la regola non trova motivi, la voce è regolare.
export function demoEntry(register, { limits, nonConforming = false, at, equipmentNames }) {
  const values = demoValues(register, { limits, nonConforming, at, equipmentNames });
  const reasons = register.check(values, limits);
  return { values, reasons, correctiveNote: reasons.length ? pick(CORRECTIVE) : "" };
}

// Quante voci per giorno/settimana/mese nel periodo, con le date (ora di
// lavoro tra le 8 e le 22, mai nel futuro).
export function demoSchedule(rate, days, now = new Date()) {
  const at = (day) => {
    const d = new Date(day);
    d.setHours(randInt(8, 21), randInt(0, 59), 0, 0);
    return d;
  };
  const out = [];
  const weekday = (d) => ["dom", "lun", "mar", "mer", "gio", "ven", "sab"][d.getDay()];
  if (rate.perDay) {
    for (const day of days) {
      if (rate.weekdays && !rate.weekdays.includes(weekday(day))) continue;
      const n = randInt(rate.perDay[0], rate.perDay[1]);
      for (let i = 0; i < n; i++) out.push(at(day));
    }
  } else {
    const keyOf = rate.perWeek
      ? (d) => { const m = new Date(d); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return isoDay(m); }
      : (d) => `${d.getFullYear()}-${d.getMonth()}`;
    const groups = new Map();
    for (const day of days) {
      const k = keyOf(day);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(day);
    }
    for (const group of groups.values()) out.push(at(pick(group)));
  }
  return out.filter((d) => d <= now).sort((a, b) => a - b);
}

// Quota di voci non conformi: "nessuna" | "poche" (~8%) | "molte" (~20%).
export const ANOMALY_LEVELS = [
  { id: "nessuna", label: "Nessuna: tutto regolare", chance: 0 },
  { id: "poche", label: "Poche (circa 1 su 12)", chance: 0.08 },
  { id: "molte", label: "Molte (circa 1 su 5)", chance: 0.2 },
];
