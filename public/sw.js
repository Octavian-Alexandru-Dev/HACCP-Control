// Service worker minimo: l'app si apre anche senza rete (tablet in cucina
// con il wifi che cade). I dati non passano da qui: li gestisce la cache
// persistente di Firestore (firebase-db.js), che salva le registrazioni sul
// dispositivo e le invia al ritorno della connessione.
//
//  - pagina (navigazione): rete prima, copia in cache come riserva;
//  - file della build (/assets/…, con hash nel nome): cache prima;
//  - font Google: cache, aggiornata in background;
//  - tutto il resto (Firestore, Auth, Cloudinary): mai toccato.
const CACHE = "haccp-shell-v2";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/index.html"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (req.mode === "navigate" && url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("/index.html", copy));
          return res;
        })
        .catch(() => caches.match("/index.html"))
    );
    return;
  }

  if (url.origin === self.location.origin && url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      }))
    );
    return;
  }

  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      caches.match(req).then((hit) => {
        const network = fetch(req).then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        }).catch(() => hit);
        return hit || network;
      })
    );
  }
});

// Allarmi dei registri (scripts/push-alarms.js → Firebase Cloud Messaging,
// solo dati): la notifica la costruisce qui, uguale su ogni dispositivo.
// Toccandola si apre (o si porta davanti) l'app.
self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { data: { body: event.data && event.data.text() } }; }
  const d = payload.data || payload;
  const title = d.title || "HACCP";
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || "",
    tag: d.tag || "haccp",
    renotify: true,
    icon: "/icon-192.png",
    badge: "/favicon-32.png",
    data: { url: d.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (open) return open.focus().then((c) => (c && c.url !== target ? c.navigate(target) : c));
      return self.clients.openWindow(target);
    })
  );
});
