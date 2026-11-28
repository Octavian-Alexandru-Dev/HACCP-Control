// Anagrafica: zone, apparecchiature e mansioni di pulizia. Solo l'admin ci
// arriva (vedi StaffHome.jsx), ma le regole Firestore non impongono questo
// confine (§ firestore.rules) — è la UI a farlo, come nel resto del progetto.
import React, { useState, useEffect, useRef } from "react";
import LogoPanel from "../settings/LogoPanel.jsx";
import { normalize } from "../../core/lotLogic.js";
import { Plus, Trash2, Snowflake, Pencil, X, Check, SprayCan, Truck, Download, Upload, BookText, FileJson, AlertTriangle } from "lucide-react";
import {
  TopBar, Field, TextInput, Select, PrimaryButton, SecondaryButton, IconButton, EmptyState, ErrorLine, TYPE, SPACE,
} from "../../ui/shared";
import { subscribeZones, createZone, renameZone, deleteZone } from "./zones";
import {
  subscribeEquipment, createEquipment, updateEquipment, setEquipmentActive, deleteEquipment, equipmentByZone,
} from "./equipment";
import {
  subscribeCleaningTasks, createCleaningTask, updateCleaningTask, setCleaningTaskActive, deleteCleaningTask, FREQUENCIES,
} from "../cleaning/cleaningTasks";
import { subscribeSuppliers, createSupplier, updateSupplier, deleteSupplier } from "../catalog/suppliers";
import { subscribeModules, setModuleEnabled, isModuleEnabled } from "../settings/settings";
import { REGISTERS, PLANS } from "../../core/registers";
import { buildBackup, downloadJson } from "../settings/backup";
import { parsePlanText, previewPlanImport, importPlan, removePlan } from "../plan/plan";
import examplePlan from "../../../docs/esempio-piano-haccp.json";
import { useStaffSession } from "../../staff/staff-shared";

function ZoneRow({ zone, equipmentCount, onRename, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(zone.name);

  const save = () => {
    const trimmed = name.trim();
    if (trimmed && trimmed !== zone.name) onRename(trimmed);
    setEditing(false);
  };

  return (
    <div className="hc-row" style={{ display: "flex", alignItems: "center", gap: SPACE.sm, padding: "10px 12px", borderRadius: 6 }}>
      {editing ? (
        <>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} autoFocus style={{ flex: 1 }} />
          <IconButton onClick={save} aria-label="Salva"><Check size={15} /></IconButton>
          <IconButton onClick={() => { setName(zone.name); setEditing(false); }} aria-label="Annulla"><X size={15} /></IconButton>
        </>
      ) : (
        <>
          <span style={{ flex: 1, fontSize: TYPE.body, fontWeight: 600 }}>{zone.name}</span>
          <span style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>
            {equipmentCount} {equipmentCount === 1 ? "apparecchio" : "apparecchi"}
          </span>
          <IconButton onClick={() => setEditing(true)} aria-label="Rinomina zona"><Pencil size={14} /></IconButton>
          <IconButton
            onClick={() => { if (equipmentCount === 0) onDelete(); }}
            disabled={equipmentCount > 0}
            aria-label="Elimina zona"
            title={equipmentCount > 0 ? "Sposta prima gli apparecchi di questa zona" : "Elimina zona"}
          >
            <Trash2 size={14} />
          </IconButton>
        </>
      )}
    </div>
  );
}

export function ZonesPanel({ zones, equipmentList }) {
  const [newZoneName, setNewZoneName] = useState("");

  const addZone = (e) => {
    e.preventDefault();
    const trimmed = newZoneName.trim();
    if (!trimmed) return;
    const maxOrder = zones.reduce((max, z) => Math.max(max, z.order ?? 0), -1);
    createZone({ name: trimmed, order: maxOrder + 1 }).catch((err) => console.error("[anagrafica] Salvataggio non riuscito:", err));
    setNewZoneName("");
  };

  return (
    <div className="hc-card" style={{ padding: SPACE.lg }}>
      <div className="hc-display" style={{ fontSize: TYPE.lead + 1, marginBottom: SPACE.md }}>Zone</div>
      {zones.length === 0 ? (
        <EmptyState title="Nessuna zona configurata" message="Aggiungine una qui sotto per iniziare (es. Cucina, Bar, Magazzino)." />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 2, marginBottom: SPACE.lg }}>
          {zones.map((zone) => (
            <ZoneRow
              key={zone.id}
              zone={zone}
              equipmentCount={equipmentByZone(equipmentList, zone.id).length}
              onRename={(name) => renameZone(zone.id, name)}
              onDelete={() => { if (window.confirm(`Eliminare il locale "${zone.name}"?`)) deleteZone(zone.id); }}
            />
          ))}
        </div>
      )}
      <form onSubmit={addZone} style={{ display: "flex", gap: SPACE.sm }}>
        <TextInput
          value={newZoneName}
          onChange={(e) => setNewZoneName(e.target.value)}
          placeholder="Nome nuova zona (es. Pizzeria)"
          style={{ flex: 1 }}
        />
        <PrimaryButton type="submit"><Plus size={15} /> Aggiungi</PrimaryButton>
      </form>
    </div>
  );
}

