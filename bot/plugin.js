// Strumenti di HACCP Control per l'assistente (interfaccia comune v1.1,
// Automation-BOT/contract/README.md).
//
// Questo file è dell'app, non del bot: chi cambia l'app aggiorna qui gli
// strumenti nello stesso commit. Regole:
//  - nessun import di Firebase: si parla con i dati solo tramite `ctx.db`
//    (Firestore REST con il token della persona, quindi valgono le stesse
//    regole di sicurezza dell'interfaccia);
//  - la logica di dominio è quella dell'app (src/core/, registers.js,
//    schedule.js): una voce scritta dall'assistente è identica a una
//    scritta a mano, con in più `via: "assistente"`;
//  - nessuno strumento scrive: i "prepara" restituiscono una bozza
//    (`ctx.draft`) con le scritture dichiarate, eseguite solo quando la
//    persona tocca Conferma;
//  - le date per i moduli condivisi sono "a parete" (ctx.clock.wall, ora
//    di Roma), le query e recordedAt usano gli istanti reali.
import manifest from "./haccp.manifest.json" with { type: "json" };
import { normalize, searchLots, lotsUsing, expiryState, daysToExpiry, candidateLots } from "../src/core/lotLogic.js";
import { convertQty, findProductByName, formatEuro } from "../src/core/inventory.js";
import { normalizeIngredients, recipeAllergens, recipeCost, scaleIngredients, allergenLabel } from "../src/core/recipeLogic.js";
import {
  buildRegisterEntry, buildLot, buildTemperatureLog, buildCleaningLog, buildProduction, isOutOfRange, slotForTime,
} from "../src/core/records.js";
import { allRegisters, initialValues, missingRequired, mergeLimits, displayValue } from "../src/core/registers.js";
import { effectiveControls, buildSchedule } from "../src/core/schedule.js";
import { slotLabel, columnForLog } from "../src/core/temperatureGrid.js";
import { checklistMissing, checklistReasons, checklistCorrectiveNote, checklistAnomalies } from "../src/core/checklists.js";

const STATUS_LABELS = { fatto: "Fatto", parziale: "In parte", "da-fare": "Da fare" };
const fmtQty = (q) => (q == null ? "" : String(Math.round(q * 1000) / 1000).replace(".", ","));
const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const isoToIt = (iso) => displayValue({ type: "date" }, iso);
const tsDate = (t) => (t && typeof t.toDate === "function" ? t.toDate() : t ? new Date(t) : null);

/* ------------------------------ lettura ------------------------------ */

const load = {
  equipment: (db) => db.query("equipment", { orderBy: [["name", "asc"]] }),
  zones: (db) => db.query("zones"),
  cleaningTasks: (db) => db.query("cleaningTasks", { orderBy: [["name", "asc"]] }),
  recipes: (db) => db.query("recipes", { orderBy: [["name", "asc"]] }),
  products: (db) => db.query("products", { orderBy: [["name", "asc"]] }),
  suppliers: (db) => db.query("suppliers"),
  lots: (db) => db.query("lots", { orderBy: [["recordedAt", "desc"]], limit: 500 }),
  // Stesse query dell'app (indici già presenti): solo intervallo su recordedAt.
  tempLogsSince: (db, since) => db.query("temperatureLogs", { where: [["recordedAt", ">=", since]], orderBy: [["recordedAt", "desc"]] }),
  cleaningLogsSince: (db, since) => db.query("cleaningLogs", { where: [["recordedAt", ">=", since]], orderBy: [["recordedAt", "desc"]] }),
  entriesSince: (db, since) => db.query("registerEntries", { where: [["recordedAt", ">=", since]], orderBy: [["recordedAt", "desc"]] }),
  openNonConformities: (db) => db.query("registerEntries", { where: [["registerType", "==", "nonconformita"], ["values.status", "==", "aperta"]] }),
  plan: (db) => db.get("settings/plan"),
  modules: (db) => db.get("settings/modules"),
  inventory: (db) => db.get("settings/inventory"),
};

