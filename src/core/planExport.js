// Piano HACCP aggiornato dall'anagrafica: quando nel locale cambiano gli
// apparecchi, le zone, le pulizie o i fornitori, il personale aggiorna
// l'Anagrafica e da Impostazioni → Piano HACCP si esporta un piano nello
// stesso formato dell'importazione (docs/piano-haccp.schema.json), con
// l'elenco di cosa è cambiato rispetto al piano importato. Serve al
// consulente / al titolare per la revisione del manuale e si può
// reimportare.
//
// Funzione pura (niente Firestore né React). Cosa NON cambia: limiti, CCP,
// registri del manuale, documenti e dati del locale restano quelli del
// piano importato. I controlli che puntano a un apparecchio o a una
// pulizia tolti dall'anagrafica perdono quel riferimento (o spariscono, se
// non resta nulla) e finiscono nell'elenco delle modifiche da rivedere.
import { derivedControls } from "./schedule.js";

const FREQUENCIES = ["giornaliera", "settimanale", "mensile"];

export function slugify(text) {
  const s = String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s || "voce";
}

const pad = (n) => String(n).padStart(2, "0");
const itDate = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const optional = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== ""));
const active = (list) => list.filter((x) => x.active !== false);
const byOrder = (a, b) => (a.order ?? 999) - (b.order ?? 999) || String(a.name).localeCompare(String(b.name));

// Confronto per id del piano: aggiunti, tolti, cambiati (con cosa).
function diff(before = [], after = [], fields) {
  const old = new Map(before.map((x) => [x.id, x]));
  const now = new Map(after.map((x) => [x.id, x]));
  const changed = [];
  for (const x of after) {
    const o = old.get(x.id);
    if (!o) continue;
    const what = fields.filter(([key]) => String(o[key] ?? "") !== String(x[key] ?? "")).map(([key, label, fmt]) => `${label} ${fmt ? fmt(o[key]) : o[key] ?? "—"} → ${fmt ? fmt(x[key]) : x[key] ?? "—"}`);
    if (what.length) changed.push({ name: x.name, what });
  }
  return {
    added: after.filter((x) => !old.has(x.id)).map((x) => x.name),
    removed: before.filter((x) => !now.has(x.id)).map((x) => x.name),
    changed,
  };
}

/**
 * @returns {{ plan: object, changes: object, changeLines: string[] }}
 */
