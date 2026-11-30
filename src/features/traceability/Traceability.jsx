// Magazzino lotti, scadenze e tracciabilità in un'unica schermata.
//
//  - Scadenze: filtro "In scadenza / Scaduti" sui lotti disponibili, con
//    badge di stato testuale (mai solo colore). Un lotto scaduto si chiude
//    come "Smaltito", uno finito come "Esaurito": non si cancella mai.
//  - Tracciabilità: ricerca istantanea per codice lotto, prodotto o
//    fornitore; il dettaglio mostra la catena completa — da dove viene
//    (fornitore, registrazione di accettazione, lotti degli ingredienti) e
//    dove è finito (produzioni che lo hanno usato).
import React, { useState, useEffect, useMemo } from "react";
import { Search, Tag, PackageX, PackageCheck, ArrowLeft, Boxes, Undo2 } from "lucide-react";
import {
  TopBar, TextInput, TextArea, Field, PrimaryButton, SecondaryButton, EmptyState, StatusPill, Chip, ChipRow, SectionTitle,
  formatDateTime, measuredAt, STATUS, TYPE, SPACE,
} from "../../ui/shared";
import { useStaffSession } from "../../staff/staff-shared";
import { subscribeLots, searchLots, lotsUsing, expiryState, daysToExpiry, setLotStatus, LOT_STATUSES } from "./lots";
import { recallChain, recallNonConformity } from "../../core/lotLogic.js";
import { recordRegisterEntry } from "../registers/registerEntries";
import { subscribeSuppliers } from "../catalog/suppliers";
import { ALLERGENS } from "../catalog/recipes";
import { openLabel, labelFromLot } from "./labels";
import { displayValue } from "../../core/registers";
import { planLimits } from "../plan/plan";
import { subscribeProducts, formatEuro } from "../catalog/products";

const fmtDate = (iso) => displayValue({ type: "date" }, iso);

function ExpiryPill({ lot, warningDays }) {
  const state = expiryState(lot, new Date(), warningDays);
  const days = daysToExpiry(lot.expiry);
  if (state === "chiuso") return <StatusPill color={STATUS.idle}>{LOT_STATUSES.find((s) => s.id === lot.status)?.label}</StatusPill>;
  if (state === "scaduto") return <StatusPill color={STATUS.danger}>Scaduto</StatusPill>;
  if (state === "in-scadenza") return <StatusPill color={STATUS.waiting}>{days === 0 ? "Scade oggi" : `Scade tra ${days} g`}</StatusPill>;
  if (state === "nd") return <StatusPill color={STATUS.info}>Senza scadenza</StatusPill>;
  return <StatusPill color={STATUS.ok}>Valido</StatusPill>;
}

function LotRow({ lot, supplierName, onOpen, warningDays }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="hc-card hc-row hc-btn"
      data-testid="lot-row"
      style={{ width: "100%", textAlign: "left", padding: SPACE.md, marginBottom: SPACE.sm, cursor: "pointer", display: "flex", gap: SPACE.md, alignItems: "center", color: "var(--ink)" }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: TYPE.body }}>{lot.product}</div>
        <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>
          Lotto {lot.code} · {lot.origin === "produzione" ? "Produzione interna" : supplierName || "Fornitore"}
          {lot.expiry ? ` · scad. ${fmtDate(lot.expiry)}` : ""}
        </div>
      </div>
      <ExpiryPill lot={lot} warningDays={warningDays} />
    </button>
  );
}

