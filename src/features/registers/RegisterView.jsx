// Schermata generica di un registro "a modulo" (cotture, abbattimento,
// accettazione merce, non conformità, …): modulo di compilazione generato
// dalla definizione in registers.js + storico delle ultime voci.
//
// Comportamento "non conforme" identico al registro temperature: la voce
// non viene mai rifiutata. Se la regola del registro trova uno o più
// motivi di non conformità, il modulo li mostra e chiede l'azione
// correttiva prima di salvare (blocco soft); valore e azione vengono
// salvati insieme.
import React, { useState, useEffect, useMemo } from "react";
import { AlertTriangle, Check, Save, Lock, BookText } from "lucide-react";
import {
  TopBar, Field, TextInput, TextArea, Select, PrimaryButton, SecondaryButton, EmptyState, StatusPill, SectionTitle, ErrorLine,
  formatDateTime, measuredAt, toDate, STATUS, TYPE, SPACE,
} from "../../ui/shared";

const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
import { useStaffSession } from "../../staff/staff-shared";
import { registerById, initialValues, missingRequired, displayValue } from "../../core/registers";
import { planLimits, planCustomRegisters } from "../plan/plan";
import { registerIcon } from "../../ui/icons";
import { subscribeRecentEntries, recordRegisterEntry, closeNonConformity } from "./registerEntries";
import { subscribeSuppliers } from "../catalog/suppliers";
import { subscribeLots, createLot } from "../traceability/lots";
import { subscribeProducts, findProductByName } from "../catalog/products";
import { subscribeInventorySettings } from "../settings/settings";
import ChecklistWizard from "./ChecklistWizard.jsx";

function FieldInput({ id, field, value, onChange, suppliers, lots, products = [] }) {
  switch (field.type) {
    case "textarea":
      return <TextArea id={id} rows={2} value={value} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} />;
    case "number":
      return <TextInput id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} />;
    case "date":
      return <TextInput id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} />;
    case "select":
      return (
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          {!field.required && <option value="">—</option>}
          {field.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </Select>
      );
    case "supplier":
      return (
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Scegli fornitore…</option>
          {suppliers.filter((s) => s.active !== false).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      );
    case "product":
      // Articolo di magazzino (products.js): suggerito dall'elenco; il
      // collegamento avviene per nome al salvataggio. Con "ingredienti solo
      // da magazzino" acceso un nome non in elenco non è accettato.
      return (
        <>
          <TextInput id={id} list={`${id}-list`} value={value} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} />
          <datalist id={`${id}-list`}>
            {products.filter((p) => p.active !== false).map((p) => <option key={p.id} value={p.name} />)}
          </datalist>
        </>
      );
    case "lot":
      // Suggerisce i lotti disponibili in magazzino, ma accetta anche un
      // codice libero (es. prodotto non ancora registrato in ingresso).
      return (
        <>
          <TextInput id={id} list={`${id}-list`} value={value} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} />
          <datalist id={`${id}-list`}>
            {lots.filter((l) => l.status === "disponibile").map((l) => <option key={l.id} value={l.code}>{l.product}</option>)}
          </datalist>
        </>
      );
    case "checkbox":
      return (
        <span style={{ display: "flex", alignItems: "center", gap: SPACE.sm, minHeight: 44, cursor: "pointer", fontSize: TYPE.body }}>
          <input id={id} type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} style={{ width: 22, height: 22 }} />
          {value ? "Sì" : "No"}
        </span>
      );
    default:
      return <TextInput id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} />;
  }
}

