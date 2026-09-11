// Punto unico di inizializzazione della connessione Node-side agli
// emulatori Firebase, condiviso dagli helper di test che devono
// leggere/scrivere Firestore o autenticarsi fuori dal browser. Deve esistere
// UN SOLO punto che chiama connectAuthEmulator/connectFirestoreEmulator: la
// app Firebase è un singleton di processo (getApps()), quindi se due moduli
// diversi la inizializzano ciascuno per conto proprio, il secondo fallisce
// con "auth/emulator-config-failed".
import { initializeApp, getApps } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";

const app = getApps()[0] || initializeApp({ apiKey: "demo-key", projectId: "demo-haccp-test" });
export const auth = getAuth(app);
export const db = getFirestore(app);

if (!globalThis.__haccpEmulatorConnected) {
  connectAuthEmulator(auth, "http://localhost:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "localhost", 8080);
  globalThis.__haccpEmulatorConnected = true;
}
