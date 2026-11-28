// Esportazione PDF flessibile per le ispezioni ASL: intervallo di date
// libero, filtro opzionale per zona/apparecchio, nessun vincolo di periodo
// (mensile, settimanale, ...) — l'inspettore chiede quello che chiede.
// Il PDF vero e proprio è generato dal browser (stampa/"Salva come PDF") su
// PrintReport.jsx, aperto in una nuova scheda: stesso meccanismo già in uso
// per il menù stampabile del progetto gemello (PrintMenu.jsx), niente
// libreria PDF aggiuntiva da mantenere.
import React, { useState, useEffect, useMemo } from "react";
import { FileDown, AlertCircle } from "lucide-react";
import { TopBar, Field, TextInput, Select, PrimaryButton, TYPE, SPACE } from "../../ui/shared";
import { useStaffSession } from "../../staff/staff-shared";
import { subscribeZones } from "../admin/zones";
import { subscribeEquipment, equipmentByZone } from "../admin/equipment";
import { fetchLogsInRange, startOfDay, endOfDay } from "../temperature/temperatureLogs";
import { fetchCleaningLogsInRange } from "../cleaning/cleaningLogs";
import { fetchEntriesInRange } from "../registers/registerEntries";
import { allRegisters } from "../../core/registers";
import { planCustomRegisters } from "../plan/plan";
import { fetchSupplierNames } from "../catalog/suppliers";
import { fetchSignatures } from "../../staff/staffProfile";
import { useLogo, DEFAULT_LOGO } from "../../ui/branding";

// Registri a modulo esportabili (registers.js, più quelli del manuale del
// locale) + le Produzioni, che usano la stessa collection con una forma
// propria (productions.js).
function reportableRegisters(customDefs) {
  return [...allRegisters(customDefs).map((r) => ({ id: r.id, label: r.label })), { id: "produzione", label: "Produzioni" }];
}

const STORAGE_KEY = "hc-report-payload";

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function defaultRange() {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 30);
  return { from: isoDate(from), to: isoDate(to) };
}