// Trova un elemento per id o nome: esatto, poi "contiene". Più
// corrispondenze → AMBIGUOUS con i candidati; nessuna → NOT_FOUND.
function resolveOne(ctx, list, text, { what, name = (x) => x.name }) {
  const t = String(text || "").trim();
  const byId = list.find((x) => x.id === t);
  if (byId) return byId;
  const n = normalize(t);
  const exact = list.filter((x) => normalize(name(x)) === n);
  if (exact.length === 1) return exact[0];
  const partial = exact.length ? exact : list.filter((x) => normalize(name(x)).includes(n) || (n.length > 3 && n.includes(normalize(name(x)))));
  if (partial.length === 1) return partial[0];
  const candidates = (partial.length ? partial : list).slice(0, 8).map((x) => ({ id: x.id, nome: name(x) }));
  if (partial.length > 1) throw new ctx.ToolError("AMBIGUOUS", `Più ${what} corrispondono a "${t}": quale?`, { candidates });
  throw new ctx.ToolError("NOT_FOUND", `Nessun ${what} corrisponde a "${t}".`, { candidates });
}

const stamps = (ctx) => ({ recordedAt: ctx.now, createdAt: ctx.db.SERVER_TIME });
const via = (ctx) => ({ via: ctx.via, conversationId: ctx.conversationId });

function lotSummary(lot, clock, suppliers = []) {
  const days = daysToExpiry(lot.expiry, clock.wall);
  return {
    id: lot.id, codice: lot.code, prodotto: lot.product, origine: lot.origin, stato: lot.status,
    scadenza: lot.expiry || null, giorniAllaScadenza: days, statoScadenza: expiryState(lot, clock.wall),
    quantita: lot.quantity || "", fornitore: suppliers.find((s) => s.id === lot.supplierId)?.name || null,
  };
}

/* ------------------------------ strumenti ------------------------------ */

