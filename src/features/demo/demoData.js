// Generatore di dati demo per il registro temperature e il piano di
// pulizia: letture e completamenti casuali ma plausibili (temperature
// sempre dentro il range di ogni apparecchio, addensate verso il centro;
// pulizie distribuite secondo la frequenza di ogni mansione), per popolare
// l'app in un ambiente di demo da presentare al cliente.
//
// Disponibile solo in ambiente di demo (DEMO_TOOLS in env.js). Lì le voci
// generate sono identiche a quelle inserite a mano in ogni schermata e nei
// PDF: il cliente vede esattamente l'app finale. L'unica differenza è
// interna, `source: "demo"`, che serve solo a rimuoverle in blocco con
// `deleteAllDemoData` e non viene mai mostrata. L'autore resta chi genera i
// dati (uid/nome dell'admin collegato).
import {
  doc, getDocs, query, where, writeBatch, Timestamp,
} from "firebase/firestore";
import { db } from "../../firebase/firebase-db";
import { toDate } from "../../ui/shared";
import { isOutOfRange } from "../admin/equipment";
import {
  temperatureLogsRef, fetchLogsInRange, TIME_SLOTS, startOfDay, endOfDay,
} from "../temperature/temperatureLogs";
import { cleaningLogsRef, fetchCleaningLogsInRange } from "../cleaning/cleaningLogs";
import { columnForLog } from "../../core/temperatureGrid.js";

export const DEMO_SOURCE = "demo";

const CORRECTIVE_NOTES = [
  "Prodotto spostato in cella di riserva, tecnico avvisato.",
  "Sportello richiuso correttamente, valore ricontrollato dopo 30 minuti.",
  "Termostato regolato, temperatura sotto osservazione.",
  "Guarnizione dello sportello verificata, manutentore contattato.",
  "Carico ridotto per favorire la circolazione dell'aria fredda.",
];

// Ogni lettura demo è presa entro mezz'ora dall'orario della sua fascia
// (Ore 10/13/18/21, le colonne del report), così ogni casella della scheda
// è piena. Le pulizie in orario di lavoro.
const SLOT_SPREAD_MINUTES = 30;
const WORK_HOURS = [8, 20];

