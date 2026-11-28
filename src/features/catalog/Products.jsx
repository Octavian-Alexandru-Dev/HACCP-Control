// Articoli di magazzino (solo admin): l'anagrafica da cui si scelgono gli
// ingredienti delle ricette e a cui si collegano i lotti. Ogni articolo ha
// unità di misura, prezzo per unità (per il food cost), allergeni (che le
// ricette ereditano) e fornitore abituale. Predisposizione del modulo
// Magazzino: vedi products.js.
import React, { useState, useEffect, useMemo } from "react";
import { Plus, Pencil, Package, Search } from "lucide-react";
import {
  TopBar, Field, TextInput, Select, PrimaryButton, SecondaryButton, IconButton, EmptyState, SectionTitle, ErrorLine, StatusPill,
  STATUS, TYPE, SPACE,
} from "../../ui/shared";
import { subscribeProducts, createProduct, updateProduct, UNITS, PRODUCT_CATEGORIES, formatEuro } from "./products";
import { subscribeSuppliers } from "./suppliers";
import { ALLERGENS } from "./recipes";
import { normalize } from "../traceability/lots";
import { subscribeInventorySettings, setStrictIngredients } from "../settings/settings";

const EMPTY = { name: "", category: "Altro", baseUnit: "kg", unitCost: "", supplierId: "", allergens: [] };

function ProductForm({ initial, suppliers, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial || EMPTY);
  const [error, setError] = useState("");
  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) { setError("Il nome è obbligatorio."); return; }
    const cost = String(form.unitCost).replace(",", ".").trim();
    if (cost !== "" && !Number.isFinite(Number(cost))) { setError("Prezzo non valido."); return; }
    onSubmit({ ...form, unitCost: cost === "" ? null : Number(cost) });
  };
  const toggle = (id) => setForm((f) => ({ ...f, allergens: f.allergens.includes(id) ? f.allergens.filter((a) => a !== id) : [...f.allergens, id] }));
  return (
    <form onSubmit={submit} className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.lg }} aria-label="Articolo">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", columnGap: SPACE.md }}>
        <Field label="Nome articolo *"><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Pecorino romano DOP" autoFocus /></Field>
        <Field label="Categoria">
          <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {PRODUCT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="Unità di misura">
          <Select value={form.baseUnit} onChange={(e) => setForm({ ...form, baseUnit: e.target.value })}>
            {UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
          </Select>
        </Field>
        <Field label={`Prezzo per ${form.baseUnit} (€)`}><TextInput inputMode="decimal" value={form.unitCost ?? ""} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} placeholder="18,50" /></Field>
        <Field label="Fornitore abituale">
          <Select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
            <option value="">—</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
      </div>
      <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 6 }}>Allergeni contenuti</div>
      <div role="group" aria-label="Allergeni contenuti" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 4, marginBottom: SPACE.lg }}>
        {ALLERGENS.map((a) => (
          <label key={a.id} style={{ display: "flex", alignItems: "center", gap: SPACE.sm, minHeight: 36, fontSize: TYPE.small, cursor: "pointer" }}>
            <input type="checkbox" checked={form.allergens.includes(a.id)} onChange={() => toggle(a.id)} style={{ width: 18, height: 18 }} /> {a.label}
          </label>
        ))}
      </div>
      <ErrorLine>{error}</ErrorLine>
      <div style={{ display: "flex", gap: SPACE.sm }}>
        <PrimaryButton type="submit">Salva articolo</PrimaryButton>
        {onCancel && <SecondaryButton type="button" onClick={onCancel}>Annulla</SecondaryButton>}
      </div>
    </form>
  );
}