const handlers = {
  async haccp_oggi_riepilogo(_input, ctx) {
    const { db, clock } = ctx;
    const [planDoc, cleaningTasks, equipment, tempLogs, cleaningLogs, entries, lots, ncs] = await Promise.all([
      load.plan(db), load.cleaningTasks(db), load.equipment(db), load.tempLogsSince(db, clock.dayStart),
      load.cleaningLogsSince(db, clock.monthStart), load.entriesSince(db, clock.monthStart), load.lots(db), load.openNonConformities(db),
    ]);
    const custom = planDoc?.plan?.customRegisters || [];
    const customLabels = Object.fromEntries(allRegisters(custom).map((r) => [r.id, r.label]));
    const toWall = (r) => ({ ...r, recordedAt: r.recordedAt ? clock.toWall(tsDate(r.recordedAt)) : null, createdAt: null });
    const { controls, fromPlan } = effectiveControls(planDoc, cleaningTasks);
    const sched = buildSchedule({
      controls, equipment, now: clock.wall, customLabels,
      tempLogs: tempLogs.map(toWall), cleaningLogs: cleaningLogs.map(toWall), entries: entries.map(toWall),
    });
    const warningDays = mergeLimits(planDoc?.plan?.limits).expiryWarningDays;
    const expiring = lots
      .map((l) => ({ l, s: expiryState(l, clock.wall, warningDays) }))
      .filter(({ s }) => s === "scaduto" || s === "in-scadenza")
      .map(({ l }) => lotSummary(l, clock))
      .sort((a, b) => a.giorniAllaScadenza - b.giorniAllaScadenza);
    return ctx.ok({
      data: clock.today,
      pianoDelManuale: fromPlan,
      avanzamento: `${sched.progress.done} su ${sched.progress.total} controlli di oggi fatti`,
      sezioni: sched.sections.map((s) => ({
        sezione: s.label,
        controlli: s.items.map((i) => ({
          controllo: i.title, stato: STATUS_LABELS[i.status], fatti: `${i.doneCount}/${i.total}`,
          ultimo: i.last ? `${i.last.userName || ""} alle ${hhmm(i.last.at)}`.trim() : null,
          istruzioni: i.instructions || undefined,
        })),
      })),
      alBisogno: sched.onDemand.map((c) => c.title || customLabels[c.register] || c.register),
      nonConformitaAperte: ncs.map((e) => ({ id: e.id, area: e.values?.area, descrizione: e.values?.description })),
      lottiScadutiOInScadenza: expiring,
    });
  },

  async haccp_apparecchi_cerca({ testo }, ctx) {
    const { db, clock } = ctx;
    const [equipment, zones, logs] = await Promise.all([load.equipment(db), load.zones(db), load.tempLogsSince(db, clock.dayStart)]);
    const zoneName = (id) => zones.find((z) => z.id === id)?.name || "";
    const n = normalize(testo);
    const list = equipment.filter((e) => e.active !== false)
      .filter((e) => !n || normalize(e.name).includes(n) || normalize(zoneName(e.zoneId)).includes(n));
    return ctx.ok({
      apparecchi: list.map((e) => ({
        id: e.id, nome: e.name, zona: zoneName(e.zoneId), rangeC: { min: e.tMin, max: e.tMax },
        lettureDiOggi: logs.filter((l) => l.equipmentId === e.id).map((l) => ({
          fascia: slotLabel(l.slot), valoreC: l.value, fuoriRange: !!l.outOfRange, ora: clock.formatTime(tsDate(l.recordedAt)), chi: l.userName,
        })),
      })),
    });
  },

  async haccp_temperatura_prepara({ apparecchio, valore, fascia, azioneCorrettiva = "" }, ctx) {
    const { db, clock, user } = ctx;
    const [equipment, zones, logs] = await Promise.all([load.equipment(db), load.zones(db), load.tempLogsSince(db, clock.dayStart)]);
    const eq = resolveOne(ctx, equipment.filter((e) => e.active !== false), apparecchio, { what: "apparecchio" });
    const slot = fascia || slotForTime(clock.wall);
    const outOfRange = isOutOfRange(valore, eq);
    if (outOfRange && !String(azioneCorrettiva).trim()) {
      return ctx.fail("NEEDS_ACTION", `${valore} °C è fuori dal range di ${eq.name} (${eq.tMin}/${eq.tMax} °C): serve l'azione correttiva.`, {
        apparecchio: eq.name, rangeC: { min: eq.tMin, max: eq.tMax },
      });
    }
    const column = columnForLog({ slot });
    const already = logs.filter((l) => l.equipmentId === eq.id && columnForLog(l, tsDate(l.recordedAt)) === column);
    const warnings = already.length ? [`Per la fascia ${slotLabel(slot)} c'è già una lettura di ${eq.name} (${already[0].value} °C alle ${clock.formatTime(tsDate(already[0].recordedAt))}): questa si aggiunge.`] : [];
    const data = {
      ...buildTemperatureLog({ equipmentId: eq.id, zoneId: eq.zoneId, value: valore, slot, outOfRange, correctiveNote: azioneCorrettiva, userId: user.uid, userName: user.name, ...via(ctx) }),
      ...stamps(ctx),
    };
    const zone = zones.find((z) => z.id === eq.zoneId)?.name;
    return ctx.draft({
      summary: `Temperatura ${eq.name}${zone ? ` (${zone})` : ""}: ${String(valore).replace(".", ",")} °C · ${slotLabel(slot)} · range ${eq.tMin}/${eq.tMax} °C${outOfRange ? ` · FUORI RANGE · azione: ${azioneCorrettiva.trim()}` : ""}`,
      preview: { apparecchio: eq.name, valoreC: valore, fascia: slot, fuoriRange: outOfRange, azioneCorrettiva: outOfRange ? azioneCorrettiva.trim() : null },
      warnings,
      writes: [{ op: "create", path: `temperatureLogs/${db.newId()}`, data }],
    });
  },

  async haccp_pulizie_cerca({ testo }, ctx) {
    const { db, clock } = ctx;
    const [tasks, zones, logs] = await Promise.all([load.cleaningTasks(db), load.zones(db), load.cleaningLogsSince(db, clock.dayStart)]);
    const zoneName = (id) => zones.find((z) => z.id === id)?.name || "";
    const n = normalize(testo);
    return ctx.ok({
      mansioni: tasks.filter((t) => t.active !== false)
        .filter((t) => !n || normalize(t.name).includes(n) || normalize(zoneName(t.zoneId)).includes(n))
        .map((t) => {
          const done = logs.filter((l) => l.taskId === t.id);
          return {
            id: t.id, nome: t.name, zona: zoneName(t.zoneId), frequenza: t.frequency || "giornaliera",
            prodotto: t.product || "", tempoDiPosa: t.dwellTime || "", dpi: t.ppe || "",
            registrataOggi: done.length > 0, ultimaOggi: done[0] ? `${done[0].userName} alle ${clock.formatTime(tsDate(done[0].recordedAt))}` : null,
          };
        }),
    });
  },

  async haccp_pulizia_prepara({ mansione }, ctx) {
    const { db, user } = ctx;
    const [tasks, zones] = await Promise.all([load.cleaningTasks(db), load.zones(db)]);
    const task = resolveOne(ctx, tasks.filter((t) => t.active !== false), mansione, { what: "mansione di pulizia" });
    const zone = zones.find((z) => z.id === task.zoneId)?.name;
    const data = { ...buildCleaningLog({ taskId: task.id, taskName: task.name, zoneId: task.zoneId, userId: user.uid, userName: user.name, ...via(ctx) }), ...stamps(ctx) };
    return ctx.draft({
      summary: `Pulizia fatta: ${task.name}${zone ? ` (${zone})` : ""}`,
      preview: { mansione: task.name, zona: zone || null },
      writes: [{ op: "create", path: `cleaningLogs/${db.newId()}`, data }],
    });
  },

  async haccp_registri_cerca({ testo }, ctx) {
    const [planDoc, modules] = await Promise.all([load.plan(ctx.db), load.modules(ctx.db)]);
    const n = normalize(testo);
    const list = allRegisters(planDoc?.plan?.customRegisters || [])
      .filter((r) => modules?.[r.id] !== false)
      .filter((r) => !n || normalize(r.id).includes(n) || normalize(r.label).includes(n));
    return ctx.ok({
      registri: list.map((r) => ({
        id: r.id, nome: r.label, descrizione: r.description, delManuale: !!r.custom,
        creaLotto: !!r.createsLot,
        ...(r.kind === "checklist" ? {
          checklist: true,
          domande: r.checklist.questions.map((q) => ({ id: q.id, testo: q.text, rispostaRegolare: q.ok ? "sì" : "no", azioniCorrettive: q.actions.map((a, i) => `${i + 1}. ${a}`) })),
        } : {}),
        campi: r.fields.map((f) => ({
          chiave: f.key, etichetta: f.label, tipo: f.type, obbligatorio: !!f.required,
          opzioni: f.options?.map((o) => ({ id: o.id, etichetta: o.label })),
          predefinito: f.defaultValue,
        })),
      })),
    });
  },

  async haccp_registro_prepara({ registro, valori, azioneCorrettiva = "" }, ctx) {
    const { db, user } = ctx;
    if (normalize(registro) === "produzione") throw new ctx.ToolError("INVALID_INPUT", "Per una produzione usa haccp_produzione_prepara.");
    if (normalize(registro) === "temperature") throw new ctx.ToolError("INVALID_INPUT", "Per una temperatura usa haccp_temperatura_prepara.");
    if (normalize(registro).includes("inizio") || normalize(registro).includes("check")) throw new ctx.ToolError("INVALID_INPUT", "Per una check-list usa haccp_checklist_prepara.");
    const [planDoc, modules, suppliers, products, inventory] = await Promise.all([
      load.plan(db), load.modules(db), load.suppliers(db), load.products(db), load.inventory(db),
    ]);
    const registers = allRegisters(planDoc?.plan?.customRegisters || []).filter((r) => modules?.[r.id] !== false);
    const reg = resolveOne(ctx, registers, registro, { what: "registro", name: (r) => r.label });
    const values = initialValues(reg);
    const unknown = [];
    for (const [rawKey, raw] of Object.entries(valori || {})) {
      const field = reg.fields.find((f) => f.key === rawKey) || reg.fields.find((f) => normalize(f.label) === normalize(rawKey));
      if (!field) { unknown.push(rawKey); continue; }
      values[field.key] = coerceField(ctx, field, raw, { suppliers });
    }
    if (unknown.length) {
      throw new ctx.ToolError("INVALID_INPUT", `Campi sconosciuti per ${reg.label}: ${unknown.join(", ")}.`, { campi: reg.fields.map((f) => f.key) });
    }
    const missing = missingRequired(reg, values);
    if (missing.length) return ctx.fail("INVALID_INPUT", `Per ${reg.label} mancano: ${missing.join(", ")}.`, { campiMancanti: missing });
    const reasons = reg.check(values, mergeLimits(planDoc?.plan?.limits));
    if (reasons.length && !String(azioneCorrettiva).trim()) {
      return ctx.fail("NEEDS_ACTION", `Non conforme (${reasons.join("; ")}): serve l'azione correttiva.`, { motivi: reasons });
    }
    const productField = reg.fields.find((f) => f.type === "product");
    const product = productField ? findProductByName(products, values[productField.key]) : null;
    if (productField && inventory?.strictIngredients && !product) {
      throw new ctx.ToolError("INVALID_INPUT", `"${values[productField.key]}" non è tra gli articoli di magazzino (modalità rigorosa attiva).`, {
        candidates: products.slice(0, 20).map((p) => ({ id: p.id, nome: p.name })),
      });
    }

    const entryId = db.newId();
    const writes = [{
      op: "create", path: `registerEntries/${entryId}`,
      data: { ...buildRegisterEntry({ registerType: reg.id, values, reasons, correctiveNote: azioneCorrettiva, userId: user.uid, userName: user.name, ...via(ctx) }), ...stamps(ctx) },
    }];
    // Come RegisterView.jsx: merce accettata (anche con riserva) → lotto in magazzino.
    let lotCode = null;
    if (reg.createsLot && values.outcome !== "respinto") {
      lotCode = String(values.lot).trim();
      writes.push({
        op: "create", path: `lots/${db.newId()}`,
        data: {
          ...buildLot({
            origin: "ingresso", code: lotCode, product: String(values.product).trim(), supplierId: values.supplierId,
            productId: product?.id || null,
            unitCost: values.unitCost !== "" && values.unitCost != null ? Number(String(values.unitCost).replace(",", ".")) : (product?.unitCost ?? null),
            expiry: values.expiry || null, quantity: values.quantity || "", registerEntryId: entryId,
            userId: user.uid, userName: user.name, ...via(ctx),
          }),
          ...stamps(ctx),
        },
      });
    }
    const readable = reg.fields.filter((f) => values[f.key] !== "" && values[f.key] != null)
      .map((f) => `${f.label}: ${displayValue(f, values[f.key], { suppliers })}`);
    return ctx.draft({
      summary: `${reg.label}: ${reg.summary ? reg.summary(values) : readable.slice(0, 2).join(" · ")}${reasons.length ? ` · NON CONFORME (${reasons.join("; ")}) · azione: ${azioneCorrettiva.trim()}` : ""}${lotCode ? ` · nuovo lotto ${lotCode} in magazzino` : ""}`,
      preview: { registro: reg.label, valori: readable, nonConforme: reasons.length > 0, motivi: reasons },
      warnings: productField && !product ? [`"${values[productField.key]}" non è collegato a un articolo di magazzino.`] : [],
      writes,
      result: lotCode ? { lotto: lotCode } : {},
    });
  },

  async haccp_checklist_prepara({ checklist = "inizio-lavoro", risposte, azioni = {}, note = {} }, ctx) {
    const { db, user } = ctx;
    const [planDoc, modules] = await Promise.all([load.plan(db), load.modules(db)]);
    const reg = allRegisters(planDoc?.plan?.customRegisters || []).filter((r) => r.kind === "checklist" && modules?.[r.id] !== false)
      .find((r) => r.id === checklist);
    if (!reg) throw new ctx.ToolError("NOT_FOUND", `Check-list "${checklist}" non attiva.`);
    const cl = reg.checklist;
    const yes = (v) => (typeof v === "boolean" ? v : ["si", "sì", "true"].includes(normalize(v)) ? true : ["no", "false"].includes(normalize(v)) ? false : undefined);
    const values = { answers: {}, actions: {}, notes: {} };
    for (const q of cl.questions) {
      const a = yes(risposte?.[q.id]);
      if (a !== undefined) values.answers[q.id] = a;
      const acts = (azioni?.[q.id] || []).map((n) => Number(n) - 1).filter((i) => q.actions[i] !== undefined);
      if (acts.length) values.actions[q.id] = acts;
      if (note?.[q.id]) values.notes[q.id] = String(note[q.id]);
    }
    const { unanswered, withoutAction } = checklistMissing(cl, values);
    if (unanswered.length) {
      return ctx.fail("NEEDS_ACTION", `Mancano le risposte a: ${unanswered.map((q) => q.text).join(" ")}`, { domande: unanswered.map((q) => q.id) });
    }
    if (withoutAction.length) {
      return ctx.fail("NEEDS_ACTION", `Per ogni anomalia serve l'azione correttiva: ${withoutAction.map((a) => `${a.question.text} (${a.question.actions.map((x, i) => `${i + 1}. ${x}`).join("; ")})`).join(" · ")}`, {
        domande: withoutAction.map((a) => a.question.id),
      });
    }
    const reasons = checklistReasons(cl, values);
    const anomalies = checklistAnomalies(cl, values);
    return ctx.draft({
      summary: `${cl.title}: ${anomalies.length ? `${anomalies.length} ${anomalies.length === 1 ? "anomalia" : "anomalie"} · ${checklistCorrectiveNote(cl, values)}` : "tutto regolare"}`,
      preview: { checklist: cl.title, anomalie: anomalies.map((a) => ({ domanda: a.question.text, azioni: a.actions, nota: a.note })) },
      writes: [{
        op: "create", path: `registerEntries/${db.newId()}`,
        data: { ...buildRegisterEntry({ registerType: reg.id, values, reasons, correctiveNote: checklistCorrectiveNote(cl, values), userId: user.uid, userName: user.name, ...via(ctx) }), ...stamps(ctx) },
      }],
    });
  },

  async haccp_nonconformita_cerca(_input, ctx) {
    const ncs = await load.openNonConformities(ctx.db);
    return ctx.ok({
      nonConformitaAperte: ncs.map((e) => ({
        id: e.id, area: e.values?.area, descrizione: e.values?.description, causa: e.values?.cause || "", azione: e.values?.action,
        chi: e.userName, quando: e.recordedAt ? ctx.clock.formatDate(tsDate(e.recordedAt)) : null,
      })),
    });
  },

  async haccp_nonconformita_prepara({ nonConformitaId }, ctx) {
    const { doc, updateTime } = await ctx.db.get(`registerEntries/${nonConformitaId}`, { meta: true });
    if (!doc || doc.registerType !== "nonconformita") throw new ctx.ToolError("NOT_FOUND", "Non conformità non trovata.");
    if (doc.values?.status !== "aperta") throw new ctx.ToolError("CONFLICT", "Questa non conformità è già chiusa.");
    return ctx.draft({
      summary: `Chiusura non conformità: ${doc.values.area} · ${doc.values.description}`,
      preview: { area: doc.values.area, descrizione: doc.values.description, azione: doc.values.action },
      writes: [{
        op: "update", path: `registerEntries/${doc.id}`, ifUpdateTime: updateTime,
        data: { values: { status: "chiusa" }, closedBy: ctx.user.name, closedAt: ctx.db.SERVER_TIME },
        fields: ["values.status", "closedBy", "closedAt"],
      }],
    });
  },

  async haccp_ricette_cerca({ testo }, ctx) {
    const [recipes, products] = await Promise.all([load.recipes(ctx.db), load.products(ctx.db)]);
    const n = normalize(testo);
    const list = recipes.filter((r) => !n || normalize(r.name).includes(n));
    return ctx.ok({
      ricette: list.slice(0, 20).map((r) => {
        const cost = recipeCost(r, products, convertQty);
        return {
          id: r.id, nome: r.name, porzioni: r.portions || 1, durataGiorni: r.shelfLifeDays || 0, conservazione: r.storage || "",
          ingredienti: normalizeIngredients(r).map((i) => ({ nome: i.name, dose: i.qty != null ? `${fmtQty(i.qty)} ${i.unit || ""}`.trim() : null, collegatoAlMagazzino: !!i.productId })),
          allergeni: recipeAllergens(r, products).all.map(allergenLabel),
          foodCost: { totale: formatEuro(cost.total), perPorzione: formatEuro(cost.perPortion), completo: cost.complete, mancanoPrezziPer: cost.missing },
        };
      }),
    });
  },

  async haccp_articoli_cerca({ testo }, ctx) {
    const [products, suppliers, lots] = await Promise.all([load.products(ctx.db), load.suppliers(ctx.db), load.lots(ctx.db)]);
    const n = normalize(testo);
    return ctx.ok({
      articoli: products.filter((p) => !n || normalize(p.name).includes(n)).slice(0, 30).map((p) => ({
        id: p.id, nome: p.name, categoria: p.category, unita: p.baseUnit,
        prezzo: p.unitCost != null ? `${formatEuro(p.unitCost)}/${p.baseUnit}` : "non indicato",
        allergeni: (p.allergens || []).map(allergenLabel), fornitore: suppliers.find((s) => s.id === p.supplierId)?.name || null,
        lottiDisponibili: lots.filter((l) => l.status === "disponibile" && (l.productId === p.id || (!l.productId && normalize(l.product) === normalize(p.name))))
          .map((l) => lotSummary(l, ctx.clock)).sort((a, b) => (a.giorniAllaScadenza ?? 9999) - (b.giorniAllaScadenza ?? 9999)),
      })),
    });
  },

  async haccp_lotti_cerca({ testo, soloDisponibili = true }, ctx) {
    const [lots, suppliers] = await Promise.all([load.lots(ctx.db), load.suppliers(ctx.db)]);
    const found = searchLots(lots, testo || "", { suppliers }).filter((l) => !soloDisponibili || l.status === "disponibile");
    const list = found.map((l) => lotSummary(l, ctx.clock, suppliers))
      .sort((a, b) => (a.giorniAllaScadenza ?? 9999) - (b.giorniAllaScadenza ?? 9999));
    return ctx.ok({ totale: list.length, lotti: list.slice(0, 30) });
  },

  async haccp_tracciabilita_leggi({ lotto }, ctx) {
    const [lots, suppliers] = await Promise.all([load.lots(ctx.db), load.suppliers(ctx.db)]);
    const lot = resolveOne(ctx, lots, lotto, { what: "lotto", name: (l) => l.code });
    const supplier = (id) => suppliers.find((s) => s.id === id)?.name || null;
    return ctx.ok({
      lotto: lotSummary(lot, ctx.clock, suppliers),
      allergeni: (lot.allergens || []).map(allergenLabel),
      aMonte: (lot.ingredients || []).map((i) => {
        const src = lots.find((l) => l.id === i.lotId);
        return { ingrediente: i.name, dose: i.qty != null ? `${fmtQty(i.qty)} ${i.unit || ""}`.trim() : null, lotto: i.lotCode || null, fornitore: src ? supplier(src.supplierId) : null, scadenza: src?.expiry || null };
      }),
      aValle: lotsUsing(lots, lot.id).map((l) => lotSummary(l, ctx.clock, suppliers)),
    });
  },

  async haccp_produzione_prepara({ ricetta, porzioni, quantita = "", lotti = [] }, ctx) {
    const { db, clock, user } = ctx;
    const [recipes, products, lots, inventory] = await Promise.all([load.recipes(db), load.products(db), load.lots(db), load.inventory(db)]);
    const recipe = resolveOne(ctx, recipes, ricetta, { what: "ricetta" });
    const portions = Number(porzioni) || recipe.portions || 1;
    if (portions <= 0) throw new ctx.ToolError("INVALID_INPUT", "Le porzioni devono essere più di zero.");
    const scaled = scaleIngredients(recipe, portions);
    const warnings = [];

    const ingredientLots = scaled.map((ing) => {
      const wanted = (lotti || []).find((x) => x?.ingrediente && (normalize(ing.name).includes(normalize(x.ingrediente)) || normalize(x.ingrediente).includes(normalize(ing.name))));
      let lot = null;
      if (wanted?.lotto) {
        lot = lots.find((l) => l.id === wanted.lotto) || lots.find((l) => normalize(l.code) === normalize(wanted.lotto));
        if (!lot) throw new ctx.ToolError("NOT_FOUND", `Lotto "${wanted.lotto}" non trovato per ${ing.name}.`, {
          candidates: candidateLots(lots, ing, clock.wall).slice(0, 8).map((l) => ({ id: l.id, nome: `${l.code} · ${l.product}` })),
        });
        if (lot.status !== "disponibile") warnings.push(`Il lotto ${lot.code} risulta ${lot.status}.`);
      } else {
        lot = candidateLots(lots, ing, clock.wall)[0] || null;
      }
      if (!lot) warnings.push(`Nessun lotto in magazzino per ${ing.name}.`);
      else {
        const s = expiryState(lot, clock.wall);
        if (s === "scaduto") warnings.push(`Il lotto ${lot.code} (${ing.name}) è SCADUTO (${isoToIt(lot.expiry)}).`);
        if (s === "in-scadenza") warnings.push(`Il lotto ${lot.code} (${ing.name}) scade il ${isoToIt(lot.expiry)}.`);
      }
      if (!ing.productId) warnings.push(`${ing.name} non è collegato al magazzino${inventory?.strictIngredients ? " (modalità rigorosa attiva: collegalo nella ricetta)" : ""}.`);
      return { ingredient: ing, lot };
    });

    const allergens = recipeAllergens(recipe, products).all;
    const cost = recipeCost({ ...recipe, ingredients: scaled, portions }, products, convertQty);
    if (!cost.complete) warnings.push(`Food cost parziale: mancano prezzi o collegamenti per ${cost.missing.join(", ")}.`);
    const lotId = db.newId();
    const p = buildProduction({
      recipe, quantity: quantita, portions, ingredientLots, allergens,
      cost: cost.complete ? Math.round(cost.total * 100) / 100 : null,
      userId: user.uid, userName: user.name, lotId, now: clock.wall, ...via(ctx),
    });
    const label = { ...p.label, producedAt: clock.now.toISOString() };
    const ingText = p.lot.ingredients.map((i) => `${i.name}${i.qty != null ? ` ${fmtQty(i.qty)} ${i.unit || ""}`.trimEnd() : ""} (${i.lotCode || "nessun lotto"})`);

    return ctx.draft({
      summary: [
        `Produzione: ${portions} porzioni di ${recipe.name}`,
        `lotto ${p.lot.code}${p.lot.expiry ? ` · scade il ${isoToIt(p.lot.expiry)}` : ""}`,
        ingText.join(", "),
        allergens.length ? `Allergeni: ${allergens.map(allergenLabel).join(", ")}` : "Nessun allergene dichiarato",
        `Food cost ${formatEuro(cost.total)}${cost.complete ? ` (${formatEuro(cost.total / portions)} a porzione)` : " (parziale)"}`,
      ].join(" · "),
      preview: { ricetta: recipe.name, porzioni: portions, lotto: p.lot.code, scadenza: p.lot.expiry, ingredienti: p.lot.ingredients, allergeni: allergens.map(allergenLabel), foodCost: cost.complete ? p.lot.cost : null },
      warnings,
      writes: [
        { op: "create", path: `lots/${lotId}`, data: { ...p.lot, ...stamps(ctx) } },
        { op: "create", path: `registerEntries/${db.newId()}`, data: { ...buildRegisterEntry(p.entry), ...stamps(ctx) } },
      ],
      result: { lotto: p.lot.code, scadenza: p.lot.expiry, etichetta: label },
    });
  },

  async haccp_lotto_prepara({ lotto, stato }, ctx) {
    const lots = await load.lots(ctx.db);
    const found = resolveOne(ctx, lots, lotto, { what: "lotto", name: (l) => l.code });
    const { doc, updateTime } = await ctx.db.get(`lots/${found.id}`, { meta: true });
    if (!doc) throw new ctx.ToolError("NOT_FOUND", "Lotto non trovato.");
    if (doc.status !== "disponibile") throw new ctx.ToolError("CONFLICT", `Il lotto ${doc.code} è già ${doc.status}.`);
    return ctx.draft({
      summary: `Lotto ${doc.code} (${doc.product}) → ${stato}`,
      preview: { lotto: doc.code, prodotto: doc.product, stato },
      writes: [{
        op: "update", path: `lots/${doc.id}`, ifUpdateTime: updateTime,
        data: { status: stato, statusBy: ctx.user.name, statusAt: ctx.db.SERVER_TIME },
        fields: ["status", "statusBy", "statusAt"],
      }],
    });
  },
};