function randomInt(min, maxExclusive) {
  return Math.floor(Math.random() * (maxExclusive - min)) + min;
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function roundToOneDecimal(n) {
  return Math.round(n * 10) / 10;
}

// Distribuzione triangolare (media di due uniformi) invece di una uniforme
// pura: i valori si addensano verso il centro del range, come farebbe un
// frigorifero che lavora bene, invece di saltare tra i due estremi. Sempre
// DENTRO il range dell'apparecchio (estremi compresi), salvo che si chieda
// esplicitamente qualche fuori range per mostrare le azioni correttive.
const OUT_OF_RANGE_CHANCE = 0.08;
export function randomTemperatureValue(equipment, { includeOutOfRange = false } = {}) {
  const { tMin, tMax } = equipment;
  if (includeOutOfRange && Math.random() < OUT_OF_RANGE_CHANCE) {
    const deviation = 0.3 + Math.random() * 1.7;
    return roundToOneDecimal(Math.random() < 0.5 ? tMin - deviation : tMax + deviation);
  }
  const t = (Math.random() + Math.random()) / 2;
  // L'arrotondamento a un decimale non deve mai portare fuori dagli estremi.
  return Math.min(tMax, Math.max(tMin, roundToOneDecimal(tMin + (tMax - tMin) * t)));
}

function dateAtHour(day, hour, minute) {
  const d = new Date(day);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function randomTimeNear(day, hour) {
  const d = dateAtHour(day, hour, 0);
  d.setMinutes(randomInt(-SLOT_SPREAD_MINUTES, SLOT_SPREAD_MINUTES + 1));
  return d;
}

function randomTimeInRange(day, [startHour, endHour]) {
  return dateAtHour(day, randomInt(startHour, endHour), randomInt(0, 60));
}

function dayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Settimana ISO (lunedì-domenica), sufficiente qui solo per raggruppare
// giorni vicini — non serve la numerazione ISO esatta, basta una chiave
// stabile e unica per settimana solare.
function weekKey(d) {
  const monday = new Date(d);
  const diffToMonday = (monday.getDay() + 6) % 7;
  monday.setDate(monday.getDate() - diffToMonday);
  return dayKey(monday);
}

function monthKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function listDays(from, to) {
  const days = [];
  const cursor = startOfDay(from);
  const last = startOfDay(to);
  while (cursor <= last) {
    days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function groupBy(list, keyFn) {
  const map = new Map();
  for (const item of list) {
    const k = keyFn(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return map;
}

// Firestore limita un batch a 500 operazioni: si scrive a blocchi invece che
// in un'unica chiamata, così anche una generazione su un mese intero con
// molte apparecchiature/mansioni non supera il limite.
const BATCH_SIZE = 400;
async function commitInChunks(ops) {
  for (let i = 0; i < ops.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + BATCH_SIZE)) {
      if (op.type === "delete") batch.delete(op.ref);
      else batch.set(op.ref, op.data);
    }
    await batch.commit();
  }
}

function dateRangeForDays(days) {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - (days - 1));
  return { from: startOfDay(from), to: endOfDay(to) };
}

// Genera le letture di temperatura mancanti per ogni apparecchio, fascia
// (colonna del report) e giorno dell'intervallo richiesto: una per casella,
// così la scheda è completa. Non riempie mai una casella che ha già una
// lettura (demo o reale, anche con le fasce di prima), e non genera letture
// nel futuro (la fascia delle 21 di oggi non esiste ancora alle 15:00).
export async function generateDemoTemperatureLogs({ equipmentList, days, userId, userName, includeOutOfRange = false }) {
  const { from, to } = dateRangeForDays(days);
  const existing = await fetchLogsInRange({ from, to });
  const existingKeys = new Set(
    existing.map((l) => {
      const at = toDate(l.recordedAt || l.createdAt) || new Date(0);
      return `${l.equipmentId}|${columnForLog(l, at)}|${dayKey(at)}`;
    })
  );

  const now = new Date();
  const ops = [];
  let skipped = 0;
  for (const day of listDays(from, to)) {
    for (const equipment of equipmentList) {
      for (const slot of TIME_SLOTS) {
        const key = `${equipment.id}|${columnForLog({ slot: slot.id })}|${dayKey(day)}`;
        if (existingKeys.has(key)) { skipped += 1; continue; }
        const createdAt = randomTimeNear(day, slot.hour);
        if (createdAt > now) continue;
        const value = randomTemperatureValue(equipment, { includeOutOfRange });
        const outOfRange = isOutOfRange(value, equipment);
        existingKeys.add(key);
        ops.push({
          type: "set",
          ref: doc(temperatureLogsRef()),
          data: {
            equipmentId: equipment.id,
            zoneId: equipment.zoneId,
            value,
            slot: slot.id,
            source: DEMO_SOURCE,
            outOfRange,
            correctiveNote: outOfRange ? pick(CORRECTIVE_NOTES) : null,
            userId,
            userName,
            recordedAt: Timestamp.fromDate(createdAt),
            createdAt: Timestamp.fromDate(createdAt),
          },
        });
      }
    }
  }
  await commitInChunks(ops);
  return { created: ops.length, skipped };
}

// Genera i completamenti pulizie mancanti secondo la frequenza di ogni
// mansione: uno al giorno per le giornaliere (nessun giorno saltato: un
// buco nella demo sembra un dato perso), uno per settimana/mese per le
// altre.
export async function generateDemoCleaningLogs({ tasks, days, userId, userName }) {
  const { from, to } = dateRangeForDays(days);
  const existing = await fetchCleaningLogsInRange({ from, to });
  const existingByTask = groupBy(existing, (l) => l.taskId);

  const now = new Date();
  const allDays = listDays(from, to);
  const ops = [];

  for (const task of tasks) {
    const doneDates = (existingByTask.get(task.id) || []).map((l) => toDate(l.recordedAt || l.createdAt)).filter(Boolean);

    if (task.frequency === "settimanale" || task.frequency === "mensile") {
      const keyFn = task.frequency === "settimanale" ? weekKey : monthKey;
      const doneKeys = new Set(doneDates.map(keyFn));
      const groups = groupBy(allDays, keyFn);
      for (const daysInGroup of groups.values()) {
        const key = keyFn(daysInGroup[0]);
        if (doneKeys.has(key)) continue;
        const createdAt = randomTimeInRange(pick(daysInGroup), WORK_HOURS);
        if (createdAt > now) continue;
        ops.push(makeCleaningOp(task, createdAt, userId, userName));
      }
    } else {
      // giornaliera (o una frequenza futura non ancora prevista): un
      // completamento ogni giorno che non ne ha già uno.
      const doneDayKeys = new Set(doneDates.map(dayKey));
      for (const day of allDays) {
        if (doneDayKeys.has(dayKey(day))) continue;
        const createdAt = randomTimeInRange(day, WORK_HOURS);
        if (createdAt > now) continue;
        ops.push(makeCleaningOp(task, createdAt, userId, userName));
      }
    }
  }

  await commitInChunks(ops);
  return { created: ops.length };
}

function makeCleaningOp(task, createdAt, userId, userName) {
  return {
    type: "set",
    ref: doc(cleaningLogsRef()),
    data: {
      taskId: task.id,
      taskName: task.name,
      zoneId: task.zoneId,
      source: DEMO_SOURCE,
      userId,
      userName,
      recordedAt: Timestamp.fromDate(createdAt),
      createdAt: Timestamp.fromDate(createdAt),
    },
  };
}

// Rimuove tutte le voci demo (qualunque data), sia dal registro temperature
// che dal piano di pulizia — l'opposto delle due funzioni sopra, per non
// lasciare dati fittizi accumulati oltre la demo/il test che li ha creati.
export async function deleteAllDemoData() {
  const [tempSnap, cleanSnap] = await Promise.all([
    getDocs(query(temperatureLogsRef(), where("source", "==", DEMO_SOURCE))),
    getDocs(query(cleaningLogsRef(), where("source", "==", DEMO_SOURCE))),
  ]);
  const ops = [
    ...tempSnap.docs.map((d) => ({ type: "delete", ref: d.ref })),
    ...cleanSnap.docs.map((d) => ({ type: "delete", ref: d.ref })),
  ];
  await commitInChunks(ops);
  return { deleted: ops.length };
}
