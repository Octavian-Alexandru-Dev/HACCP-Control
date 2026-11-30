// Piano HACCP del locale: la traduzione strutturata del manuale di
// autocontrollo (schema: docs/piano-haccp.schema.json, guida per l'agente
// che lo produce dal PDF: docs/piano-haccp.md).
//
// Importandolo (Anagrafica → Piano HACCP) l'app:
//  - crea o aggiorna zone, apparecchiature, mansioni di pulizia e
//    fornitori. Ogni elemento è abbinato a uno già esistente con lo stesso
//    `planId` o con lo stesso nome, così reimportare una revisione del
//    manuale aggiorna invece di duplicare e non stravolge un'anagrafica
//    compilata a mano;
//  - attiva i registri usati dai controlli e nasconde gli altri;
//  - salva in settings/plan ciò che non è anagrafica (locale, limiti
//    critici, CCP, registri personalizzati, calendario dei controlli,
//    documenti), con le mappe id-del-piano → id-del-documento che servono
//    al calendario (schedule.js) per collegare i controlli alle voci reali.
//
// Nessuna dipendenza da librerie di validazione: il validatore qui sotto
// segue lo schema e restituisce errori in italiano, con il percorso del
// campo, pensati per essere letti da chi importa (o ripassati all'agente).
import {
  collection, doc, getDocs, writeBatch, onSnapshot, deleteDoc, serverTimestamp,
} from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "../../firebase/firebase-db";
import { REGISTERS, mergeLimits } from "../../core/registers";
import { normalize } from "../traceability/lots";
import { buildUpdatedPlan } from "../../core/planExport.js";

export const PLAN_DOC = ["settings", "plan"];
export const BUILTIN_REGISTERS = [
  "temperature", "pulizie", "inizio-lavoro", "cotture", "abbattimento", "decongelamento", "olio", "accettazione",
  "manutenzione", "infestanti", "nonconformita", "formazione", "rifiuti", "produzione",
];
const ID_RE = /^[a-z0-9][a-z0-9-]{0,48}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MOMENTS = ["apertura", "servizio", "pomeriggio", "chiusura"];
const WEEKDAYS = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"];
const FREQUENCIES = ["giornaliera", "settimanale", "mensile", "annuale", "al-bisogno"];
const FIELD_TYPES = ["text", "textarea", "number", "date", "select", "checkbox"];
const LIMIT_KEYS = Object.keys(mergeLimits());

/* ============================== VALIDAZIONE ============================== */