export default function Report({ onBack, planDoc = null }) {
  const customDefs = planCustomRegisters(planDoc);
  const REPORTABLE_REGISTERS = reportableRegisters(customDefs);
  const session = useStaffSession();
  const logo = useLogo(true);
  const [zones, setZones] = useState([]);
  const [equipmentList, setEquipmentList] = useState([]);
  const [{ from, to }, setRange] = useState(defaultRange);
  const [zoneId, setZoneId] = useState("all");
  const [equipmentId, setEquipmentId] = useState("all");
  const [includeTemperature, setIncludeTemperature] = useState(true);
  const [includeCleaning, setIncludeCleaning] = useState(true);
  const [excludedTypes, setExcludedTypes] = useState([]);
  const registerTypes = REPORTABLE_REGISTERS.map((r) => r.id).filter((id) => !excludedTypes.includes(id));
  const toggleRegister = (id) => setExcludedTypes((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Il PDF si genera solo con zone e apparecchi già letti: altrimenti
  // nomi, zone e range uscirebbero "—" (pulsante premuto subito).
  const [loaded, setLoaded] = useState({ zones: false, equipment: false });
  useEffect(() => subscribeZones((z) => { setZones(z); setLoaded((l) => ({ ...l, zones: true })); }, (err) => console.error("[report] Errore lettura zone:", err)), []);
  useEffect(() => subscribeEquipment((e) => { setEquipmentList(e); setLoaded((l) => ({ ...l, equipment: true })); }, (err) => console.error("[report] Errore lettura apparecchiature:", err)), []);

  const equipmentOptions = useMemo(
    () => (zoneId === "all" ? equipmentList : equipmentByZone(equipmentList, zoneId)),
    [equipmentList, zoneId]
  );

  // Cambiando zona, un'apparecchiatura selezionata di un'altra zona non ha
  // più senso come filtro: si torna a "tutte".
  useEffect(() => { setEquipmentId("all"); }, [zoneId]);

  const zoneName = (id) => zones.find((z) => z.id === id)?.name || "—";
  const equipmentName = (id) => equipmentList.find((e) => e.id === id)?.name || "—";

  const generate = async () => {
    setError("");
    if (!includeTemperature && !includeCleaning && registerTypes.length === 0) {
      setError("Scegli almeno un tipo di dato da includere.");
      return;
    }
    const fromDate = startOfDay(new Date(from));
    const toDate = endOfDay(new Date(to));
    if (fromDate > toDate) {
      setError("La data di inizio è successiva alla data di fine.");
      return;
    }

    setBusy(true);
    try {
      const zoneFilter = zoneId === "all" ? undefined : zoneId;
      const equipmentFilter = equipmentId === "all" ? undefined : equipmentId;

      const [temperatureLogsRaw, cleaningLogsRaw] = await Promise.all([
        includeTemperature ? fetchLogsInRange({ from: fromDate, to: toDate, zoneId: zoneFilter, equipmentId: equipmentFilter }) : [],
        includeCleaning ? fetchCleaningLogsInRange({ from: fromDate, to: toDate, zoneId: zoneFilter }) : [],
      ]);
      // I registri a modulo non hanno zona/apparecchio: il filtro per zona
      // vale solo per temperature e pulizie, il periodo vale per tutti.
      const registerEntries = registerTypes.length > 0
        ? await fetchEntriesInRange({ from: fromDate, to: toDate, registerTypes })
        : [];
      // Nessuna distinzione tra voci inserite a mano e generate in un
      // ambiente di demo: il PDF è quello che il cliente vedrà davvero.
      const temperatureLogs = temperatureLogsRaw;
      const cleaningLogs = cleaningLogsRaw;

      const allUserIds = [...temperatureLogs, ...cleaningLogs, ...registerEntries].map((l) => l.userId).filter(Boolean);
      const signatures = await fetchSignatures(allUserIds);

      const equipmentNames = Object.fromEntries(equipmentList.map((e) => [e.id, e.name]));
      const zoneNames = Object.fromEntries(zones.map((z) => [z.id, z.name]));

      const payload = {
        generatedAt: new Date().toISOString(),
        generatedByName: session.status === "ready" ? session.name : "",
        from, to,
        zoneLabel: zoneId === "all" ? "Tutte le zone" : zoneName(zoneId),
        equipmentLabel: equipmentId === "all" ? "Tutte le apparecchiature" : equipmentName(equipmentId),
        temperatureLogs: includeTemperature ? temperatureLogs.map((l) => ({ ...l, equipmentName: equipmentNames[l.equipmentId] || "—", zoneName: zoneNames[l.zoneId] || "—" })) : null,
        cleaningLogs: includeCleaning ? cleaningLogs.map((l) => ({ ...l, zoneName: zoneNames[l.zoneId] || "—" })) : null,
        registerTypes,
        registerEntries,
        customRegisters: customDefs,
        suppliers: await fetchSupplierNames(registerEntries),
        signatures,
        // Logo del locale e range degli apparecchi per l'intestazione e la
        // griglia delle temperature (PrintReport.jsx).
        logo: logo === DEFAULT_LOGO ? null : logo,
        equipment: equipmentList.map(({ id, name, tMin, tMax }) => ({ id, name, tMin, tMax })),
      };

      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      window.open("/?print=1", "_blank");
    } catch (err) {
      console.error("[report] Errore generazione report:", err);
      setError("Generazione del report non riuscita. Riprova.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hc-root">
      <TopBar title="Esporta report" onBack={onBack} />
      <div style={{ maxWidth: 480, margin: "0 auto", padding: SPACE.lg }}>
        <div className="hc-card" style={{ padding: SPACE.lg }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: SPACE.md }}>
            <Field label="Dal">
              <TextInput type="date" value={from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
            </Field>
            <Field label="Al">
              <TextInput type="date" value={to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
            </Field>
            <Field label="Zona">
              <Select value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
                <option value="all">Tutte le zone</option>
                {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </Select>
            </Field>
            <Field label="Apparecchio">
              <Select value={equipmentId} onChange={(e) => setEquipmentId(e.target.value)} disabled={equipmentOptions.length === 0}>
                <option value="all">Tutte</option>
                {equipmentOptions.map((eq) => <option key={eq.id} value={eq.id}>{eq.name}</option>)}
              </Select>
            </Field>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: SPACE.xs, margin: `${SPACE.md}px 0 ${SPACE.lg}px` }}>
            <label style={{ display: "flex", alignItems: "center", gap: SPACE.sm, fontSize: TYPE.body, cursor: "pointer" }}>
              <input type="checkbox" checked={includeTemperature} onChange={(e) => setIncludeTemperature(e.target.checked)} />
              Registro temperature
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: SPACE.sm, fontSize: TYPE.body, cursor: "pointer" }}>
              <input type="checkbox" checked={includeCleaning} onChange={(e) => setIncludeCleaning(e.target.checked)} />
              Piano di pulizia
            </label>
            <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", margin: `${SPACE.sm}px 0 2px` }}>
              Altri registri
            </div>
            {REPORTABLE_REGISTERS.map((r) => (
              <label key={r.id} style={{ display: "flex", alignItems: "center", gap: SPACE.sm, fontSize: TYPE.body, cursor: "pointer", minHeight: 32 }}>
                <input type="checkbox" checked={registerTypes.includes(r.id)} onChange={() => toggleRegister(r.id)} />
                {r.label}
              </label>
            ))}
          </div>

          {error && (
            <div style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--danger)", fontSize: TYPE.small, marginBottom: SPACE.md }}>
              <AlertCircle size={14} /> {error}
            </div>
          )}

          <PrimaryButton onClick={generate} disabled={busy || !loaded.zones || !loaded.equipment} style={{ width: "100%", justifyContent: "center" }}>
            <FileDown size={16} /> {busy ? "Generazione…" : "Genera PDF"}
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}