// Valore di un campo come lo salverebbe il modulo dell'app: testo per
// numeri e testi (i campi del modulo sono stringhe), booleano per le
// spunte, id per select e fornitore.
function coerceField(ctx, field, raw, { suppliers }) {
  if (field.type === "checkbox") return raw === true || ["si", "sì", "true", "ok", "1"].includes(normalize(raw));
  if (field.type === "select") {
    const opt = field.options.find((o) => o.id === raw) || field.options.find((o) => normalize(o.label) === normalize(raw) || normalize(o.id) === normalize(raw));
    if (!opt) throw new ctx.ToolError("INVALID_INPUT", `${field.label}: scegli tra ${field.options.map((o) => o.label).join(", ")}.`);
    return opt.id;
  }
  if (field.type === "supplier") return resolveOne(ctx, suppliers.filter((s) => s.active !== false), raw, { what: "fornitore" }).id;
  if (field.type === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) throw new ctx.ToolError("INVALID_INPUT", `${field.label}: data nel formato AAAA-MM-GG.`);
    return String(raw);
  }
  if (field.type === "number") return String(raw);
  return String(raw ?? "").trim();
}

// Chi sta parlando: ruolo e nome dal documento haccpStaff/{uid}, come
// useStaffSession nell'app.
async function identify({ db, uid, email }) {
  const staff = await db.get(`haccpStaff/${uid}`);
  if (!staff?.role) return null;
  return { role: staff.role, name: staff.name || email || "" };
}

export default { manifest, handlers, identify };