function LotDetail({ lot, lots, suppliers, products, session, onBack, onOpen, warningDays }) {
  const supplier = suppliers.find((s) => s.id === lot.supplierId);
  const product = lot.productId ? products.find((p) => p.id === lot.productId) : null;
  const usedIn = lotsUsing(lots, lot.id);
  const [busy, setBusy] = useState(false);

  const close = async (status) => {
    setBusy(true);
    try { await setLotStatus(lot.id, status, { userName: session.name }); } finally { setBusy(false); }
  };

  // Ritiro (manuale § 7.5): lotto e produzioni che lo contengono diventano
  // invendibili, e una non conformità aperta ne tiene traccia.
  const [recalling, setRecalling] = useState(false);
  const [reason, setReason] = useState("");
  const downstream = recallChain(lots, lot.id);
  const recall = async () => {
    setBusy(true);
    try {
      recordRegisterEntry({
        registerType: "nonconformita", values: recallNonConformity(lot, downstream, reason), reasons: [],
        userId: session.user.uid, userName: session.name, lotId: lot.id,
      });
      await Promise.all([lot, ...downstream]
        .filter((l) => l.status !== "ritirato")
        .map((l) => setLotStatus(l.id, "ritirato", { userName: session.name })));
      setRecalling(false);
    } finally { setBusy(false); }
  };

  return (
    <div>
      <SecondaryButton onClick={onBack} style={{ marginBottom: SPACE.md }}><ArrowLeft size={15} /> Tutti i lotti</SecondaryButton>
      <div className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.lg }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: SPACE.md, alignItems: "flex-start", marginBottom: SPACE.sm }}>
          <div>
            <div className="hc-display" style={{ fontSize: TYPE.heading }}>{lot.product}</div>
            <div style={{ fontSize: TYPE.body, fontWeight: 600 }}>Lotto {lot.code}</div>
          </div>
          <ExpiryPill lot={lot} warningDays={warningDays} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "6px 16px", fontSize: TYPE.small }}>
          <span><span style={{ color: "var(--ink-soft)" }}>Origine:</span> {lot.origin === "produzione" ? "Produzione interna" : "Ingresso merce"}</span>
          {supplier && <span><span style={{ color: "var(--ink-soft)" }}>Fornitore:</span> {supplier.name}</span>}
          <span data-testid="lot-product-link"><span style={{ color: "var(--ink-soft)" }}>Articolo di magazzino:</span> {product ? product.name : "non collegato"}</span>
          {lot.unitCost != null && <span><span style={{ color: "var(--ink-soft)" }}>Prezzo:</span> {formatEuro(lot.unitCost)}{product ? `/${product.baseUnit}` : ""}</span>}
          {lot.cost != null && <span><span style={{ color: "var(--ink-soft)" }}>Food cost produzione:</span> {formatEuro(lot.cost)}</span>}
          <span><span style={{ color: "var(--ink-soft)" }}>Scadenza:</span> {lot.expiry ? fmtDate(lot.expiry) : "—"}</span>
          {lot.quantity && <span><span style={{ color: "var(--ink-soft)" }}>Quantità:</span> {lot.quantity}</span>}
          <span><span style={{ color: "var(--ink-soft)" }}>Registrato:</span> {formatDateTime(measuredAt(lot))} · {lot.userName}</span>
          {lot.statusBy && <span><span style={{ color: "var(--ink-soft)" }}>Chiuso da:</span> {lot.statusBy}</span>}
        </div>
        {lot.allergens?.length > 0 && (
          <div style={{ fontSize: TYPE.small, marginTop: SPACE.sm }}>
            <span style={{ color: "var(--ink-soft)" }}>Allergeni:</span> <strong>{lot.allergens.map((a) => ALLERGENS.find((x) => x.id === a)?.label || a).join(", ")}</strong>
          </div>
        )}
        <div style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap", marginTop: SPACE.lg }}>
          {lot.origin === "produzione" && <SecondaryButton onClick={() => openLabel(labelFromLot(lot))}><Tag size={15} /> Ristampa etichetta</SecondaryButton>}
          {lot.status === "disponibile" && (
            <>
              <SecondaryButton disabled={busy} onClick={() => close("esaurito")}><PackageCheck size={15} /> Segna esaurito</SecondaryButton>
              <SecondaryButton disabled={busy} onClick={() => close("smaltito")}><PackageX size={15} /> Segna smaltito</SecondaryButton>
            </>
          )}
          {lot.status !== "ritirato" && !recalling && (
            <SecondaryButton disabled={busy} onClick={() => setRecalling(true)}><Undo2 size={15} /> Ritira prodotto</SecondaryButton>
          )}
        </div>
        {recalling && (
          <div role="group" aria-label="Ritiro prodotto" style={{ marginTop: SPACE.lg, borderTop: "1px solid var(--line)", paddingTop: SPACE.md }}>
            <p style={{ fontSize: TYPE.small, marginTop: 0 }}>
              Il lotto diventa invendibile{downstream.length > 0 ? ` insieme a ${downstream.length === 1 ? "1 produzione" : `${downstream.length} produzioni`} che lo contengono: ${downstream.map((l) => l.product).join(", ")}` : ""}.
              Si apre una non conformità. Avvisa il fornitore o produttore e, se il rischio è rilevante, l'ASP.
            </p>
            <Field label="Motivo del ritiro *">
              <TextArea id="recall-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Segnalazione del fornitore: richiamo per Listeria" />
            </Field>
            <div style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap", marginTop: SPACE.sm }}>
              <PrimaryButton disabled={busy || !reason.trim()} onClick={recall}>Conferma il ritiro</PrimaryButton>
              <SecondaryButton disabled={busy} onClick={() => setRecalling(false)}>Annulla</SecondaryButton>
            </div>
          </div>
        )}
      </div>

      {lot.origin === "produzione" && (
        <>
          <SectionTitle>Ingredienti (a monte)</SectionTitle>
          {(lot.ingredients || []).length === 0 ? <EmptyState title="Nessun ingrediente registrato" /> : lot.ingredients.map((ing) => {
            const src = lots.find((l) => l.id === ing.lotId);
            return src ? (
              <LotRow key={ing.name} lot={src} supplierName={suppliers.find((s) => s.id === src.supplierId)?.name} onOpen={() => onOpen(src.id)} warningDays={warningDays} />
            ) : (
              <div key={ing.name} className="hc-card" style={{ padding: SPACE.md, marginBottom: SPACE.sm, fontSize: TYPE.small }}>
                {ing.name}{ing.qty != null ? ` · ${String(Math.round(ing.qty * 1000) / 1000).replace(".", ",")} ${ing.unit || ""}` : ""} · <span style={{ color: "var(--ink-soft)" }}>nessun lotto collegato</span>
              </div>
            );
          })}
        </>
      )}
      <SectionTitle>Usato in (a valle)</SectionTitle>
      {usedIn.length === 0 ? (
        <EmptyState title="Non ancora usato in produzioni" />
      ) : usedIn.map((l) => <LotRow key={l.id} lot={l} onOpen={() => onOpen(l.id)} warningDays={warningDays} />)}
    </div>
  );
}