function EntryForm({ register, session, suppliers, lots, limits, control, products = [], strict = false }) {
  const [values, setValues] = useState(() => initialValues(register));
  const [note, setNote] = useState("");
    const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState(null);

  const reasons = register.check(values, limits);
  const missing = missingRequired(register, values);
  const needsNote = reasons.length > 0;
  const canSave = missing.length === 0 && (!needsNote || note.trim().length > 0);

  const submit = (e) => {
    e.preventDefault();
    setError("");
    if (missing.length > 0) {
      setError(`Compila: ${missing.join(", ")}.`);
      return;
    }
    if (!canSave) return;
    const productField = register.fields.find((f) => f.type === "product");
    const product = productField ? findProductByName(products, values[productField.key]) : null;
    if (productField && strict && !product) {
      setError(`"${values[productField.key]}" non è tra gli articoli di magazzino: sceglilo dall'elenco.`);
      return;
    }
    const entry = recordRegisterEntry({
      registerType: register.id, values, reasons, correctiveNote: note,
      userId: session.user.uid, userName: session.name, controlId: control?.id || null,
    });
    const writes = [entry.saved];
    // Merce accettata (anche con riserva) → nuovo lotto in magazzino, da
    // cui partono scadenze e tracciabilità. La merce respinta resta solo
    // nel registro: non è mai entrata in magazzino.
    if (register.createsLot && values.outcome !== "respinto") {
      writes.push(createLot({
        origin: "ingresso", code: values.lot.trim(), product: values.product.trim(), supplierId: values.supplierId,
        productId: product?.id || null,
        unitCost: values.unitCost !== "" && values.unitCost != null ? Number(String(values.unitCost).replace(",", ".")) : (product?.unitCost ?? null),
        expiry: values.expiry || null, quantity: values.quantity || "", registerEntryId: entry.id,
        userId: session.user.uid, userName: session.name,
      }).saved);
    }
    // Il modulo si svuota subito (anche offline la voce è già nella cache
    // locale e nello storico qui sotto); un errore di scrittura viene
    // comunque segnalato.
    setValues(initialValues(register));
    setNote("");
    setSavedAt(new Date());
    Promise.all(writes).catch((err) => {
      console.error("[registro] Salvataggio non riuscito:", err);
      setSavedAt(null);
      setError("Salvataggio non riuscito. Riprova.");
    });
  };

  return (
    <form onSubmit={submit} className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.xl }} aria-label={`Nuova registrazione ${register.label}`}>
      <SectionTitle>Nuova registrazione</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", columnGap: SPACE.md }}>
        {register.fields.map((field) => (
          <div key={field.key} style={field.type === "textarea" ? { gridColumn: "1 / -1" } : undefined}>
            <Field label={`${field.label}${field.required ? " *" : ""}`}>
              <FieldInput
                id={`f-${field.key}`}
                field={field}
                value={values[field.key]}
                onChange={(v) => setValues((prev) => ({ ...prev, [field.key]: v }))}
                suppliers={suppliers}
                lots={lots}
                products={products}
              />
            </Field>
          </div>
        ))}
      </div>

      {needsNote && (
        <div style={{ background: "var(--danger-soft)", borderRadius: 10, padding: SPACE.md, marginBottom: SPACE.md }}>
          <div style={{ display: "flex", gap: 6, alignItems: "flex-start", color: "var(--danger)", fontSize: TYPE.small, fontWeight: 600, marginBottom: 6 }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>Non conforme: {reasons.join(" · ")}. Descrivi l'azione correttiva per registrarlo.</span>
          </div>
          <TextArea
            rows={2}
            aria-label="Azione correttiva"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Es. Prodotto ricotto fino a 80 °C al cuore"
          />
        </div>
      )}

      <ErrorLine>{error}</ErrorLine>
      <div style={{ display: "flex", alignItems: "center", gap: SPACE.md, flexWrap: "wrap" }}>
        <PrimaryButton type="submit" disabled={needsNote && !note.trim()}>
          <Save size={16} /> Registra
        </PrimaryButton>
        {savedAt && (
          <span role="status" style={{ display: "inline-flex", gap: 4, alignItems: "center", color: "var(--ok)", fontSize: TYPE.small, fontWeight: 600 }}>
            <Check size={14} /> Registrato
          </span>
        )}
      </div>
    </form>
  );
}

