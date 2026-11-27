// Ricette (solo admin): nome, ingredienti, allergeni (i 14 del Reg. UE
// 1169/2011), durata in giorni del prodotto finito e conservazione. Sono la
// base delle Produzioni e delle etichette.
import React, { useState, useEffect } from "react";
import { Plus, Pencil, Trash2, ChefHat } from "lucide-react";
import {
  TopBar, Field, TextInput, TextArea, PrimaryButton, SecondaryButton, IconButton, EmptyState, SectionTitle, ErrorLine,
  TYPE, SPACE,
} from "./shared";
import { subscribeRecipes, createRecipe, updateRecipe, deleteRecipe, parseIngredients, ALLERGENS } from "./recipes";

const EMPTY = { name: "", ingredientsText: "", allergens: [], shelfLifeDays: "3", storage: "In frigorifero 0/+4 °C" };

function RecipeForm({ initial, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial || EMPTY);
  const [error, setError] = useState("");

  const submit = (e) => {
    e.preventDefault();
    const ingredients = parseIngredients(form.ingredientsText);
    if (!form.name.trim() || ingredients.length === 0) {
      setError("Servono il nome e almeno un ingrediente.");
      return;
    }
    onSubmit({ name: form.name, ingredients, allergens: form.allergens, shelfLifeDays: form.shelfLifeDays, storage: form.storage });
  };

  const toggleAllergen = (id) => setForm((f) => ({
    ...f, allergens: f.allergens.includes(id) ? f.allergens.filter((a) => a !== id) : [...f.allergens, id],
  }));

  return (
    <form onSubmit={submit} className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.lg }} aria-label="Ricetta">
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: SPACE.md }}>
        <Field label="Nome ricetta *">
          <TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ragù di carne" autoFocus />
        </Field>
        <Field label="Durata (giorni)">
          <TextInput inputMode="numeric" value={form.shelfLifeDays} onChange={(e) => setForm({ ...form, shelfLifeDays: e.target.value })} />
        </Field>
      </div>
      <Field label="Ingredienti * (uno per riga o separati da virgola)">
        <TextArea rows={3} value={form.ingredientsText} onChange={(e) => setForm({ ...form, ingredientsText: e.target.value })} placeholder={"Carne macinata\nPassata di pomodoro\nCipolla"} />
      </Field>
      <Field label="Conservazione">
        <TextInput value={form.storage} onChange={(e) => setForm({ ...form, storage: e.target.value })} />
      </Field>
      <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 6 }}>Allergeni</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 4, marginBottom: SPACE.lg }}>
        {ALLERGENS.map((a) => (
          <label key={a.id} style={{ display: "flex", alignItems: "center", gap: SPACE.sm, minHeight: 36, fontSize: TYPE.small, cursor: "pointer" }}>
            <input type="checkbox" checked={form.allergens.includes(a.id)} onChange={() => toggleAllergen(a.id)} style={{ width: 18, height: 18 }} />
            {a.label}
          </label>
        ))}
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
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);

  useEffect(() => subscribeRecipes(setRecipes, (err) => console.error("[ricette] Errore lettura:", err)), []);

  return (
    <div className="hc-root">
      <TopBar title="Ricette" onBack={onBack} />
      <div style={{ maxWidth: 760, margin: "0 auto", padding: SPACE.lg }}>
        <SectionTitle right={!adding && <SecondaryButton onClick={() => setAdding(true)}><Plus size={15} /> Nuova ricetta</SecondaryButton>}>
          Schede di produzione
        </SectionTitle>
        {adding && (
          <RecipeForm onSubmit={(v) => { createRecipe(v).catch((err) => console.error("[anagrafica] Salvataggio non riuscito:", err)); setAdding(false); }} onCancel={() => setAdding(false)} />
        )}
        {recipes.length === 0 && !adding ? (
          <EmptyState icon={ChefHat} title="Nessuna ricetta" message="Crea la prima ricetta per registrare le produzioni e stampare le etichette." />
        ) : recipes.map((r) => (
          editingId === r.id ? (
            <RecipeForm
              key={r.id}
              initial={{ name: r.name, ingredientsText: r.ingredients.join("\n"), allergens: r.allergens || [], shelfLifeDays: String(r.shelfLifeDays ?? ""), storage: r.storage || "" }}
              onSubmit={(v) => {
                updateRecipe(r.id, { ...v, name: v.name.trim(), shelfLifeDays: Number(v.shelfLifeDays) || 0 }).catch((err) => console.error("[anagrafica] Salvataggio non riuscito:", err));
                setEditingId(null);
              }}
              onCancel={() => setEditingId(null)}
            />
          ) : (
            <div key={r.id} className="hc-card" style={{ padding: SPACE.md, marginBottom: SPACE.sm, display: "flex", gap: SPACE.sm, alignItems: "center" }} data-testid="recipe-row">
              <ChefHat size={18} color="var(--accent)" style={{ flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: TYPE.body }}>{r.name}</div>
                <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>
                  {r.ingredients.join(", ")} · {r.shelfLifeDays} g
                  {r.allergens?.length > 0 && ` · Allergeni: ${r.allergens.map((a) => ALLERGENS.find((x) => x.id === a)?.label || a).join(", ")}`}
                </div>
              </div>
              <IconButton onClick={() => setEditingId(r.id)} aria-label={`Modifica ${r.name}`}><Pencil size={14} /></IconButton>
              <IconButton onClick={() => { if (window.confirm(`Eliminare la ricetta "${r.name}"? I lotti già prodotti restano.`)) deleteRecipe(r.id); }} aria-label={`Elimina ${r.name}`}><Trash2 size={14} /></IconButton>
            </div>
          )
        ))}
      </div>
    </div>
  );
}