const EMPTY_EQUIPMENT_FORM = { name: "", zoneId: "", tMin: "", tMax: "" };

// Nomi distinti: sul registro e nel report ogni lettura si riconosce dal
// nome dell'apparecchio (due "Freezer" in cucina diventano "Freezer 1
// cucina" e "Freezer 2 cucina").
function EquipmentForm({ zones, initial, onSubmit, onCancel, otherNames = [] }) {
  const [form, setForm] = useState(initial || EMPTY_EQUIPMENT_FORM);
  const [error, setError] = useState("");

  const submit = (e) => {
    e.preventDefault();
    const tMin = parseFloat(String(form.tMin).replace(",", "."));
    const tMax = parseFloat(String(form.tMax).replace(",", "."));
    if (!form.name.trim() || !form.zoneId || !Number.isFinite(tMin) || !Number.isFinite(tMax) || tMin > tMax) return;
    if (otherNames.some((n) => normalize(n) === normalize(form.name))) {
      setError(`Esiste già un apparecchio chiamato "${form.name.trim()}": dagli un nome distinto (es. "${form.name.trim()} 2").`);
      return;
    }
    onSubmit({ name: form.name.trim(), zoneId: form.zoneId, tMin, tMax });
  };

  return (
    <form onSubmit={submit} className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.lg }}>
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: SPACE.md }}>
        <Field label="Nome apparecchio">
          <TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Frigo carni" autoFocus />
        </Field>
        <Field label="Zona">
          <Select value={form.zoneId} onChange={(e) => setForm({ ...form, zoneId: e.target.value })}>
            <option value="">Scegli…</option>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </Select>
        </Field>
        <Field label="Temperatura minima (°C)">
          <TextInput inputMode="decimal" value={form.tMin} onChange={(e) => setForm({ ...form, tMin: e.target.value })} placeholder="0" />
        </Field>
        <Field label="Temperatura massima (°C)">
          <TextInput inputMode="decimal" value={form.tMax} onChange={(e) => setForm({ ...form, tMax: e.target.value })} placeholder="4" />
        </Field>
      </div>
      <ErrorLine>{error}</ErrorLine>
      <div style={{ display: "flex", gap: SPACE.sm }}>
        <PrimaryButton type="submit">Salva</PrimaryButton>
        {onCancel && <SecondaryButton type="button" onClick={onCancel}>Annulla</SecondaryButton>}
      </div>
    </form>
  );
}

