// Produzioni: scegli la ricetta, l'app propone per ogni ingrediente i lotti
// disponibili in magazzino con quel nome (il più vicino alla scadenza per
// primo, FEFO: first expired, first out), indichi la quantità prodotta e
// con un tap si registra la produzione, si crea il lotto del prodotto
// finito e si apre l'etichetta da stampare.
import React, { useState, useEffect, useMemo } from "react";
import { ChefHat, Tag, Check } from "lucide-react";
import {
  TopBar, Field, TextInput, Select, PrimaryButton, SecondaryButton, EmptyState, SectionTitle, ErrorLine,
  formatDateTime, measuredAt, TYPE, SPACE,
} from "./shared";
import { useStaffSession } from "./staff-shared";
import { subscribeRecipes, ALLERGENS } from "./recipes";
import { subscribeLots, normalize, daysToExpiry } from "./lots";
import { subscribeRecentEntries } from "./registerEntries";
import { recordProduction } from "./productions";
import { openLabel } from "./labels";
import { displayValue } from "./registers";

function candidateLots(lots, ingredient) {
  const n = normalize(ingredient);
  return lots
    .filter((l) => l.status === "disponibile" && (normalize(l.product).includes(n) || n.includes(normalize(l.product))))
    .sort((a, b) => (daysToExpiry(a.expiry) ?? 9999) - (daysToExpiry(b.expiry) ?? 9999));
}

export default function Production({ onBack }) {
  const session = useStaffSession();
  const [recipes, setRecipes] = useState([]);
  const [lots, setLots] = useState([]);
  const [history, setHistory] = useState([]);
  const [recipeId, setRecipeId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [picked, setPicked] = useState({});
    const [error, setError] = useState("");
  const [lastLabel, setLastLabel] = useState(null);

  useEffect(() => subscribeRecipes(setRecipes, (err) => console.error("[produzione] Errore ricette:", err)), []);
  useEffect(() => subscribeLots(setLots, (err) => console.error("[produzione] Errore lotti:", err)), []);
  useEffect(() => subscribeRecentEntries("produzione", setHistory, (err) => console.error("[produzione] Errore storico:", err), 20), []);

  const recipe = recipes.find((r) => r.id === recipeId) || null;
  const suggestions = useMemo(() => {
    if (!recipe) return {};
    return Object.fromEntries(recipe.ingredients.map((ing) => [ing, candidateLots(lots, ing)]));
  }, [recipe, lots]);

  // Alla scelta della ricetta, preseleziona il lotto FEFO di ogni
  // ingrediente (modificabile).
  useEffect(() => {
    if (!recipe) { setPicked({}); return; }
    setPicked(Object.fromEntries(recipe.ingredients.map((ing) => [ing, suggestions[ing]?.[0]?.id || ""])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipeId]);

  if (session.status !== "ready") return null;

  const submit = () => {
    setError("");
    if (!recipe) { setError("Scegli una ricetta."); return; }
    const ingredientLots = recipe.ingredients.map((ing) => ({ ingredient: ing, lot: lots.find((l) => l.id === picked[ing]) || null }));
    const { label, saved } = recordProduction({ recipe, quantity, ingredientLots, userId: session.user.uid, userName: session.name });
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
      <div style={{ maxWidth: 760, margin: "0 auto", padding: SPACE.lg }}>
        {recipes.length === 0 ? (
          <EmptyState icon={ChefHat} title="Nessuna ricetta" message="Chiedi all'amministratore di creare le ricette in Ricette." />
        ) : (
          <div className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.xl }}>
            <SectionTitle>Nuova produzione</SectionTitle>
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: SPACE.md }}>
              <Field label="Ricetta *">
                <Select value={recipeId} onChange={(e) => { setRecipeId(e.target.value); setLastLabel(null); }}>
                  <option value="">Scegli…</option>
                  {recipes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
              </Field>
              <Field label="Quantità prodotta">
                <TextInput value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="5 kg" />
              </Field>
            </div>

            {recipe && (
              <>
                <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: SPACE.sm }}>
                  Lotti degli ingredienti
                </div>
                {recipe.ingredients.map((ing) => (
                  <Field key={ing} label={ing}>
                    <Select value={picked[ing] || ""} onChange={(e) => setPicked((p) => ({ ...p, [ing]: e.target.value }))}>
                      <option value="">Nessun lotto in magazzino</option>
                      {(suggestions[ing] || []).map((l) => (
                        <option key={l.id} value={l.id}>{l.code} · {l.product}{l.expiry ? ` · scad. ${displayValue({ type: "date" }, l.expiry)}` : ""}</option>
                      ))}
                    </Select>
                  </Field>
                ))}
                <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md }}>
                  Durata: {recipe.shelfLifeDays || 0} giorni
                  {recipe.allergens?.length > 0 && ` · Allergeni: ${recipe.allergens.map((a) => ALLERGENS.find((x) => x.id === a)?.label || a).join(", ")}`}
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
              {formatDateTime(measuredAt(e))} · {e.userName}{e.values.quantity ? ` · ${e.values.quantity}` : ""}
              {e.values.expiry ? ` · scad. ${displayValue({ type: "date" }, e.values.expiry)}` : ""}
            </div>
            <div style={{ fontSize: TYPE.small, marginTop: 4 }}>
              {e.values.ingredients?.map((i) => `${i.name}${i.lotCode ? ` (${i.lotCode})` : ""}`).join(", ")}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