export function buildUpdatedPlan({
  planDoc, zones = [], equipment = [], cleaningTasks = [], suppliers = [], today = new Date(), establishmentName = "",
}) {
  const base = planDoc?.plan || null;
  const maps = planDoc?.maps || {};

  // id del piano di ogni documento: quello con cui è stato importato, se
  // c'è; altrimenti uno nuovo ricavato dal nome (unico nella sua lista).
  const planIds = {};
  const assign = (kind, docs) => {
    const reverse = Object.fromEntries(Object.entries(maps[kind] || {}).map(([pid, did]) => [did, pid]));
    const taken = new Set();
    planIds[kind] = {};
    for (const d of docs) {
      let id = d.planId || reverse[d.id] || slugify(d.name);
      for (let n = 2; taken.has(id); n++) id = `${slugify(d.name)}-${n}`;
      taken.add(id);
      planIds[kind][d.id] = id;
    }
  };
  const zoneDocs = [...zones].sort(byOrder);
  const eqDocs = active(equipment);
  const taskDocs = active(cleaningTasks);
  const supplierDocs = active(suppliers);
  assign("zones", zoneDocs);
  assign("equipment", eqDocs);
  assign("cleaningTasks", taskDocs);
  assign("suppliers", supplierDocs);
  const zoneId = (docId) => planIds.zones[docId];

  const skipped = [];
  const planZones = zoneDocs.map((z) => ({ id: zoneId(z.id), name: String(z.name).trim() }));
  const planEquipment = eqDocs.flatMap((e) => {
    if (!zoneId(e.zoneId)) { skipped.push(`Apparecchio "${e.name}" senza zona: non esportato`); return []; }
    return [optional({ id: planIds.equipment[e.id], name: String(e.name).trim(), zoneId: zoneId(e.zoneId), kind: e.kind, tMin: Number(e.tMin), tMax: Number(e.tMax) })];
  });
  const planTasks = taskDocs.flatMap((t) => {
    if (!zoneId(t.zoneId)) { skipped.push(`Pulizia "${t.name}" senza zona: non esportata`); return []; }
    const frequency = FREQUENCIES.includes(t.frequency) ? t.frequency : "giornaliera";
    return [optional({ id: planIds.cleaningTasks[t.id], name: String(t.name).trim(), zoneId: zoneId(t.zoneId), frequency, product: t.product, dwellTime: t.dwellTime, ppe: t.ppe })];
  });
  const planSuppliers = supplierDocs.map((s) => optional({ id: planIds.suppliers[s.id], name: String(s.name).trim(), vat: s.vat, phone: s.phone, email: s.email, products: s.products }));

  // Controlli: quelli del piano, ripuliti dai riferimenti spariti; senza
  // piano, i controlli di base (schedule.js) con gli id del piano.
  const eqIds = new Set(planEquipment.map((e) => e.id));
  const taskIds = new Set(planTasks.map((t) => t.id));
  const zoneIds = new Set(planZones.map((z) => z.id));
  const droppedControls = [];
  let controls;
  if (base) {
    controls = base.controls.flatMap((c) => {
      const next = { ...c };
      if (c.equipmentIds?.length) {
        next.equipmentIds = c.equipmentIds.filter((id) => eqIds.has(id));
        if (next.equipmentIds.length === 0) { droppedControls.push(c.title); return []; }
      }
      if (c.cleaningTaskId && !taskIds.has(c.cleaningTaskId)) { droppedControls.push(c.title); return []; }
      if (c.zoneId && !zoneIds.has(c.zoneId)) delete next.zoneId;
      return [next];
    });
  } else {
    controls = derivedControls(taskDocs).map((c) => optional({
      id: c.cleaningTaskId ? `pulizia-${planIds.cleaningTasks[c.cleaningTaskId]}` : c.id.replace(/^auto-/, ""),
      title: c.title || ({ cotture: "Cotture", abbattimento: "Abbattimento", accettazione: "Accettazione merce" }[c.register] || c.register),
      register: c.register,
      cleaningTaskId: c.cleaningTaskId ? planIds.cleaningTasks[c.cleaningTaskId] : undefined,
      frequency: c.frequency,
    }));
  }

  const tempLabel = (e) => `${e.name} (${e.tMin}/${e.tMax} °C)`;
  const changes = {
    zones: diff(base?.zones, planZones, [["name", "nome"]]),
    equipment: diff(base?.equipment, planEquipment, [["name", "nome"], ["zoneId", "zona"], ["tMin", "min °C"], ["tMax", "max °C"], ["kind", "tipo"]]),
    cleaningTasks: diff(base?.cleaningTasks, planTasks, [["name", "nome"], ["zoneId", "zona"], ["frequency", "frequenza"], ["product", "prodotto"]]),
    suppliers: diff(base?.suppliers, planSuppliers, [["name", "nome"]]),
    droppedControls,
    skipped,
  };
  // Apparecchi aggiunti con i loro limiti (servono per il manuale).
  changes.equipment.added = planEquipment.filter((e) => changes.equipment.added.includes(e.name)).map(tempLabel);

  const changeLines = [];
  // [plurale, singolare, femminile]: "Pulizie aggiunte", "Apparecchio modificato".
  const section = ([plural, singular, fem], d) => {
    const end = fem ? "e" : "i";
    if (d.added.length) changeLines.push(`${plural} aggiunt${end}: ${d.added.join("; ")}`);
    if (d.removed.length) changeLines.push(`${plural} tolt${end}: ${d.removed.join("; ")}`);
    for (const c of d.changed) changeLines.push(`${singular} modificat${fem ? "a" : "o"} "${c.name}": ${c.what.join(", ")}`);
  };
  section(["Zone", "Zona", true], changes.zones);
  section(["Apparecchi", "Apparecchio", false], changes.equipment);
  section(["Pulizie", "Pulizia", true], changes.cleaningTasks);
  section(["Fornitori", "Fornitore", false], changes.suppliers);
  if (droppedControls.length) changeLines.push(`Controlli tolti (riferimenti non più in anagrafica): ${droppedControls.join("; ")}`);
  changeLines.push(...skipped);

  const establishment = base?.establishment ? { ...base.establishment } : { name: establishmentName || "Locale" };
  const stamp = `Aggiornato dall'anagrafica dell'app il ${itDate(today)}${base ? "" : " (nessun piano importato: controlli di base)"}.`;
  const notes = [base?.notes, `${stamp}${changeLines.length ? ` Modifiche rispetto al piano importato: ${changeLines.join(" | ")}.` : " Nessuna modifica rispetto al piano importato."}`]
    .filter(Boolean).join("\n\n");

  const plan = {
    schemaVersion: "1.0",
    establishment,
    zones: planZones,
    ...(planEquipment.length ? { equipment: planEquipment } : {}),
    ...(planTasks.length ? { cleaningTasks: planTasks } : {}),
    ...(planSuppliers.length ? { suppliers: planSuppliers } : {}),
    ...(base?.limits ? { limits: base.limits } : {}),
    ...(base?.ccp?.length ? { ccp: base.ccp } : {}),
    ...(base?.customRegisters?.length ? { customRegisters: base.customRegisters } : {}),
    controls,
    ...(base?.documents?.length ? { documents: base.documents } : {}),
    notes,
  };
  return { plan, changes, changeLines };
}

export function planFileName(plan, today = new Date()) {
  return `piano-haccp-${slugify(plan.establishment?.name)}-${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}.json`;
}