function EquipmentRow({ equipment, zoneName, onEdit, onToggleActive, onDelete }) {
  return (
    <div className="hc-row" style={{ display: "flex", alignItems: "center", gap: SPACE.sm, padding: "10px 12px", borderRadius: 6, opacity: equipment.active === false ? 0.55 : 1 }}>
      <Snowflake size={16} color="var(--accent)" style={{ flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: TYPE.body, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{equipment.name}</div>
        <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>
          {zoneName} · {equipment.tMin}° / {equipment.tMax}°C{equipment.active === false ? " · disattivato" : ""}
        </div>
      </div>
      <IconButton onClick={onEdit} aria-label={`Modifica ${equipment.name}`}><Pencil size={14} /></IconButton>
      <SecondaryButton onClick={onToggleActive} style={{ padding: "6px 10px", fontSize: TYPE.small }}>
        {equipment.active === false ? "Riattiva" : "Disattiva"}
      </SecondaryButton>
      <IconButton onClick={onDelete} aria-label={`Elimina ${equipment.name}`}><Trash2 size={14} /></IconButton>
    </div>
  );
}

export function EquipmentPanel({ zones, equipmentList }) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const zoneName = (zoneId) => zones.find((z) => z.id === zoneId)?.name || "Zona eliminata";

  return (
    <div className="hc-card" style={{ padding: SPACE.lg }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: SPACE.md }}>
        <span className="hc-display" style={{ fontSize: TYPE.lead + 1 }}>Apparecchiature</span>
        {!adding && zones.length > 0 && (
          <SecondaryButton onClick={() => setAdding(true)}><Plus size={15} /> Nuovo</SecondaryButton>
        )}
      </div>

      {zones.length === 0 && <EmptyState title="Crea prima una zona" message="Serve almeno una zona per poter aggiungere un apparecchio." />}

      {adding && (
        <EquipmentForm
          zones={zones}
          otherNames={equipmentList.map((e) => e.name)}
          onSubmit={(values) => { createEquipment(values).catch((err) => console.error("[anagrafica] Salvataggio non riuscito:", err)); setAdding(false); }}
          onCancel={() => setAdding(false)}
        />
      )}

      {equipmentList.length === 0 && !adding ? (
        zones.length > 0 && <EmptyState title="Nessun apparecchio ancora" message="Aggiungine uno per iniziare a registrare le temperature." />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {equipmentList.map((equipment) => (
            editingId === equipment.id ? (
              <EquipmentForm
                key={equipment.id}
                zones={zones}
                otherNames={equipmentList.filter((e) => e.id !== equipment.id).map((e) => e.name)}
                initial={{ name: equipment.name, zoneId: equipment.zoneId, tMin: String(equipment.tMin), tMax: String(equipment.tMax) }}
                onSubmit={(values) => { updateEquipment(equipment.id, values).catch((err) => console.error("[anagrafica] Salvataggio non riuscito:", err)); setEditingId(null); }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <EquipmentRow
                key={equipment.id}
                equipment={equipment}
                zoneName={zoneName(equipment.zoneId)}
                onEdit={() => setEditingId(equipment.id)}
                onToggleActive={() => setEquipmentActive(equipment.id, equipment.active === false)}
                onDelete={() => {
                  // Le letture già registrate restano nei report; per tenerlo
                  // nello storico senza più rilevarlo c'è "Disattiva".
                  if (window.confirm(`Eliminare "${equipment.name}"? Le letture già registrate restano. Per smettere solo di rilevarlo usa "Disattiva".`)) deleteEquipment(equipment.id);
                }}
              />
            )
          ))}
        </div>
      )}
    </div>
  );
}

const EMPTY_TASK_FORM = { name: "", zoneId: "", frequency: "giornaliera", product: "", dwellTime: "", ppe: "" };

function CleaningTaskForm({ zones, initial, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial || EMPTY_TASK_FORM);

  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.zoneId) return;
    onSubmit(form);
  };

  return (
    <form onSubmit={submit} className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.lg }}>
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: SPACE.md }}>
        <Field label="Nome mansione">
          <TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Sanificazione banco lavoro" autoFocus />
        </Field>
        <Field label="Zona">
          <Select value={form.zoneId} onChange={(e) => setForm({ ...form, zoneId: e.target.value })}>
            <option value="">Scegli…</option>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </Select>
        </Field>
        <Field label="Frequenza">
          <Select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })}>
            {FREQUENCIES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </Select>
        </Field>
        <Field label="Prodotto">
          <TextInput value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })} placeholder="Sgrassante alcalino" />
        </Field>
        <Field label="Tempo di posa">
          <TextInput value={form.dwellTime} onChange={(e) => setForm({ ...form, dwellTime: e.target.value })} placeholder="5 minuti" />
        </Field>
        <Field label="DPI richiesti">
          <TextInput value={form.ppe} onChange={(e) => setForm({ ...form, ppe: e.target.value })} placeholder="Guanti, occhiali" />
        </Field>
      </div>
      <div style={{ display: "flex", gap: SPACE.sm }}>
        <PrimaryButton type="submit">Salva</PrimaryButton>
        {onCancel && <SecondaryButton type="button" onClick={onCancel}>Annulla</SecondaryButton>}
      </div>
    </form>
  );
}

