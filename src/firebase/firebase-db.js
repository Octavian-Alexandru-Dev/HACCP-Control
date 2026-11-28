// Firebase configuration — Firestore.
import { initializeApp } from "firebase/app";
import {
  initializeFirestore,
  connectFirestoreEmulator,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";

// Local emulator mode (Docker, see docker-compose.emulator.yml): used by
// `npm run dev:local` and the Playwright suite, so we never touch a real
// Firebase project and can run the app without real credentials. The
// VITE_FIREBASE_* values are ignored by the emulator: any placeholder works
// (see .env.example).
const USE_EMULATOR = import.meta.env.VITE_USE_FIREBASE_EMULATOR === "true";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const app = initializeApp(firebaseConfig);

// Persistent local cache (IndexedDB), multi-tab: the tablet in cucina often
// has a shaky connection during service, and a check must never be lost
// because the wifi dropped mid-shift. Writes made offline are queued and
// flushed automatically once the connection comes back, and reads keep
// working from the local cache in the meantime. persistentMultipleTabManager
// (not the single-tab version) so the app also works correctly if it's ever
// open in two tabs/windows of the same device at once.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

if (USE_EMULATOR) {
  connectFirestoreEmulator(db, "localhost", 8080);
}
