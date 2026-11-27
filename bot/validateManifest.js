// Verifica che un manifest rispetti l'interfaccia comune del bot
// (docs/bot/interfaccia-comune.md) nelle regole che lo JSON Schema
// (docs/bot/tool-manifest.schema.json) non può esprimere. Senza
// dipendenze: pensato per finire in un pacchetto condiviso tra le app.
export const INTERFACE_VERSION = "1.0";
export const VERBS = ["cerca", "leggi", "prepara", "conferma", "annulla", "riepilogo", "info"];
const NAME_RE = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/;

export function validateManifest(m) {
  const errors = [];
  const err = (msg) => errors.push(msg);
  if (!m || typeof m !== "object") return ["Il manifest non è un oggetto."];
  if (m.interfaceVersion !== INTERFACE_VERSION) err(`interfaceVersion: atteso "${INTERFACE_VERSION}"`);
  if (!/^[a-z][a-z0-9]{1,15}$/.test(m.app || "")) err("app: prefisso non valido");
  if (!/^\d+\.\d+\.\d+$/.test(m.appVersion || "")) err("appVersion: formato x.y.z");
  if (!Array.isArray(m.instructions) || m.instructions.length === 0) err("instructions: almeno una regola di dominio");
  if (!Array.isArray(m.tools)) return [...errors, "tools: deve essere un elenco"];

  const names = new Set();
  for (const [i, t] of m.tools.entries()) {
    const p = `tools[${i}]`;
    if (!NAME_RE.test(t.name || "") || t.name.length > 64) err(`${p}.name: "${t.name}" non rispetta <app>_<area>_<azione>`);
    else if (!t.name.startsWith(`${m.app}_`)) err(`${p}.name: "${t.name}" deve iniziare con "${m.app}_"`);
    else if (!VERBS.includes(t.name.split("_").pop())) err(`${p}.name: "${t.name}" deve finire con un verbo comune (${VERBS.join(", ")})`);
    if (names.has(t.name)) err(`${p}.name: "${t.name}" ripetuto`);
    names.add(t.name);
    if (!["read", "draft", "commit"].includes(t.kind)) err(`${p}.kind: read, draft o commit`);
    if (!t.description || t.description.length < 20) err(`${p}.description: troppo breve`);
    if (!Array.isArray(t.roles) || t.roles.length === 0) err(`${p}.roles: almeno un ruolo`);
    if (t.inputSchema?.type !== "object") err(`${p}.inputSchema: deve essere un oggetto JSON Schema di tipo "object"`);
    // Regola d'oro: solo la conferma della bozza scrive.
    if (t.kind === "commit" && t.name !== `${m.app}_bozza_conferma`) err(`${p}: solo ${m.app}_bozza_conferma può essere "commit"`);
    if (t.name?.endsWith("_prepara") && t.kind !== "draft") err(`${p}: uno strumento "prepara" deve essere "draft"`);
  }
  for (const required of ["info", "bozza_conferma", "bozza_annulla"]) {
    if (!names.has(`${m.app}_${required}`)) err(`manca lo strumento obbligatorio ${m.app}_${required}`);
  }
  const confirm = m.tools.find((t) => t.name === `${m.app}_bozza_conferma`);
  if (confirm && confirm.kind !== "commit") err(`${m.app}_bozza_conferma deve essere "commit"`);
  return errors;
}