function CleaningTaskRow({ task, zoneName, onEdit, onToggleActive, onDelete }) {
  return (
    <div className="hc-row" style={{ display: "flex", alignItems: "center", gap: SPACE.sm, padding: "10px 12px", borderRadius: 6, opacity: task.active === false ? 0.55 : 1 }}>
      <SprayCan size={16} color="var(--accent)" style={{ flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: TYPE.body, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{task.name}</div>
        <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>
          {zoneName} · {FREQUENCIES.find((f) => f.id === task.frequency)?.label || task.frequency}
          {task.active === false ? " · disattivata" : ""}
        </div>
      </div>
      <IconButton onClick={onEdit} aria-label="Modifica"><Pencil size={14} /></IconButton>
      <SecondaryButton onClick={onToggleActive} style={{ padding: "6px 10px", fontSize: TYPE.small }}>
        {task.active === false ? "Riattiva" : "Disattiva"}
      </SecondaryButton>
      <IconButton onClick={onDelete} aria-label="Elimina mansione"><Trash2 size={14} /></IconButton>
    </div>
  );
}

function CleaningTasksPanel({ zones, tasks }) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const zoneName = (zoneId) => zones.find((z) => z.id === zoneId)?.name || "Zona eliminata";

  return (
    <div className="hc-card" style={{ padding: SPACE.lg }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: SPACE.md }}>
        <span className="hc-display" style={{ fontSize: TYPE.lead + 1 }}>Piano di pulizia</span>
        {!adding && zones.length > 0 && (
          <SecondaryButton onClick={() => setAdding(true)}><Plus size={15} /> Nuova mansione</SecondaryButton>
        )}
      </div>

      {zones.length === 0 && <EmptyState title="Crea prima una zona" message="Serve almeno una zona per poter aggiungere una mansione." />}

      {adding && (
        <CleaningTaskForm
          zones={zones}
          onSubmit={(values) => { createCleaningTask(values).catch((err) => console.error("[anagrafica] Salvataggio non riuscito:", err)); setAdding(false); }}
          onCancel={() => setAdding(false)}
        />
      )}

      {tasks.length === 0 && !adding ? (
        zones.length > 0 && <EmptyState title="Nessuna mansione ancora" message="Aggiungine una: comparirà nell'assistente pulizie per il personale." />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {tasks.map((task) => (
            editingId === task.id ? (
              <CleaningTaskForm
                key={task.id}
                zones={zones}
                initial={task}
                onSubmit={(values) => { updateCleaningTask(task.id, values).catch((err) => console.error("[anagrafica] Salvataggio non riuscito:", err)); setEditingId(null); }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <CleaningTaskRow
                key={task.id}
                task={task}
                zoneName={zoneName(task.zoneId)}
                onEdit={() => setEditingId(task.id)}
                onToggleActive={() => setCleaningTaskActive(task.id, task.active === false)}
                onDelete={() => deleteCleaningTask(task.id)}
              />
            )
          ))}
        </div>
      )}
    </div>
  );
}

const EMPTY_SUPPLIER_FORM = { name: "", vat: "", phone: "", email: "", products: "" };

function SupplierForm({ initial, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial || EMPTY_SUPPLIER_FORM);
  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    onSubmit(form);
  };
  return (
    <form onSubmit={submit} className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.lg }} aria-label="Fornitore">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", columnGap: SPACE.md }}>
        <Field label="Ragione sociale">
          <TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Caseificio Aspromonte" autoFocus />
        </Field>
        <Field label="Partita IVA">
          <TextInput value={form.vat} onChange={(e) => setForm({ ...form, vat: e.target.value })} />
        </Field>
        <Field label="Telefono">
          <TextInput value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
        <Field label="Email">
          <TextInput type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Prodotti forniti">
          <TextInput value={form.products} onChange={(e) => setForm({ ...form, products: e.target.value })} placeholder="Latticini" />
        </Field>
      </div>
      <div style={{ display: "flex", gap: SPACE.sm }}>
        <PrimaryButton type="submit">Salva</PrimaryButton>
        {onCancel && <SecondaryButton type="button" onClick={onCancel}>Annulla</SecondaryButton>}
      </div>
    </form>
  );
}