function EntryRow({ register, entry, suppliers, session }) {
  const [closing, setClosing] = useState(false);
  const isOpenNc = register.statusField && entry.values?.[register.statusField] === "aperta";
  const shown = register.fields.filter((f) => entry.values?.[f.key] !== "" && entry.values?.[f.key] !== undefined);

  return (
    <div className="hc-card hc-fade-in" style={{ padding: SPACE.md, marginBottom: SPACE.sm }} data-testid="register-entry">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: SPACE.sm, marginBottom: 6, flexWrap: "wrap" }}>
        <span style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>{formatDateTime(measuredAt(entry))} · {entry.userName}</span>
        <div style={{ display: "flex", gap: 6 }}>
          {register.statusField && (
            <StatusPill color={isOpenNc ? STATUS.waiting : STATUS.ok}>{isOpenNc ? "Aperta" : "Chiusa"}</StatusPill>
          )}
          {!register.statusField && (
            entry.nonConforming
              ? <StatusPill color={STATUS.danger}><AlertTriangle size={11} /> Non conforme</StatusPill>
              : <StatusPill color={STATUS.ok}><Check size={11} /> Conforme</StatusPill>
          )}
        </div>
      </div>
      {register.kind === "checklist" && (
        <div style={{ fontSize: TYPE.small, fontWeight: 600 }}>{register.summary(entry.values)}</div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", fontSize: TYPE.small }}>
        {shown.map((f) => (
          <span key={f.key}><span style={{ color: "var(--ink-soft)" }}>{f.label}:</span> <strong style={{ fontWeight: 600 }}>{displayValue(f, entry.values[f.key], { suppliers })}</strong></span>
        ))}
      </div>
      {entry.correctiveNote && (
        <div style={{ fontSize: TYPE.small, marginTop: 6, fontStyle: "italic", color: "var(--danger)" }}>
          {entry.reasons?.join(" · ")} — Azione correttiva: {entry.correctiveNote}
        </div>
      )}
      {entry.closedBy && (
        <div style={{ fontSize: TYPE.tiny, marginTop: 6, color: "var(--ink-soft)" }}>Chiusa da {entry.closedBy} il {formatDateTime(entry.closedAt)}</div>
      )}
      {isOpenNc && (
        <SecondaryButton
          style={{ marginTop: SPACE.sm }}
          disabled={closing}
          onClick={async () => {
            setClosing(true);
            try { await closeNonConformity(entry.id, { userName: session.name }); } finally { setClosing(false); }
          }}
        >
          <Lock size={14} /> Chiudi non conformità
        </SecondaryButton>
      )}
    </div>
  );
}

