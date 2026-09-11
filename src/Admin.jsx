// Anagrafica: zone, apparecchiature e mansioni di pulizia. Solo l'admin ci
// arriva (vedi StaffHome.jsx), ma le regole Firestore non impongono questo
// confine (§ firestore.rules) — è la UI a farlo, come nel resto del progetto.
import React, { useState, useEffect } from "react";
import { Plus, Trash2, Snowflake, Pencil, X, Check, SprayCan } from "lucide-react";
import {
  TopBar, Field, TextInput, Select, PrimaryButton, SecondaryButton, IconButton, EmptyState, TYPE, SPACE,
} from "./shared";
import { subscribeZones, createZone, renameZone, deleteZone } from "./zones";
import {
  subscribeEquipment, createEquipment, updateEquipment, setEquipmentActive, deleteEquipment, equipmentByZone,
} from "./equipment";
import {
  subscribeCleaningTasks, createCleaningTask, updateCleaningTask, setCleaningTaskActive, deleteCleaningTask, FREQUENCIES,
} from "./cleaningTasks";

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

function ZonesPanel({ zones, equipmentList }) {
  const [newZoneName, setNewZoneName] = useState("");

  const addZone = async (e) => {
    e.preventDefault();
    const trimmed = newZoneName.trim();
    if (!trimmed) return;
    const maxOrder = zones.reduce((max, z) => Math.max(max, z.order ?? 0), -1);
    await createZone({ name: trimmed, order: maxOrder + 1 });
    setNewZoneName("");
  };

  return (
    <div className="hc-card" style={{ padding: SPACE.lg }}>
      <div style={{ fontSize: TYPE.lead, fontWeight: 700, marginBottom: SPACE.md }}>Zone</div>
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
              onDelete={() => deleteZone(zone.id)}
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

function EquipmentForm({ zones, initial, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial || EMPTY_EQUIPMENT_FORM);

  const submit = (e) => {
    e.preventDefault();
    const tMin = parseFloat(String(form.tMin).replace(",", "."));
    const tMax = parseFloat(String(form.tMax).replace(",", "."));
    if (!form.name.trim() || !form.zoneId || !Number.isFinite(tMin) || !Number.isFinite(tMax) || tMin > tMax) return;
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
      <IconButton onClick={onEdit} aria-label="Modifica"><Pencil size={14} /></IconButton>
      <SecondaryButton onClick={onToggleActive} style={{ padding: "6px 10px", fontSize: TYPE.small }}>
        {equipment.active === false ? "Riattiva" : "Disattiva"}
      </SecondaryButton>
      <IconButton onClick={onDelete} aria-label="Elimina apparecchio"><Trash2 size={14} /></IconButton>
    </div>
  );
}

function EquipmentPanel({ zones, equipmentList }) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const zoneName = (zoneId) => zones.find((z) => z.id === zoneId)?.name || "Zona eliminata";

  return (
    <div className="hc-card" style={{ padding: SPACE.lg }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: SPACE.md }}>
        <span style={{ fontSize: TYPE.lead, fontWeight: 700 }}>Apparecchiature</span>
        {!adding && zones.length > 0 && (
          <SecondaryButton onClick={() => setAdding(true)}><Plus size={15} /> Nuovo</SecondaryButton>
        )}
      </div>

      {zones.length === 0 && <EmptyState title="Crea prima una zona" message="Serve almeno una zona per poter aggiungere un apparecchio." />}

      {adding && (
        <EquipmentForm
          zones={zones}
          onSubmit={async (values) => { await createEquipment(values); setAdding(false); }}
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
                initial={{ name: equipment.name, zoneId: equipment.zoneId, tMin: String(equipment.tMin), tMax: String(equipment.tMax) }}
                onSubmit={async (values) => { await updateEquipment(equipment.id, values); setEditingId(null); }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <EquipmentRow
                key={equipment.id}
                equipment={equipment}
                zoneName={zoneName(equipment.zoneId)}
                onEdit={() => setEditingId(equipment.id)}
                onToggleActive={() => setEquipmentActive(equipment.id, equipment.active === false)}
                onDelete={() => deleteEquipment(equipment.id)}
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
        <span style={{ fontSize: TYPE.lead, fontWeight: 700 }}>Piano di pulizia</span>
        {!adding && zones.length > 0 && (
          <SecondaryButton onClick={() => setAdding(true)}><Plus size={15} /> Nuova mansione</SecondaryButton>
        )}
      </div>

      {zones.length === 0 && <EmptyState title="Crea prima una zona" message="Serve almeno una zona per poter aggiungere una mansione." />}

      {adding && (
        <CleaningTaskForm
          zones={zones}
          onSubmit={async (values) => { await createCleaningTask(values); setAdding(false); }}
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
                onSubmit={async (values) => { await updateCleaningTask(task.id, values); setEditingId(null); }}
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

export default function Admin({ onBack }) {
  const [zones, setZones] = useState([]);
  const [equipmentList, setEquipmentList] = useState([]);
  const [cleaningTasks, setCleaningTasks] = useState([]);

  useEffect(() => subscribeZones(setZones, (err) => console.error("[admin] Errore lettura zone:", err)), []);
  useEffect(() => subscribeEquipment(setEquipmentList, (err) => console.error("[admin] Errore lettura apparecchiature:", err)), []);
  useEffect(() => subscribeCleaningTasks(setCleaningTasks, (err) => console.error("[admin] Errore lettura piano pulizie:", err)), []);

  return (
    <div className="hc-root">
      <TopBar title="Anagrafica" onBack={onBack} />
      <div style={{ maxWidth: 720, margin: "0 auto", padding: SPACE.lg, display: "flex", flexDirection: "column", gap: SPACE.lg }}>
        <ZonesPanel zones={zones} equipmentList={equipmentList} />
        <EquipmentPanel zones={zones} equipmentList={equipmentList} />
        <CleaningTasksPanel zones={zones} tasks={cleaningTasks} />
      </div>
    </div>
  );
}
