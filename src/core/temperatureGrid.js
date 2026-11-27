// Griglia del registro temperature per il report: una riga per giorno e
// per apparecchio, una colonna per orario di controllo (10, 13, 18, 21).
// Ogni lettura va nella colonna più vicina all'ora in cui è stata presa
// (ora locale); se due letture cadono nella stessa colonna compaiono
// entrambe, in ordine. Logica pura: la usa PrintReport.jsx ed è provata
// senza browser in tests/report-grid.spec.js.

export const REPORT_HOURS = [10, 13, 18, 21];

export function columnForTime(date, hours = REPORT_HOURS) {
  const minutes = date.getHours() * 60 + date.getMinutes();
  let best = 0;
  for (let i = 1; i < hours.length; i++) {
    if (Math.abs(hours[i] * 60 - minutes) < Math.abs(hours[best] * 60 - minutes)) best = i;
  }
  return best;
}

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// logs: [{ ...lettura, at: Date (ora di rilevazione), equipmentName, zoneName }]
// → [{ day: "AAAA-MM-GG", date: Date, equipmentId, equipmentName, zoneName,
//      range: {min,max}|null, cells: [[lettura…] per ogni colonna] }]
// in ordine di giorno, poi zona, poi apparecchio.
export function buildTemperatureGrid(logs, { hours = REPORT_HOURS, equipment = [] } = {}) {
  const rows = new Map();
  for (const log of logs) {
    if (!log.at) continue;
    const day = dayKey(log.at);
    const key = `${day}|${log.equipmentId}`;
    if (!rows.has(key)) {
      const eq = equipment.find((e) => e.id === log.equipmentId);
      rows.set(key, {
        day, date: new Date(log.at.getFullYear(), log.at.getMonth(), log.at.getDate()),
        equipmentId: log.equipmentId, equipmentName: log.equipmentName || eq?.name || "—", zoneName: log.zoneName || "",
        range: eq && eq.tMin != null && eq.tMax != null ? { min: eq.tMin, max: eq.tMax } : null,
        cells: hours.map(() => []),
      });
    }
    rows.get(key).cells[columnForTime(log.at, hours)].push(log);
  }
  for (const row of rows.values()) for (const cell of row.cells) cell.sort((a, b) => a.at - b.at);
  return [...rows.values()].sort((a, b) =>
    a.day.localeCompare(b.day) || a.zoneName.localeCompare(b.zoneName, "it") || a.equipmentName.localeCompare(b.equipmentName, "it"));
}