export function validatePlan(plan) {
  const errors = [];
  const err = (path, msg) => errors.push(`${path}: ${msg}`);
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
  const str = (v) => typeof v === "string" && v.trim().length > 0;

  if (!isObj(plan)) return ["Il file non contiene un oggetto JSON."];
  if (plan.schemaVersion !== "1.0") err("schemaVersion", 'deve essere "1.0"');
  if (!isObj(plan.establishment) || !str(plan.establishment.name)) err("establishment.name", "obbligatorio");
  if (plan.establishment?.manualDate && !DATE_RE.test(plan.establishment.manualDate)) err("establishment.manualDate", "formato AAAA-MM-GG");

  const ids = {};
  const list = (key, { required = false, min = 0 } = {}) => {
    const value = plan[key];
    if (value === undefined) {
      if (required) err(key, "obbligatorio");
      return [];
    }
    if (!Array.isArray(value)) { err(key, "deve essere un elenco"); return []; }
    if (value.length < min) err(key, `almeno ${min} elemento`);
    const seen = new Set();
    value.forEach((item, i) => {
      if (!isObj(item)) { err(`${key}[${i}]`, "deve essere un oggetto"); return; }
      if (!ID_RE.test(item.id || "")) err(`${key}[${i}].id`, `"${item.id ?? ""}" non valido (minuscole, cifre, trattini)`);
      else if (seen.has(item.id)) err(`${key}[${i}].id`, `"${item.id}" ripetuto`);
      seen.add(item.id);
    });
    ids[key] = seen;
    return value.filter(isObj);
  };

  const zones = list("zones", { required: true, min: 1 });
  zones.forEach((z, i) => { if (!str(z.name)) err(`zones[${i}].name`, "obbligatorio"); });

  const zoneRef = (path, id) => { if (id !== undefined && !ids.zones.has(id)) err(path, `zona "${id}" inesistente`); };

  list("equipment").forEach((e, i) => {
    const p = `equipment[${i}]`;
    if (!str(e.name)) err(`${p}.name`, "obbligatorio");
    if (e.zoneId === undefined) err(`${p}.zoneId`, "obbligatorio");
    zoneRef(`${p}.zoneId`, e.zoneId);
    if (typeof e.tMin !== "number") err(`${p}.tMin`, "numero obbligatorio");
    if (typeof e.tMax !== "number") err(`${p}.tMax`, "numero obbligatorio");
    if (typeof e.tMin === "number" && typeof e.tMax === "number" && e.tMin > e.tMax) err(p, "tMin maggiore di tMax");
  });

  list("cleaningTasks").forEach((t, i) => {
    const p = `cleaningTasks[${i}]`;
    if (!str(t.name)) err(`${p}.name`, "obbligatorio");
    if (t.zoneId === undefined) err(`${p}.zoneId`, "obbligatorio");
    zoneRef(`${p}.zoneId`, t.zoneId);
    if (!["giornaliera", "settimanale", "mensile"].includes(t.frequency)) err(`${p}.frequency`, "giornaliera, settimanale o mensile");
  });

  list("suppliers").forEach((s, i) => { if (!str(s.name)) err(`suppliers[${i}].name`, "obbligatorio"); });

  if (plan.limits !== undefined) {
    if (!isObj(plan.limits)) err("limits", "deve essere un oggetto");
    else Object.entries(plan.limits).forEach(([k, v]) => {
      if (!LIMIT_KEYS.includes(k)) err(`limits.${k}`, "limite sconosciuto");
      else if (typeof v !== "number") err(`limits.${k}`, "deve essere un numero");
    });
  }

  list("ccp").forEach((c, i) => {
    ["step", "hazard", "criticalLimit"].forEach((k) => { if (!str(c[k])) err(`ccp[${i}].${k}`, "obbligatorio"); });
  });

  const customs = list("customRegisters");
  customs.forEach((r, i) => {
    const p = `customRegisters[${i}]`;
    if (BUILTIN_REGISTERS.includes(r.id)) err(`${p}.id`, `"${r.id}" è già un registro dell'app: usalo nei controlli senza ridefinirlo`);
    if (!str(r.label)) err(`${p}.label`, "obbligatorio");
    if (r.group !== undefined && !["quotidiani", "merci", "gestione"].includes(r.group)) err(`${p}.group`, "quotidiani, merci o gestione");
    if (!Array.isArray(r.fields) || r.fields.length === 0) { err(`${p}.fields`, "almeno un campo"); return; }
    const keys = new Set();
    r.fields.forEach((f, j) => {
      const fp = `${p}.fields[${j}]`;
      if (!isObj(f)) { err(fp, "deve essere un oggetto"); return; }
      if (!/^[a-zA-Z][a-zA-Z0-9]{0,30}$/.test(f.key || "")) err(`${fp}.key`, "lettere e cifre, inizia con una lettera");
      else if (keys.has(f.key)) err(`${fp}.key`, `"${f.key}" ripetuta`);
      keys.add(f.key);
      if (!str(f.label)) err(`${fp}.label`, "obbligatorio");
      if (!FIELD_TYPES.includes(f.type)) err(`${fp}.type`, FIELD_TYPES.join(", "));
      if (f.type === "select" && (!Array.isArray(f.options) || f.options.length === 0)) err(`${fp}.options`, "obbligatorie per select");
    });
  });

  const registerIds = new Set([...BUILTIN_REGISTERS, ...ids.customRegisters]);
  const controls = list("controls", { required: true, min: 1 });
  controls.forEach((c, i) => {
    const p = `controls[${i}]`;
    if (!str(c.title)) err(`${p}.title`, "obbligatorio");
    if (!registerIds.has(c.register)) err(`${p}.register`, `"${c.register ?? ""}" non è un registro dell'app né un customRegister`);
    if (c.register === "pulizie") {
      if (!c.cleaningTaskId) err(`${p}.cleaningTaskId`, "obbligatorio per register=pulizie");
      else if (!ids.cleaningTasks?.has(c.cleaningTaskId)) err(`${p}.cleaningTaskId`, `mansione "${c.cleaningTaskId}" inesistente`);
    }
    (c.equipmentIds || []).forEach((eid, j) => { if (!ids.equipment?.has(eid)) err(`${p}.equipmentIds[${j}]`, `apparecchio "${eid}" inesistente`); });
    zoneRef(`${p}.zoneId`, c.zoneId);
    if (c.ccpId !== undefined && !ids.ccp?.has(c.ccpId)) err(`${p}.ccpId`, `CCP "${c.ccpId}" inesistente`);
    if (c.responsible !== undefined && !["operatore", "admin"].includes(c.responsible)) err(`${p}.responsible`, "operatore o admin");
    const f = c.frequency;
    if (!isObj(f) || !FREQUENCIES.includes(f.type)) { err(`${p}.frequency.type`, FREQUENCIES.join(", ")); return; }
    (f.moments || []).forEach((m) => { if (!MOMENTS.includes(m)) err(`${p}.frequency.moments`, `"${m}" non valido (${MOMENTS.join(", ")})`); });
    (f.weekdays || []).forEach((d) => { if (!WEEKDAYS.includes(d)) err(`${p}.frequency.weekdays`, `"${d}" non valido (${WEEKDAYS.join(", ")})`); });
    if (f.dayOfMonth !== undefined && !(Number.isInteger(f.dayOfMonth) && f.dayOfMonth >= 1 && f.dayOfMonth <= 28)) err(`${p}.frequency.dayOfMonth`, "intero 1-28");
    if (f.month !== undefined && !(Number.isInteger(f.month) && f.month >= 1 && f.month <= 12)) err(`${p}.frequency.month`, "intero 1-12");
  });

  list("documents").forEach((d, i) => {
    if (!str(d.title)) err(`documents[${i}].title`, "obbligatorio");
    if (d.expiry !== undefined && !DATE_RE.test(d.expiry)) err(`documents[${i}].expiry`, "formato AAAA-MM-GG");
  });

  return errors;
}