const FILTERS = [
  { id: "disponibili", label: "In magazzino" },
  { id: "in-scadenza", label: "In scadenza" },
  { id: "scaduti", label: "Scaduti" },
  { id: "tutti", label: "Tutti" },
];

export default function Traceability({ onBack, initialFilter = "disponibili", planDoc = null }) {
  // Preavviso di scadenza dal manuale del locale, se c'è (default 3 giorni).
  const warningDays = planLimits(planDoc).expiryWarningDays;
  const session = useStaffSession();
  const [lots, setLots] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState(initialFilter);
  const [openId, setOpenId] = useState(null);

  useEffect(() => subscribeLots(setLots, (err) => console.error("[lotti] Errore lettura:", err)), []);
  useEffect(() => subscribeSuppliers(setSuppliers, (err) => console.error("[lotti] Errore fornitori:", err)), []);
  useEffect(() => subscribeProducts(setProducts, (err) => console.error("[lotti] Errore articoli:", err)), []);

  const visible = useMemo(() => {
    let list = searchLots(lots, q, { suppliers });
    if (filter === "disponibili") list = list.filter((l) => l.status === "disponibile");
    if (filter === "in-scadenza") list = list.filter((l) => expiryState(l, new Date(), warningDays) === "in-scadenza");
    if (filter === "scaduti") list = list.filter((l) => expiryState(l, new Date(), warningDays) === "scaduto");
    return list;
  }, [lots, q, filter, suppliers, warningDays]);

  if (session.status !== "ready") return null;
  const openLot = lots.find((l) => l.id === openId);

  return (
    <div className="hc-root">
      <TopBar title="Lotti e tracciabilità" onBack={onBack} />
      <div style={{ maxWidth: 760, margin: "0 auto", padding: SPACE.lg }}>
        {openLot ? (
          <LotDetail lot={openLot} lots={lots} suppliers={suppliers} products={products} session={session} onBack={() => setOpenId(null)} onOpen={setOpenId} warningDays={warningDays} />
        ) : (
          <>
            <div style={{ position: "relative", marginBottom: SPACE.md }}>
              <Search size={16} style={{ position: "absolute", left: 12, top: 14, color: "var(--ink-soft)" }} />
              <TextInput
                aria-label="Cerca lotto"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Cerca per lotto, prodotto o fornitore"
                style={{ paddingLeft: 36 }}
              />
            </div>
            <ChipRow>
              {FILTERS.map((f) => <Chip key={f.id} selected={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</Chip>)}
            </ChipRow>
            {visible.length === 0 ? (
              <EmptyState icon={Boxes} title="Nessun lotto" message={q ? "Nessun risultato per questa ricerca." : "I lotti nascono dall'Accettazione merce e dalle Produzioni."} />
            ) : visible.map((lot) => (
              <LotRow key={lot.id} lot={lot} supplierName={suppliers.find((s) => s.id === lot.supplierId)?.name} onOpen={() => setOpenId(lot.id)} warningDays={warningDays} />
            ))}
          </>
        )}
      </div>
    </div>
  );
}
