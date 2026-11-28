// Ricette (solo admin): ingredienti scelti dagli articoli di magazzino con
// la dose, resa in porzioni, durata e conservazione.
//
//  - Allergeni: quelli degli articoli usati sono ereditati e non si possono
//    togliere (derivano dal magazzino); a mano si aggiungono solo quelli
//    degli ingredienti non ancora collegati.
//  - Food cost: dose × prezzo dell'articolo, per ricetta e per porzione;
//    se manca un collegamento, una dose o un prezzo è dichiarato "parziale".
//  - Periodo transitorio: un ingrediente si può ancora scrivere a mano
//    ("non collegato al magazzino", segnalato). Con "Ingredienti solo da
//    magazzino" acceso (Articoli) non è più possibile.
import React, { useState, useEffect } from "react";
import { Plus, Pencil, Trash2, ChefHat, X, Link2Off } from "lucide-react";
import {
  TopBar, Field, TextInput, Select, PrimaryButton, SecondaryButton, IconButton, EmptyState, SectionTitle, ErrorLine, StatusPill,
  STATUS, TYPE, SPACE,
} from "../../ui/shared";
import {
  subscribeRecipes, createRecipe, updateRecipe, deleteRecipe, ALLERGENS, normalizeIngredients, recipeAllergens, recipeCost,
} from "./recipes";
import { subscribeProducts, UNITS, convertQty, formatEuro } from "./products";
import { subscribeInventorySettings } from "../settings/settings";

const FREE = "__libero__";
const EMPTY = { name: "", ingredients: [{ productId: "", name: "", qty: "", unit: "kg" }], allergens: [], portions: "4", shelfLifeDays: "3", storage: "In frigorifero 0/+4 °C" };
const allergenLabel = (id) => ALLERGENS.find((x) => x.id === id)?.label || id;
const num = (v) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : null; };

function toSaved(form) {
  return {
    ...form,
    ingredients: form.ingredients
      .filter((i) => i.productId || i.name.trim())
      .map((i) => ({ productId: i.productId && i.productId !== FREE ? i.productId : null, name: i.name.trim(), qty: num(i.qty), unit: i.unit || null })),
  };
}