function SuppliersPanel({ suppliers }) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  return (
    <div className="hc-card" style={{ padding: SPACE.lg }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: SPACE.md }}>
        <span className="hc-display" style={{ fontSize: TYPE.lead + 1 }}>Fornitori</span>
        {!adding && <SecondaryButton onClick={() => setAdding(true)}><Plus size={15} /> Nuovo fornitore</SecondaryButton>}
      </div>
      {adding && <SupplierForm onSubmit={(v) => { createSupplier(v).catch((err) => console.error("[anagrafica] Salvataggio non riuscito:", err)); setAdding(false); }} onCancel={() => setAdding(false)} />}
      {suppliers.length === 0 && !adding ? (
        <EmptyState title="Nessun fornitore" message="Servono per l'Accettazione merce e la tracciabilità dei lotti." />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {suppliers.map((s) => (
            editingId === s.id ? (
              <SupplierForm key={s.id} initial={{ ...EMPTY_SUPPLIER_FORM, ...s }} onSubmit={(v) => {
                updateSupplier(s.id, { name: v.name.trim(), vat: v.vat, phone: v.phone, email: v.email, products: v.products }).catch((err) => console.error("[anagrafica] Salvataggio non riuscito:", err));
                setEditingId(null);
              }} onCancel={() => setEditingId(null)} />
            ) : (
              <div key={s.id} className="hc-row" style={{ display: "flex", alignItems: "center", gap: SPACE.sm, padding: "10px 12px", borderRadius: 6 }}>
                <Truck size={16} color="var(--accent)" style={{ flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: TYPE.body, fontWeight: 600 }}>{s.name}</div>
                  <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>
                    {[s.products, s.vat && `P.IVA ${s.vat}`, s.phone, s.email].filter(Boolean).join(" · ") || "—"}
                  </div>
                </div>
                <IconButton onClick={() => setEditingId(s.id)} aria-label={`Modifica ${s.name}`}><Pencil size={14} /></IconButton>
                <IconButton onClick={() => { if (window.confirm(`Eliminare il fornitore "${s.name}"?`)) deleteSupplier(s.id); }} aria-label={`Elimina ${s.name}`}><Trash2 size={14} /></IconButton>
              </div>
            )
          ))}
        </div>
      )}
    </div>
  );
}

