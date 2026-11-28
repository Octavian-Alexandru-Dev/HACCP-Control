// Unisce le regole del menù e quelle dell'HACCP in un solo file, perché le
// due app stanno nello stesso progetto Firebase e un database ha un solo
// file di regole. Ogni app tiene il suo blocco `match /databases/...` con le
// sue funzioni (visibili solo dentro il blocco): i permessi si sommano, quindi
// nessuna collezione deve comparire in entrambi (lo controlla questo script).
//   node scripts/merge-rules.js <menu.rules> <haccp.rules> <uscita>
import { readFileSync, writeFileSync } from "node:fs";

const [menuPath, haccpPath, outPath] = process.argv.slice(2);
if (!outPath) {
  console.error("uso: node scripts/merge-rules.js <menu.rules> <haccp.rules> <uscita>");
  process.exit(2);
}

// Corpo di `service cloud.firestore { ... }` (senza commenti di testa).
function body(path) {
  const src = readFileSync(path, "utf8");
  const start = src.indexOf("service cloud.firestore");
  if (start < 0) throw new Error(`${path}: manca "service cloud.firestore"`);
  const open = src.indexOf("{", start);
  const close = src.lastIndexOf("}");
  return src.slice(open + 1, close).replace(/^\n+|\s+$/g, "");
}

// Collezioni di primo livello dichiarate (esclusi i jolly).
function collections(text) {
  const names = new Set();
  for (const [, name] of text.matchAll(/^ {4}match \/([A-Za-z_][\w-]*)\//gm)) names.add(name);
  return names;
}

const menu = body(menuPath);
const haccp = body(haccpPath);
const shared = [...collections(menu)].filter((c) => collections(haccp).has(c));
if (shared.length) {
  console.error(`Collezioni in entrambe le app (i permessi si sommerebbero): ${shared.join(", ")}`);
  process.exit(1);
}

writeFileSync(outPath, `rules_version = '2';

// FILE GENERATO da scripts/merge-rules.js (repo HACCP-Control): non
// modificarlo qui. Le regole si cambiano nel repo di ogni app:
// masseria-menu-firebase/firestore.rules e HACCP-Control/firestore.rules.

service cloud.firestore {
  // ---------------------------------------------------------------- menù
${menu}

  // ---------------------------------------------------------------- HACCP
${haccp}
}
`);
console.log(`Regole unite in ${outPath}`);
