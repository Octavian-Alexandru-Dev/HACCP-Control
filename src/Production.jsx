// Produzioni: scegli la ricetta e quante porzioni prepari; per ogni
// ingrediente l'app propone i lotti disponibili dello stesso articolo di
// magazzino (o, per gli ingredienti non ancora collegati, con lo stesso
// nome), il più vicino alla scadenza per primo (FEFO), e riporta la dose
// alle porzioni prodotte. Con un tap si registra la produzione, si crea il
// lotto del prodotto finito (con allergeni e food cost) e si stampa
// l'etichetta.
import React, { useState, useEffect, useMemo, useRef } from "react";
import { ChefHat, Tag, Check, Link2Off } from "lucide-react";
import {
  TopBar, Field, TextInput, Select, PrimaryButton, SecondaryButton, EmptyState, SectionTitle, ErrorLine,
  formatDateTime, measuredAt, TYPE, SPACE,
} from "./shared";
import { useStaffSession } from "./staff-shared";
import { subscribeRecipes, ALLERGENS, normalizeIngredients, recipeAllergens, recipeCost } from "./recipes";
import { subscribeLots, normalize, daysToExpiry } from "./lots";
import { subscribeProducts, convertQty, formatEuro } from "./products";
import { subscribeRecentEntries } from "./registerEntries";
import { recordProduction } from "./productions";
import { openLabel } from "./labels";
import { displayValue } from "./registers";

const num = (v) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const fmtQty = (q) => (q == null ? "" : String(Math.round(q * 1000) / 1000).replace(".", ","));

// Lotti candidati per un ingrediente: stesso articolo; in mancanza di
// collegamento, nome simile. Ordine FEFO.
function candidateLots(lots, ingredient) {
  const n = normalize(ingredient.name);
  return lots
    .filter((l) => l.status === "disponibile" && (
      ingredient.productId
        ? l.productId === ingredient.productId || (!l.productId && normalize(l.product) === n)
        : normalize(l.product).includes(n) || n.includes(normalize(l.product))
    ))
    .sort((a, b) => (daysToExpiry(a.expiry) ?? 9999) - (daysToExpiry(b.expiry) ?? 9999));
}

