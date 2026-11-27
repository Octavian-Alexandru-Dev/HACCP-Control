// Strumenti di demo (generatore di dati fittizi) disponibili SOLO in un
// ambiente di demo: l'emulatore locale (npm run dev:local, test E2E) o un
// deploy dedicato da mostrare al cliente, costruito con VITE_DEMO_MODE=true
// e collegato a un progetto Firebase di demo.
//
// In quell'ambiente i dati generati sono identici in tutto e per tutto a
// quelli inseriti a mano, PDF compresi: il cliente vede l'app finale. Nel
// progetto di produzione del locale il generatore non esiste, perché lì
// letture inventate e indistinguibili finirebbero nei registri da mostrare
// all'ASL.
//
// Acceso da `npm run dev:local` e dalla suite E2E; spento in ogni build
// che non lo imposti esplicitamente (tests/production-build.spec.js lo
// verifica su una build "di produzione" collegata all'emulatore).
export const DEMO_TOOLS = import.meta.env.VITE_DEMO_MODE === "true";