// Moduli attivi: quali registri compaiono nella dashboard. Raggruppati per
// piano (Base/Pro) così si vede subito cosa include ciascuno.
function ModulesPanel({ modules: remote }) {
  // Stato locale ottimistico: la spunta cambia subito al tocco, senza
  // aspettare il giro dal server (né restare bloccata se si è offline).
  const [local, setLocal] = useState({});
  const loaded = remote !== null;
  const modules = { ...(remote || {}), ...local };
  const toggle = (id, enabled) => {
    setLocal((m) => ({ ...m, [id]: enabled }));
    setModuleEnabled(id, enabled).catch((err) => console.error("[admin] Salvataggio moduli non riuscito:", err));
  };
  return (
    <div className="hc-card" style={{ padding: SPACE.lg }}>
      <div className="hc-display" style={{ fontSize: TYPE.lead + 1, marginBottom: SPACE.xs }}>Moduli attivi</div>
      <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md }}>
        Nascondi i registri che il locale non usa. Le voci già registrate restano nei report.
      </div>
      {Object.values(PLANS).map((plan) => (
        <div key={plan.id} style={{ marginBottom: SPACE.md }}>
          <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 4 }}>Piano {plan.label}</div>
          {REGISTERS.filter((r) => r.plan === plan.id).map((r) => (
            <label key={r.id} className="hc-row" style={{ display: "flex", alignItems: "center", gap: SPACE.sm, minHeight: 44, padding: "0 8px", borderRadius: 6, cursor: "pointer", fontSize: TYPE.body }}>
              <input type="checkbox" disabled={!loaded} checked={isModuleEnabled(modules, r.id)} onChange={(e) => toggle(r.id, e.target.checked)} style={{ width: 20, height: 20 }} />
              <span style={{ flex: 1 }}>{r.label}</span>
              <span style={{ fontSize: TYPE.tiny, color: "var(--ink-soft)" }}>{isModuleEnabled(modules, r.id) ? "Attivo" : "Nascosto"}</span>
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}

function BackupPanel() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    setBusy(true);
    setError("");
    try {
      const data = await buildBackup();
      downloadJson(data, `haccp-backup-${new Date().toISOString().slice(0, 10)}.json`);
    } catch (err) {
      console.error("[admin] Backup non riuscito:", err);
      setError("Backup non riuscito. Riprova.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="hc-card" style={{ padding: SPACE.lg }}>
      <div className="hc-display" style={{ fontSize: TYPE.lead + 1, marginBottom: SPACE.xs }}>Backup</div>
      <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md }}>
        I dati sono già salvati in cloud. Qui scarichi una copia completa in JSON da archiviare o dare al consulente.
      </div>
      <SecondaryButton onClick={run} disabled={busy}><Download size={15} /> {busy ? "Preparazione…" : "Scarica backup completo"}</SecondaryButton>
      {error && <div role="alert" style={{ color: "var(--danger)", fontSize: TYPE.small, marginTop: SPACE.sm }}>{error}</div>}
    </div>
  );
}

// Piano HACCP: il JSON prodotto dall'agente a partire dal manuale (schema
// in docs/piano-haccp.schema.json). Flusso in tre passi, niente scritture
// prima della conferma: scegli il file → controllo con errori leggibili o
// riepilogo di cosa verrà creato/aggiornato → "Importa piano".
function PlanPanel({ planDoc, focus }) {
  const session = useStaffSession();
  const ref = useRef(null);
  const fileRef = useRef(null);
  const [pending, setPending] = useState(null); // { plan, fileName, preview }
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => { if (focus) ref.current?.scrollIntoView({ block: "start" }); }, [focus]);

  const load = async (plan, fileName, parseErrors = []) => {
    setMessage("");
    setPending(null);
    setErrors(parseErrors);
    if (parseErrors.length > 0) return;
    setBusy(true);
    try {
      setPending({ plan, fileName, preview: await previewPlanImport(plan) });
    } catch (err) {
      console.error("[piano] Anteprima non riuscita:", err);
      setErrors(["Impossibile leggere l'anagrafica attuale. Riprova."]);
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const { plan, errors: errs } = parsePlanText(await file.text());
    load(plan, file.name, errs);
  };

  const confirmImport = async () => {
    if (planDoc?.plan && !window.confirm("Sostituire il piano HACCP attuale con questo? Le registrazioni già fatte restano.")) return;
    setBusy(true);
    try {
      await importPlan(pending.plan, { userName: session.name, fileName: pending.fileName });
      setPending(null);
      setMessage("Piano importato: la dashboard ora segue il manuale.");
    } catch (err) {
      console.error("[piano] Importazione non riuscita:", err);
      setErrors(["Importazione non riuscita. Riprova."]);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm("Togliere il piano HACCP? Anagrafica e registrazioni restano; la dashboard torna ai controlli di base.")) return;
    await removePlan();
    setMessage("Piano rimosso.");
  };

  const p = pending?.preview;
  const line = (label, c) => c && c.total > 0 && <li key={label}>{label}: {c.total} ({c.created} nuovi, {c.updated} già presenti aggiornati)</li>;

  return (
    <div ref={ref} className="hc-card" style={{ padding: SPACE.lg, borderLeft: "4px solid var(--accent)" }} aria-label="Piano HACCP" role="region">
      <div className="hc-display" style={{ fontSize: TYPE.lead + 1, marginBottom: SPACE.xs, display: "flex", alignItems: "center", gap: SPACE.sm }}>
        <BookText size={18} color="var(--accent)" /> Piano HACCP
      </div>
      <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md, lineHeight: 1.5 }}>
        Importa il file JSON generato dal manuale di autocontrollo del locale: crea zone, apparecchi, pulizie e fornitori,
        imposta i limiti critici e il calendario dei controlli della dashboard. Formato e istruzioni per l'agente:
        <code> docs/piano-haccp.md</code>.
      </div>
      {planDoc?.plan ? (
        <div style={{ fontSize: TYPE.body, marginBottom: SPACE.md }} data-testid="current-plan">
          In uso: <strong>{planDoc.plan.establishment.name}</strong>
          {planDoc.plan.establishment.manualVersion ? ` · ${planDoc.plan.establishment.manualVersion}` : ""} ·{" "}
          {planDoc.plan.controls.length} controlli
        </div>
      ) : (
        <div style={{ fontSize: TYPE.body, marginBottom: SPACE.md }} data-testid="current-plan">Nessun piano in uso: la dashboard mostra i controlli di base.</div>
      )}

      <input ref={fileRef} type="file" accept="application/json,.json" onChange={onFile} style={{ display: "none" }} aria-label="File del piano HACCP" />
      <div style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap" }}>
        <PrimaryButton onClick={() => fileRef.current?.click()} disabled={busy}><Upload size={15} /> Scegli file del piano</PrimaryButton>
        <SecondaryButton onClick={() => load(examplePlan, "esempio-piano-haccp.json", [])} disabled={busy}><FileJson size={15} /> Usa il piano di esempio</SecondaryButton>
        {planDoc?.plan && <SecondaryButton onClick={remove} disabled={busy}><Trash2 size={15} /> Rimuovi piano</SecondaryButton>}
      </div>

      {errors.length > 0 && (
        <div role="alert" style={{ marginTop: SPACE.md, background: "var(--danger-soft)", borderRadius: 10, padding: SPACE.md, fontSize: TYPE.small }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: 700, color: "var(--danger)", marginBottom: 6 }}>
            <AlertTriangle size={15} /> Il file non è un piano valido ({errors.length} {errors.length === 1 ? "problema" : "problemi"}). Nulla è stato importato.
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
            {errors.slice(0, 30).map((e) => <li key={e}>{e}</li>)}
          </ul>
          {errors.length > 30 && <div>… e altri {errors.length - 30}.</div>}
        </div>
      )}

      {p && (
        <div style={{ marginTop: SPACE.md, background: "var(--bg-alt)", borderRadius: 10, padding: SPACE.md, fontSize: TYPE.small }} data-testid="plan-preview">
          <div style={{ fontWeight: 700, fontSize: TYPE.body, marginBottom: 6 }}>
            {pending.plan.establishment.name}{pending.plan.establishment.manualVersion ? ` · ${pending.plan.establishment.manualVersion}` : ""} — pronto da importare
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
            {line("Zone", p.zones)}
            {line("Apparecchiature", p.equipment)}
            {line("Mansioni di pulizia", p.cleaningTasks)}
            {line("Fornitori", p.suppliers)}
            <li>Controlli in calendario: {p.controls}</li>
            {p.ccp > 0 && <li>Punti critici (CCP): {p.ccp}</li>}
            {p.customRegisters > 0 && <li>Registri aggiuntivi del manuale: {p.customRegisters}</li>}
            {p.documents > 0 && <li>Documenti con scadenza: {p.documents}</li>}
            <li>Registri attivi: {p.enabledRegisters.join(", ") || "—"}</li>
            {p.hiddenRegisters.length > 0 && <li>Registri nascosti (non previsti dal manuale): {p.hiddenRegisters.join(", ")}</li>}
          </ul>
          <div style={{ display: "flex", gap: SPACE.sm, marginTop: SPACE.md }}>
            <PrimaryButton onClick={confirmImport} disabled={busy}><Check size={15} /> {busy ? "Importazione…" : "Importa piano"}</PrimaryButton>
            <SecondaryButton onClick={() => setPending(null)} disabled={busy}>Annulla</SecondaryButton>
          </div>
        </div>
      )}
      {message && <div role="status" style={{ marginTop: SPACE.md, color: "var(--ok)", fontWeight: 600, fontSize: TYPE.small }}>{message}</div>}
    </div>
  );
}