// Istruzioni del manuale per il controllo da cui si arriva (dashboard →
// riga del calendario): cosa fare, limite critico del CCP, riferimento.
function ControlBanner({ control, ccp }) {
  if (!control) return null;
  return (
    <div className="hc-card" role="note" aria-label="Istruzioni del manuale" style={{ padding: SPACE.md, marginBottom: SPACE.lg, borderLeft: "4px solid var(--accent)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: TYPE.body, marginBottom: 4 }}>
        <BookText size={15} color="var(--accent)" /> {control.title}
      </div>
      {control.instructions && <div style={{ fontSize: TYPE.body, lineHeight: 1.5 }}>{control.instructions}</div>}
      {ccp && (
        <div style={{ fontSize: TYPE.small, marginTop: 6 }}>
          <strong>{ccp.code || "CCP"} · {ccp.step}</strong> — limite critico: {ccp.criticalLimit}
          {ccp.correctiveAction && <> · azione correttiva: {ccp.correctiveAction}</>}
        </div>
      )}
      {control.manualRef && <div style={{ fontSize: TYPE.tiny, color: "var(--ink-soft)", marginTop: 4 }}>Manuale {control.manualRef}</div>}
    </div>
  );
}

export default function RegisterView({ registerId, controlId = null, planDoc = null, onBack }) {
  const session = useStaffSession();
  const customDefs = planCustomRegisters(planDoc);
  const register = useMemo(() => registerById(registerId, customDefs), [registerId, customDefs]);
  const limits = planLimits(planDoc);
  const control = planDoc?.plan?.controls?.find((c) => c.id === controlId) || null;
  const ccp = control?.ccpId ? planDoc?.plan?.ccp?.find((c) => c.id === control.ccpId) : null;
  const [entries, setEntries] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [lots, setLots] = useState([]);
  const [products, setProducts] = useState([]);
  const [inventory, setInventory] = useState({});
  const [filter, setFilter] = useState("tutte");

  useEffect(() => {
    if (!register) return undefined;
    return subscribeRecentEntries(register.id, setEntries, (err) => console.error("[registro] Errore lettura:", err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [register?.id]);
  useEffect(() => subscribeSuppliers(setSuppliers, (err) => console.error("[registro] Errore fornitori:", err)), []);
  useEffect(() => subscribeLots(setLots, (err) => console.error("[registro] Errore lotti:", err)), []);
  useEffect(() => subscribeProducts(setProducts, (err) => console.error("[registro] Errore articoli:", err)), []);
  useEffect(() => subscribeInventorySettings(setInventory, (err) => console.error("[registro] Errore impostazioni:", err)), []);

  const visible = useMemo(() => {
    if (filter === "non-conformi") return entries.filter((e) => e.nonConforming || e.values?.status === "aperta");
    return entries;
  }, [entries, filter]);

  if (!register && planDoc === undefined) return null; // registro del manuale: piano ancora in lettura
  if (!register) return <EmptyState title="Registro non trovato" />;
  if (session.status !== "ready") return null;
  const Icon = registerIcon(register.icon);

  return (
    <div className="hc-root">
      <TopBar title={register.label} onBack={onBack} />
      <div style={{ maxWidth: 760, margin: "0 auto", padding: SPACE.lg }}>
        <div style={{ display: "flex", gap: SPACE.sm, alignItems: "center", color: "var(--ink-soft)", fontSize: TYPE.small, marginBottom: SPACE.lg }}>
          <Icon size={16} color="var(--primary)" /> {register.description}
        </div>
        {register.fields.some((f) => f.type === "supplier") && suppliers.length === 0 && (
          <div style={{ fontSize: TYPE.small, color: "var(--warn)", marginBottom: SPACE.md }}>
            Nessun fornitore in anagrafica: chiedi all'amministratore di aggiungerlo in Anagrafica → Fornitori.
          </div>
        )}
        <ControlBanner control={control} ccp={ccp} />
        {register.kind === "checklist" ? (
          <ChecklistWizard register={register} session={session} control={control}
            todayEntries={entries.filter((e) => toDate(measuredAt(e)) >= startOfToday())} />
        ) : (
          <EntryForm register={register} session={session} suppliers={suppliers} lots={lots} limits={limits} control={control} products={products} strict={!!inventory?.strictIngredients} />
        )}

        <SectionTitle right={
          <div style={{ display: "flex", gap: 6 }}>
            <SecondaryButton aria-pressed={filter === "tutte"} onClick={() => setFilter("tutte")} style={{ minHeight: 36, fontSize: TYPE.small, fontWeight: filter === "tutte" ? 700 : 400 }}>Tutte</SecondaryButton>
            <SecondaryButton aria-pressed={filter === "non-conformi"} onClick={() => setFilter("non-conformi")} style={{ minHeight: 36, fontSize: TYPE.small, fontWeight: filter === "non-conformi" ? 700 : 400 }}>
              {register.statusField ? "Aperte" : "Non conformi"}
            </SecondaryButton>
          </div>
        }>Ultime registrazioni</SectionTitle>
        {visible.length === 0 ? (
          <EmptyState icon={Icon} title="Nessuna registrazione" message="Le voci compilate compariranno qui." />
        ) : (
          visible.map((entry) => <EntryRow key={entry.id} register={register} entry={entry} suppliers={suppliers} session={session} />)
        )}
      </div>
    </div>
  );
}