export function parsePlanText(text) {
  let plan;
  try {
    plan = JSON.parse(text);
  } catch (e) {
    return { plan: null, errors: [`JSON non valido: ${e.message}`] };
  }
  return { plan, errors: validatePlan(plan) };
}

/* ============================== IMPORTAZIONE ============================== */

async function readCollection(name) {
  const snap = await getDocs(collection(db, name));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Piano aggiornato dall'anagrafica attuale (core/planExport.js), con
// l'elenco delle modifiche rispetto al piano importato.
export async function loadUpdatedPlan(planDoc, { establishmentName = "" } = {}) {
  const [zones, equipment, cleaningTasks, suppliers] = await Promise.all(
    ["zones", "equipment", "cleaningTasks", "suppliers"].map(readCollection)
  );
  return buildUpdatedPlan({ planDoc, zones, equipment, cleaningTasks, suppliers, establishmentName });
}

// Abbina ogni elemento del piano a un documento esistente (stesso planId,
// altrimenti stesso nome), o gli assegna un id nuovo "plan-<id>".
function matchDocs(items, existing) {
  const map = {};
  const matched = [];
  for (const item of items) {
    const hit = existing.find((d) => d.planId === item.id)
      || existing.find((d) => !d.planId && normalize(d.name) === normalize(item.name) && !matched.includes(d.id));
    const docId = hit ? hit.id : `plan-${item.id}`;
    if (hit) matched.push(hit.id);
    map[item.id] = { docId, isNew: !hit };
  }
  return map;
}

// Riepilogo di cosa succederà, mostrato prima di confermare l'importazione.
export async function previewPlanImport(plan) {
  const [zones, equipment, tasks, suppliers] = await Promise.all(
    ["zones", "equipment", "cleaningTasks", "suppliers"].map(readCollection)
  );
  const count = (items = [], existing) => {
    const m = matchDocs(items, existing);
    const values = Object.values(m);
    return { total: values.length, created: values.filter((v) => v.isNew).length, updated: values.filter((v) => !v.isNew).length };
  };
  const used = usedRegisters(plan);
  return {
    zones: count(plan.zones, zones),
    equipment: count(plan.equipment, equipment),
    cleaningTasks: count(plan.cleaningTasks, tasks),
    suppliers: count(plan.suppliers, suppliers),
    controls: plan.controls.length,
    customRegisters: (plan.customRegisters || []).length,
    ccp: (plan.ccp || []).length,
    documents: (plan.documents || []).length,
    enabledRegisters: REGISTERS.filter((r) => used.has(r.id)).map((r) => r.label),
    hiddenRegisters: REGISTERS.filter((r) => !used.has(r.id)).map((r) => r.label),
  };
}

// Registri attivati dal piano: quelli usati dai controlli, più le non
// conformità (sempre necessarie: è dove finiscono le azioni correttive).
export function usedRegisters(plan) {
  return new Set([...plan.controls.map((c) => c.register), "nonconformita"]);
}

export async function importPlan(plan, { userName, fileName = "" }) {
  const [zones, equipment, tasks, suppliers] = await Promise.all(
    ["zones", "equipment", "cleaningTasks", "suppliers"].map(readCollection)
  );
  const zoneMap = matchDocs(plan.zones, zones);
  const equipmentMap = matchDocs(plan.equipment || [], equipment);
  const taskMap = matchDocs(plan.cleaningTasks || [], tasks);
  const supplierMap = matchDocs(plan.suppliers || [], suppliers);
  const zoneDocId = (id) => zoneMap[id].docId;

  const batch = writeBatch(db);
  plan.zones.forEach((z, i) => {
    batch.set(doc(db, "zones", zoneMap[z.id].docId), { name: z.name.trim(), order: i, planId: z.id }, { merge: true });
  });
  (plan.equipment || []).forEach((e) => {
    batch.set(doc(db, "equipment", equipmentMap[e.id].docId), {
      name: e.name.trim(), zoneId: zoneDocId(e.zoneId), tMin: e.tMin, tMax: e.tMax, kind: e.kind || "", active: true, planId: e.id,
    }, { merge: true });
  });
  (plan.cleaningTasks || []).forEach((t) => {
    batch.set(doc(db, "cleaningTasks", taskMap[t.id].docId), {
      name: t.name.trim(), zoneId: zoneDocId(t.zoneId), frequency: t.frequency,
      product: t.product || "", dwellTime: t.dwellTime || "", ppe: t.ppe || "", active: true, planId: t.id,
    }, { merge: true });
  });
  (plan.suppliers || []).forEach((s) => {
    batch.set(doc(db, "suppliers", supplierMap[s.id].docId), {
      name: s.name.trim(), vat: s.vat || "", phone: s.phone || "", email: s.email || "", products: s.products || "", active: true, planId: s.id,
    }, { merge: true });
  });

  const used = usedRegisters(plan);
  batch.set(doc(db, "settings", "modules"), Object.fromEntries(REGISTERS.map((r) => [r.id, used.has(r.id)])), { merge: true });

  const idMap = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.docId]));
  batch.set(doc(db, ...PLAN_DOC), {
    plan,
    maps: { zones: idMap(zoneMap), equipment: idMap(equipmentMap), cleaningTasks: idMap(taskMap), suppliers: idMap(supplierMap) },
    importedAt: serverTimestamp(),
    importedBy: userName,
    fileName,
  });
  await batch.commit();
}

// Toglie il piano (calendario, limiti, registri personalizzati) ma lascia
// le anagrafiche e tutte le registrazioni già fatte.
export async function removePlan() {
  return deleteDoc(doc(db, ...PLAN_DOC));
}

/* ============================== LETTURA ============================== */

export function subscribePlan(onChange, onError) {
  return onSnapshot(doc(db, ...PLAN_DOC), (snap) => onChange(snap.exists() ? snap.data() : null), onError);
}

// Hook condiviso: `undefined` finché non si sa, `null` se nessun piano.
export function usePlanDoc(enabled = true) {
  const [planDoc, setPlanDoc] = useState(undefined);
  useEffect(() => (enabled ? subscribePlan(setPlanDoc, (err) => {
    console.error("[piano] Errore lettura:", err);
    setPlanDoc(null);
  }) : undefined), [enabled]);
  return planDoc;
}

export function planLimits(planDoc) {
  return mergeLimits(planDoc?.plan?.limits);
}

export function planCustomRegisters(planDoc) {
  return planDoc?.plan?.customRegisters || [];
}