function IngredientRow({ index, row, products, strict, onChange, onRemove }) {
  const linked = row.productId && row.productId !== FREE;
  const product = linked && products.find((p) => p.id === row.productId);
  return (
    <div data-testid="ingredient-row" style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(70px, 0.7fr) minmax(70px, 0.6fr) auto", gap: SPACE.sm, alignItems: "end", marginBottom: SPACE.sm }}>
      <div>
        <Select aria-label={`Ingrediente ${index + 1}`} value={row.productId || ""} onChange={(e) => {
          const p = products.find((x) => x.id === e.target.value);
          onChange({ ...row, productId: e.target.value, name: p ? p.name : "", unit: p ? p.baseUnit : row.unit });
        }}>
          <option value="">Scegli dal magazzino…</option>
          {products.filter((p) => p.active !== false).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          {!strict && <option value={FREE}>Scritto a mano (non collegato)</option>}
        </Select>
        {row.productId === FREE && (
          <TextInput aria-label={`Nome ingrediente ${index + 1}`} value={row.name} onChange={(e) => onChange({ ...row, name: e.target.value })} placeholder="Nome ingrediente" style={{ marginTop: 6 }} />
        )}
        {product?.allergens?.length > 0 && <div style={{ fontSize: TYPE.tiny, color: "var(--ink-soft)", marginTop: 2 }}>Allergeni: {product.allergens.map(allergenLabel).join(", ")}</div>}
      </div>
      <TextInput aria-label={`Dose ingrediente ${index + 1}`} inputMode="decimal" value={row.qty ?? ""} onChange={(e) => onChange({ ...row, qty: e.target.value })} placeholder="Dose" />
      <Select aria-label={`Unità ingrediente ${index + 1}`} value={row.unit || "kg"} onChange={(e) => onChange({ ...row, unit: e.target.value })}>
        {UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
      </Select>
      <IconButton type="button" onClick={onRemove} aria-label={`Togli ingrediente ${index + 1}`}><X size={14} /></IconButton>
    </div>
  );
}

function RecipeForm({ initial, products, strict, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial || EMPTY);
  const [error, setError] = useState("");
  const saved = toSaved(form);
  const allergens = recipeAllergens(saved, products);
  const cost = recipeCost(saved, products, convertQty);

  const setRow = (i, row) => setForm((f) => ({ ...f, ingredients: f.ingredients.map((r, j) => (j === i ? row : r)) }));
  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim() || saved.ingredients.length === 0) { setError("Servono il nome e almeno un ingrediente."); return; }
    if (strict && saved.ingredients.some((i) => !i.productId)) { setError("Ingredienti solo da magazzino: scegli ogni ingrediente dall'elenco degli articoli."); return; }
    // Si salvano solo gli allergeni aggiunti a mano: quelli degli articoli
    // si ricalcolano sempre dal magazzino (recipeAllergens), così se cambia
    // un articolo la ricetta si aggiorna da sola.
    onSubmit({ ...saved, allergens: allergens.manual });
  };
  const toggleManual = (id) => setForm((f) => ({ ...f, allergens: f.allergens.includes(id) ? f.allergens.filter((a) => a !== id) : [...f.allergens, id] }));

  return (
    <form onSubmit={submit} className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.lg }} aria-label="Ricetta">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", columnGap: SPACE.md }}>
        <div style={{ gridColumn: "span 2" }}>
          <Field label="Nome ricetta *"><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Cacio e pepe" autoFocus /></Field>
        </div>
        <Field label="Resa (porzioni)"><TextInput inputMode="numeric" value={form.portions} onChange={(e) => setForm({ ...form, portions: e.target.value })} /></Field>
        <Field label="Durata (giorni)"><TextInput inputMode="numeric" value={form.shelfLifeDays} onChange={(e) => setForm({ ...form, shelfLifeDays: e.target.value })} /></Field>
      </div>

      <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 6 }}>
        Ingredienti * (dose per l'intera ricetta)
      </div>
      {products.length === 0 && (
        <div style={{ fontSize: TYPE.small, color: "var(--warn)", marginBottom: SPACE.sm }}>Nessun articolo di magazzino: aggiungili in "Articoli di magazzino".</div>
      )}
      {form.ingredients.map((row, i) => (
        <IngredientRow key={i} index={i} row={row} products={products} strict={strict}
          onChange={(r) => setRow(i, r)} onRemove={() => setForm((f) => ({ ...f, ingredients: f.ingredients.filter((_, j) => j !== i) }))} />
      ))}
      <SecondaryButton type="button" onClick={() => setForm((f) => ({ ...f, ingredients: [...f.ingredients, { productId: "", name: "", qty: "", unit: "kg" }] }))} style={{ marginBottom: SPACE.lg }}>
        <Plus size={15} /> Aggiungi ingrediente
      </SecondaryButton>

      <Field label="Conservazione"><TextInput value={form.storage} onChange={(e) => setForm({ ...form, storage: e.target.value })} /></Field>

      <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 6 }}>Allergeni</div>
      <div data-testid="recipe-allergens" style={{ fontSize: TYPE.small, marginBottom: 6 }}>
        Dagli articoli: <strong>{allergens.fromProducts.length ? allergens.fromProducts.map(allergenLabel).join(", ") : "nessuno"}</strong>
      </div>
      <div role="group" aria-label="Allergeni aggiunti a mano" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 4, marginBottom: SPACE.lg }}>
        {ALLERGENS.map((a) => {
          const inherited = allergens.fromProducts.includes(a.id);
          return (
            <label key={a.id} style={{ display: "flex", alignItems: "center", gap: SPACE.sm, minHeight: 36, fontSize: TYPE.small, cursor: inherited ? "default" : "pointer", opacity: inherited ? 0.6 : 1 }}>
              <input type="checkbox" checked={inherited || form.allergens.includes(a.id)} disabled={inherited} onChange={() => toggleManual(a.id)} style={{ width: 18, height: 18 }} />
              {a.label}{inherited ? " (dal magazzino)" : ""}
            </label>
          );
        })}
      </div>

      <div data-testid="recipe-cost" style={{ fontSize: TYPE.body, marginBottom: SPACE.md, padding: SPACE.md, background: "var(--bg-alt)", borderRadius: 10 }}>
        Food cost: <strong>{formatEuro(cost.total)}</strong> la ricetta · <strong>{formatEuro(cost.perPortion)}</strong> a porzione
        {!cost.complete && <div style={{ fontSize: TYPE.small, color: "var(--warn)", marginTop: 4 }}>Parziale: mancano articolo, dose o prezzo per {cost.missing.join(", ")}.</div>}
      </div>

      <ErrorLine>{error}</ErrorLine>
      <div style={{ display: "flex", gap: SPACE.sm }}>
        <PrimaryButton type="submit">Salva ricetta</PrimaryButton>
        {onCancel && <SecondaryButton type="button" onClick={onCancel}>Annulla</SecondaryButton>}
      </div>
    </form>
  );
}