export default function Products({ onBack }) {
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [inventory, setInventory] = useState(null); // null = non ancora letto
  // Stato ottimistico: la spunta cambia subito al tocco, senza aspettare il
  // server (stessa scelta di "Moduli attivi").
  const [strictLocal, setStrictLocal] = useState(null);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [q, setQ] = useState("");

  useEffect(() => subscribeProducts(setProducts, (err) => console.error("[articoli] Errore lettura:", err)), []);
  useEffect(() => subscribeSuppliers(setSuppliers, (err) => console.error("[articoli] Errore fornitori:", err)), []);
  useEffect(() => subscribeInventorySettings(setInventory, (err) => console.error("[articoli] Errore impostazioni:", err)), []);

  const visible = useMemo(() => products.filter((p) => !q || normalize(p.name).includes(normalize(q))), [products, q]);
  const supplierName = (id) => suppliers.find((s) => s.id === id)?.name;
  const log = (err) => console.error("[articoli] Salvataggio non riuscito:", err);

  return (
    <div className="hc-root">
      <TopBar title="Articoli di magazzino" onBack={onBack} />
      <div style={{ maxWidth: 820, margin: "0 auto", padding: SPACE.lg }}>
        <div className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.lg }}>
          <label style={{ display: "flex", alignItems: "flex-start", gap: SPACE.sm, cursor: "pointer" }}>
            <input type="checkbox" disabled={inventory === null} checked={strictLocal ?? !!inventory?.strictIngredients}
              onChange={(e) => { setStrictLocal(e.target.checked); setStrictIngredients(e.target.checked).catch(log); }} style={{ width: 20, height: 20, marginTop: 2 }}
              aria-label="Ingredienti solo da magazzino" />
            <span style={{ fontSize: TYPE.body }}>
              <strong>Ingredienti solo da magazzino</strong>
              <span style={{ display: "block", fontSize: TYPE.small, color: "var(--ink-soft)", lineHeight: 1.5 }}>
                Spento (periodo transitorio): nelle ricette si può ancora scrivere un ingrediente a mano, segnalato come
                "non collegato al magazzino". Acceso: ricette e produzioni accettano solo articoli di questo elenco,
                così allergeni, food cost e tracciabilità sono sempre completi.
              </span>
            </span>
          </label>
        </div>

        <SectionTitle right={!adding && <SecondaryButton onClick={() => setAdding(true)}><Plus size={15} /> Nuovo articolo</SecondaryButton>}>
          Articoli
        </SectionTitle>
        {adding && (
          <ProductForm suppliers={suppliers} onCancel={() => setAdding(false)}
            onSubmit={(v) => { createProduct(v).saved.catch(log); setAdding(false); }} />
        )}
        <div style={{ position: "relative", marginBottom: SPACE.md }}>
          <Search size={16} style={{ position: "absolute", left: 12, top: 14, color: "var(--ink-soft)" }} />
          <TextInput aria-label="Cerca articolo" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca articolo" style={{ paddingLeft: 36 }} />
        </div>
        {visible.length === 0 && !adding ? (
          <EmptyState icon={Package} title="Nessun articolo" message="Aggiungi gli articoli che usi in cucina: diventano gli ingredienti delle ricette." />
        ) : visible.map((p) => (editingId === p.id ? (
          <ProductForm key={p.id} suppliers={suppliers} initial={{ ...EMPTY, ...p, unitCost: p.unitCost == null ? "" : String(p.unitCost).replace(".", ",") }}
            onCancel={() => setEditingId(null)}
            onSubmit={(v) => {
              updateProduct(p.id, { name: v.name.trim(), category: v.category, baseUnit: v.baseUnit, unitCost: v.unitCost, supplierId: v.supplierId, allergens: v.allergens }).catch(log);
              setEditingId(null);
            }} />
        ) : (
          <div key={p.id} className="hc-card" data-testid="product-row" style={{ padding: SPACE.md, marginBottom: SPACE.sm, display: "flex", alignItems: "center", gap: SPACE.sm }}>
            <Package size={18} color="var(--accent)" style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: TYPE.body }}>{p.name}</div>
              <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>
                {[p.category, p.unitCost != null ? `${formatEuro(p.unitCost)}/${p.baseUnit}` : `prezzo non indicato (${p.baseUnit})`, supplierName(p.supplierId)].filter(Boolean).join(" · ")}
              </div>
              {p.allergens?.length > 0 && (
                <div style={{ fontSize: TYPE.small, marginTop: 2 }}>Allergeni: <strong>{p.allergens.map((a) => ALLERGENS.find((x) => x.id === a)?.label || a).join(", ")}</strong></div>
              )}
            </div>
            {p.unitCost == null && <StatusPill color={STATUS.idle}>Senza prezzo</StatusPill>}
            <IconButton onClick={() => setEditingId(p.id)} aria-label={`Modifica ${p.name}`}><Pencil size={14} /></IconButton>
          </div>
        )))}
      </div>
    </div>
  );
}