export default function Admin({ onBack, planDoc, focusPlan = false }) {
  const [zones, setZones] = useState([]);
  const [equipmentList, setEquipmentList] = useState([]);
  const [cleaningTasks, setCleaningTasks] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [modules, setModules] = useState(null); // null = non ancora letto

  useEffect(() => subscribeZones(setZones, (err) => console.error("[admin] Errore lettura zone:", err)), []);
  useEffect(() => subscribeEquipment(setEquipmentList, (err) => console.error("[admin] Errore lettura apparecchiature:", err)), []);
  useEffect(() => subscribeCleaningTasks(setCleaningTasks, (err) => console.error("[admin] Errore lettura piano pulizie:", err)), []);
  useEffect(() => subscribeSuppliers(setSuppliers, (err) => console.error("[admin] Errore lettura fornitori:", err)), []);
  useEffect(() => subscribeModules(setModules, (err) => console.error("[admin] Errore lettura moduli:", err)), []);

  return (
    <div className="hc-root">
      <TopBar title="Anagrafica" onBack={onBack} />
      <div style={{ maxWidth: 720, margin: "0 auto", padding: SPACE.lg, display: "flex", flexDirection: "column", gap: SPACE.lg }}>
        <PlanPanel planDoc={planDoc} focus={focusPlan} />
        <LogoPanel />
        <ZonesPanel zones={zones} equipmentList={equipmentList} />
        <EquipmentPanel zones={zones} equipmentList={equipmentList} />
        <CleaningTasksPanel zones={zones} tasks={cleaningTasks} />
        <SuppliersPanel suppliers={suppliers} />
        <ModulesPanel modules={modules} />
        <BackupPanel />
      </div>
    </div>
  );
}
