// Notifiche push degli allarmi dei registri (Impostazioni → Notifiche, solo
// responsabili). Questo file attiva il dispositivo: permesso del browser,
// token di Firebase Cloud Messaging, documento haccpPushTokens/{id} con chi
// lo usa. Gli allarmi li manda scripts/push-alarms.js (a mano o dal
// workflow programmato) e li mostra public/sw.js.
//
// Nell'emulatore (test, sviluppo locale) FCM non c'è: il token è finto,
// tutto il resto (permesso, documento, service worker) è vero.
import {
  collection, deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc,
} from "firebase/firestore";
import { app, db } from "../../firebase/firebase-db";

const USE_EMULATOR = import.meta.env.VITE_USE_FIREBASE_EMULATOR === "true";
const DEVICE_KEY = "hc-push-device"; // id del documento di questo dispositivo

export function pushSupported() {
  return typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
}

// iPhone/iPad: le notifiche web arrivano solo all'app aggiunta alla Home.
export function needsHomeScreen() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
  return ios && !standalone;
}

export function permission() {
  return pushSupported() ? Notification.permission : "unsupported";
}

function deviceName() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iPhone/iPad" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Dispositivo";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "browser";
  return `${os} · ${browser}`;
}

async function sha256(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

async function registration() {
  // Il service worker c'è già in produzione (main.jsx); in sviluppo e nei
  // test si registra qui, solo quando serve.
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (!existing) await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready;
}

function readDeviceId() {
  try { return localStorage.getItem(DEVICE_KEY); } catch { return null; }
}
function writeDeviceId(id) {
  try { if (id) localStorage.setItem(DEVICE_KEY, id); else localStorage.removeItem(DEVICE_KEY); } catch { /* solo comodità */ }
}

// true se questo dispositivo è attivo (documento presente e permesso dato).
export async function deviceEnabled() {
  const id = readDeviceId();
  if (!id || permission() !== "granted") return false;
  try {
    return (await getDoc(doc(db, "haccpPushTokens", id))).exists();
  } catch {
    return false;
  }
}

/** Attiva questo dispositivo. Restituisce l'id, o lancia un Error con il motivo leggibile. */
export async function enablePush(session) {
  if (!pushSupported()) throw new Error("Questo browser non riceve notifiche.");
  const result = await Notification.requestPermission();
  if (result !== "granted") {
    throw new Error(result === "denied"
      ? "Notifiche bloccate per questo sito: riattivale dalle impostazioni del browser, poi riprova."
      : "Permesso non dato: riprova e scegli «Consenti».");
  }
  const reg = await registration();
  let token;
  if (USE_EMULATOR) {
    token = `emulatore-${session.user.uid}-${Math.random().toString(36).slice(2)}`;
  } else {
    const { getMessaging, getToken } = await import("firebase/messaging");
    token = await getToken(getMessaging(app), { serviceWorkerRegistration: reg });
  }
  if (!token) throw new Error("Il servizio delle notifiche non ha risposto: riprova tra poco.");
  const id = await sha256(token);
  await setDoc(doc(db, "haccpPushTokens", id), {
    token, uid: session.user.uid, name: session.name || "", device: deviceName(), createdAt: serverTimestamp(),
  });
  writeDeviceId(id);
  return id;
}

export async function disablePush() {
  const id = readDeviceId();
  if (!USE_EMULATOR && pushSupported()) {
    try {
      const { getMessaging, deleteToken } = await import("firebase/messaging");
      await deleteToken(getMessaging(app));
    } catch (err) {
      console.error("[notifiche] Token non tolto da FCM:", err);
    }
  }
  if (id) await deleteDoc(doc(db, "haccpPushTokens", id));
  writeDeviceId(null);
}

// Notifica di prova mostrata dal service worker di questo dispositivo,
// come un allarme vero (stesso aspetto), senza passare dal server.
export async function testOnThisDevice() {
  const reg = await registration();
  await reg.showNotification("HACCP · notifica di prova", {
    body: "Così arrivano gli allarmi dei registri su questo dispositivo.",
    tag: "haccp-prova",
    icon: "/icon-192.png",
    data: { url: "/" },
  });
}

// Dispositivi che ricevono gli allarmi (lo vede l'admin).
export function subscribePushDevices(onChange, onError) {
  return onSnapshot(collection(db, "haccpPushTokens"), (snap) => onChange(snap.docs.map((d) => {
    const { token: _token, ...rest } = d.data();
    return { id: d.id, ...rest };
  })), onError);
}

export function currentDeviceId() {
  return readDeviceId();
}