export default function Recipes({ onBack }) {
  const [recipes, setRecipes] = useState([]);
  const [products, setProducts] = useState([]);
  const [inventory, setInventory] = useState({});
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const strict = !!inventory?.strictIngredients;
  const log = (err) => console.error("[ricette] Salvataggio non riuscito:", err);

  useEffect(() => subscribeRecipes(setRecipes, (err) => console.error("[ricette] Errore lettura:", err)), []);
  useEffect(() => subscribeProducts(setProducts, (err) => console.error("[ricette] Errore articoli:", err)), []);
  useEffect(() => subscribeInventorySettings(setInventory, (err) => console.error("[ricette] Errore impostazioni:", err)), []);

  const toForm = (r) => ({
    name: r.name, portions: String(r.portions ?? 1), shelfLifeDays: String(r.shelfLifeDays ?? ""), storage: r.storage || "",
    allergens: r.allergens || [],
    ingredients: normalizeIngredients(r).map((i) => ({ productId: i.productId || FREE, name: i.name, qty: i.qty == null ? "" : String(i.qty).replace(".", ","), unit: i.unit || "kg" })),
  });

  return (
    <div className="hc-root">
      <TopBar title="Ricette" onBack={onBack} />
      <div style={{ maxWidth: 860, margin: "0 auto", padding: SPACE.lg }}>
        <SectionTitle right={!adding && <SecondaryButton onClick={() => setAdding(true)}><Plus size={15} /> Nuova ricetta</SecondaryButton>}>
          Schede di produzione
        </SectionTitle>
        {strict && <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md }}>Ingredienti solo da magazzino: attivo.</div>}
        {adding && (
          <RecipeForm products={products} strict={strict} onCancel={() => setAdding(false)}
            onSubmit={(v) => { createRecipe(v).catch(log); setAdding(false); }} />
        )}
        {recipes.length === 0 && !adding ? (
          <EmptyState icon={ChefHat} title="Nessuna ricetta" message="Crea la prima ricetta per registrare le produzioni e stampare le etichette." />
        ) : recipes.map((r) => {
          if (editingId === r.id) {
            return (
              <RecipeForm key={r.id} products={products} strict={strict} initial={toForm(r)} onCancel={() => setEditingId(null)}
                onSubmit={(v) => {
                  updateRecipe(r.id, { name: v.name.trim(), ingredients: v.ingredients, allergens: v.allergens, portions: Number(v.portions) || 1, shelfLifeDays: Number(v.shelfLifeDays) || 0, storage: v.storage }).catch(log);
                  setEditingId(null);
                }} />
            );
          }
          const ings = normalizeIngredients(r);
          const unlinked = ings.filter((i) => !i.productId).length;
          const cost = recipeCost(r, products, convertQty);
          const all = recipeAllergens(r, products).all;
          return (
            <div key={r.id} className="hc-card" style={{ padding: SPACE.md, marginBottom: SPACE.sm, display: "flex", gap: SPACE.sm, alignItems: "center" }} data-testid="recipe-row">
              <ChefHat size={18} color="var(--accent)" style={{ flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: TYPE.body }}>{r.name}</div>
                <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>
                  {ings.map((i) => `${i.name}${i.qty != null ? ` ${String(i.qty).replace(".", ",")} ${i.unit || ""}` : ""}`).join(", ")} · {r.portions || 1} porz. · {r.shelfLifeDays} g
                </div>
                {all.length > 0 && <div style={{ fontSize: TYPE.small }}>Allergeni: {all.map(allergenLabel).join(", ")}</div>}
                <div style={{ fontSize: TYPE.small }}>Food cost: {formatEuro(cost.perPortion)} a porzione{cost.complete ? "" : " (parziale)"}</div>
              </div>
              {unlinked > 0 && <StatusPill color={STATUS.waiting}><Link2Off size={11} /> {unlinked} non collegat{unlinked === 1 ? "o" : "i"}</StatusPill>}
              <IconButton onClick={() => setEditingId(r.id)} aria-label={`Modifica ${r.name}`}><Pencil size={14} /></IconButton>
              <IconButton onClick={() => { if (window.confirm(`Eliminare la ricetta "${r.name}"? I lotti già prodotti restano.`)) deleteRecipe(r.id).catch(log); }} aria-label={`Elimina ${r.name}`}><Trash2 size={14} /></IconButton>
            </div>
          );
        })}
      </div>
    </div>
  );
}