export default function Production({ onBack }) {
  const session = useStaffSession();
  const [recipes, setRecipes] = useState([]);
  const [lots, setLots] = useState([]);
  const [products, setProducts] = useState([]);
  const [history, setHistory] = useState([]);
  const [recipeId, setRecipeId] = useState("");
  const [portions, setPortions] = useState("");
  const [quantity, setQuantity] = useState("");
  const [picked, setPicked] = useState({});
  const [error, setError] = useState("");
  const [lastLabel, setLastLabel] = useState(null);

  useEffect(() => subscribeRecipes(setRecipes, (err) => console.error("[produzione] Errore ricette:", err)), []);
  useEffect(() => subscribeLots(setLots, (err) => console.error("[produzione] Errore lotti:", err)), []);
  useEffect(() => subscribeProducts(setProducts, (err) => console.error("[produzione] Errore articoli:", err)), []);
  useEffect(() => subscribeRecentEntries("produzione", setHistory, (err) => console.error("[produzione] Errore storico:", err), 20), []);

  const recipe = recipes.find((r) => r.id === recipeId) || null;
  const ingredients = useMemo(() => normalizeIngredients(recipe), [recipe]);
  const suggestions = useMemo(() => ingredients.map((ing) => candidateLots(lots, ing)), [ingredients, lots]);
  const recipePortions = recipe?.portions || 1;
  const factor = (num(portions) || recipePortions) / recipePortions;
  const scaled = ingredients.map((i) => ({ ...i, qty: i.qty != null ? i.qty * factor : null }));
  const allergens = recipe ? recipeAllergens(recipe, products).all : [];
  const cost = recipe ? recipeCost({ ...recipe, ingredients: scaled, portions: num(portions) || recipePortions }, products, convertQty) : null;

  // Alla scelta della ricetta: porzioni della ricetta e lotto FEFO di ogni
  // ingrediente preselezionati (modificabili). La preselezione si completa
  // anche quando i lotti arrivano DOPO la scelta della ricetta (pagina
  // appena aperta), senza mai sovrascrivere una scelta fatta a mano.
  const touched = useRef(new Set());
  useEffect(() => {
    touched.current = new Set();
    setPicked({});
    if (recipe) setPortions(String(recipe.portions || 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipeId]);
  useEffect(() => {
    setPicked((prev) => {
      let changed = false;
      const next = { ...prev };
      suggestions.forEach((list, i) => {
        if (!touched.current.has(i) && !next[i] && list[0]) { next[i] = list[0].id; changed = true; }
      });
      return changed ? next : prev;
    });
  }, [suggestions]);

  if (session.status !== "ready") return null;

  const submit = () => {
    setError("");
    if (!recipe) { setError("Scegli una ricetta."); return; }
    const ingredientLots = scaled.map((ing, i) => ({ ingredient: ing, lot: lots.find((l) => l.id === picked[i]) || null }));
    const { label, saved } = recordProduction({
      recipe, quantity, portions: num(portions), ingredientLots, allergens,
      cost: cost?.complete ? Math.round(cost.total * 100) / 100 : null,
      userId: session.user.uid, userName: session.name,
    });
    setLastLabel(label);
    setQuantity("");
    saved.catch((err) => {
      console.error("[produzione] Registrazione non riuscita:", err);
      setError("Registrazione non riuscita. Riprova.");
    });
  };

  return (
    <div className="hc-root">
      <TopBar title="Produzioni" onBack={onBack} />
      <div style={{ maxWidth: 820, margin: "0 auto", padding: SPACE.lg }}>
        {recipes.length === 0 ? (
          <EmptyState icon={ChefHat} title="Nessuna ricetta" message="Chiedi all'amministratore di creare le ricette in Ricette." />
        ) : (
          <div className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.xl }}>
            <SectionTitle>Nuova produzione</SectionTitle>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", columnGap: SPACE.md }}>
              <div style={{ gridColumn: "span 2" }}>
                <Field label="Ricetta *">
                  <Select value={recipeId} onChange={(e) => { setRecipeId(e.target.value); setLastLabel(null); }}>
                    <option value="">Scegli…</option>
                    {recipes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </Select>
                </Field>
              </div>
              <Field label="Porzioni prodotte"><TextInput inputMode="numeric" value={portions} onChange={(e) => setPortions(e.target.value)} disabled={!recipe} /></Field>
              <Field label="Quantità prodotta"><TextInput value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="5 kg" /></Field>
            </div>

            {recipe && (
              <>
                <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: SPACE.sm }}>
                  Ingredienti e lotti
                </div>
                {scaled.map((ing, i) => (
                  <div key={i} data-testid="production-ingredient">
                    <Field label={`${ing.name}${ing.qty != null ? ` · ${fmtQty(ing.qty)} ${ing.unit || ""}` : ""}`}>
                      <Select value={picked[i] || ""} onChange={(e) => { touched.current.add(i); setPicked((p) => ({ ...p, [i]: e.target.value })); }}>
                        <option value="">Nessun lotto in magazzino</option>
                        {(suggestions[i] || []).map((l) => (
                          <option key={l.id} value={l.id}>{l.code} · {l.product}{l.expiry ? ` · scad. ${displayValue({ type: "date" }, l.expiry)}` : ""}</option>
                        ))}
                      </Select>
                    </Field>
                    {!ing.productId && (
                      <div style={{ fontSize: TYPE.tiny, color: "var(--warn)", marginTop: -10, marginBottom: SPACE.md, display: "flex", alignItems: "center", gap: 4 }}>
                        <Link2Off size={12} /> Ingrediente non collegato al magazzino
                      </div>
                    )}
                  </div>
                ))}
                <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md }} data-testid="production-summary">
                  Durata: {recipe.shelfLifeDays || 0} giorni
                  {allergens.length > 0 && ` · Allergeni: ${allergens.map((a) => ALLERGENS.find((x) => x.id === a)?.label || a).join(", ")}`}
                  {cost && ` · Food cost: ${formatEuro(cost.total)}${cost.complete ? "" : " (parziale)"}`}
                </div>
              </>
            )}

            <ErrorLine>{error}</ErrorLine>
            <div style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap", alignItems: "center" }}>
              <PrimaryButton onClick={submit} disabled={!recipe}>
                <ChefHat size={16} /> Registra produzione
              </PrimaryButton>
              {lastLabel && (
                <>
                  <span role="status" style={{ display: "inline-flex", gap: 4, alignItems: "center", color: "var(--ok)", fontSize: TYPE.small, fontWeight: 600 }}>
                    <Check size={14} /> Lotto {lastLabel.code} creato
                  </span>
                  <SecondaryButton onClick={() => openLabel(lastLabel)}><Tag size={15} /> Stampa etichetta</SecondaryButton>
                </>
              )}
            </div>
          </div>
        )}

        <SectionTitle>Ultime produzioni</SectionTitle>
        {history.length === 0 ? (
          <EmptyState title="Nessuna produzione registrata" />
        ) : history.map((e) => (
          <div key={e.id} className="hc-card" style={{ padding: SPACE.md, marginBottom: SPACE.sm }} data-testid="production-entry">
            <div style={{ fontWeight: 700, fontSize: TYPE.body }}>{e.values.product} · lotto {e.values.lot}</div>
            <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>
              {formatDateTime(measuredAt(e))} · {e.userName}{e.values.portions ? ` · ${e.values.portions} porz.` : ""}{e.values.quantity ? ` · ${e.values.quantity}` : ""}
              {e.values.expiry ? ` · scad. ${displayValue({ type: "date" }, e.values.expiry)}` : ""}
              {e.values.cost != null ? ` · food cost ${formatEuro(e.values.cost)}` : ""}
            </div>
            <div style={{ fontSize: TYPE.small, marginTop: 4 }}>
              {e.values.ingredients?.map((i) => `${i.name}${i.qty != null ? ` ${fmtQty(i.qty)} ${i.unit || ""}` : ""}${i.lotCode ? ` (${i.lotCode})` : ""}`).join(", ")}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
