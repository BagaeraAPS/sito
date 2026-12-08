/* BagaeraPP: si apre anche senza rete (ultima versione vista), giochi compresi (29/11) */
const CACHE = "bagaerapp-v2";
/* Firebase e i caratteri vengono da altri siti (gstatic.com, fonts.googleapis.com): li metto da parte appena il service worker
   si installa. 8/12: «senza connessione l'app non si apriva proprio»: quei file arrivano come risposte «opache» (senza CORS,
   res.ok è falso) e prima non si salvavano mai, così senza rete mancava Firebase e l'app restava su «Arrivano i Bagai…».
   L'elenco lo scrive build.py prendendolo dalla pagina. */
const LIBRERIE = ["https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js", "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js", "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js", "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js", "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@75..125,400..800&display=swap"];
const salvabile = (res) => !!res && (res.ok || res.type === "opaque");
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    await c.addAll(["./", "./manifest.webmanifest"]).catch(() => {});
    await Promise.all(LIBRERIE.map((u) => c.match(u).then((x) => x || fetch(new Request(u, { mode: "no-cors" })).then((res) => (salvabile(res) ? c.put(u, res) : null))).catch(() => {})));
  }).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
const firma = (res) => res.headers.get("etag") || res.headers.get("last-modified") || res.headers.get("content-length") || "";
const diversa = (a, b) => { const x = firma(a), y = firma(b); return !!x && !!y && x !== y; };
const salva = (req, res) => { if (salvabile(res)) { const c = res.clone(); caches.open(CACHE).then((x) => x.put(req, c)); } return res; };
self.addEventListener("fetch", (e) => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url);
  /* i giochi (giochi.txt?v=<versione>): una versione non cambia mai, quindi se c'è in memoria non la riscarico;
     quando arriva una versione nuova tengo solo quella (il file pesa ~700 KB); senza rete e senza la versione giusta,
     meglio quella di prima che niente (29/11: giochi anche senza rete) */
  if (u.origin === location.origin && /^\/app\/giochi\.txt$/.test(u.pathname)) {
    e.respondWith(caches.match(r).then((x) => x || fetch(r).then(async (res) => {
      if (res && res.ok) {
        const c = await caches.open(CACHE); await c.put(r, res.clone());
        for (const k of await c.keys()) if (/\/giochi\.txt/.test(k.url) && k.url !== r.url) await c.delete(k);
      }
      return res;
    }).catch(() => caches.match(r, { ignoreSearch: true }).then((y) => y || Promise.reject(new Error("senza rete"))))));
  }
  else if (u.origin === location.origin && u.pathname.startsWith("/app/")) {
    /* l'app si apre subito dall'ultima copia salvata; intanto controllo se in rete ce n'è una nuova e, se sì, avviso */
    const copia = caches.match(r).then((x) => x || (r.mode === "navigate" ? caches.match("./") : undefined));
    const rete = fetch(r).then(async (res) => {
      if (res && res.ok) {
        const vecchia = await copia, c = await caches.open(CACHE); await c.put(r, res.clone());
        /* aspetto un attimo: la pagina che si sta aprendo deve essere pronta ad ascoltare */
        if (vecchia && r.mode === "navigate" && diversa(vecchia, res)) { await new Promise((ok) => setTimeout(ok, 2500)); (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).forEach((w) => w.postMessage({ tipo: "versione-nuova" })); }
      }
      return res;
    });
    e.respondWith(copia.then((x) => x || rete).catch(() => rete));
    e.waitUntil(rete.catch(() => {}));
  }
  else if (/gstatic\.com\/firebasejs\/|cdnjs\.cloudflare\.com\/ajax\/libs\/|fonts\.(googleapis|gstatic)\.com/.test(u.href)) e.respondWith(caches.match(r).then((x) => x || fetch(r).then((res) => salva(r, res))));
});

/* notifiche: le manda lo script del consiglio con Firebase Cloud Messaging */
self.addEventListener("push", (e) => {
  let j = {};
  try { j = e.data ? e.data.json() : {}; } catch (er) { j = { data: { testo: e.data ? e.data.text() : "" } }; }
  const d = j.data || (j.notification ? { titolo: j.notification.title, testo: j.notification.body } : j) || {};
  e.waitUntil(self.registration.showNotification(d.titolo || "BagaeraPP", {
    body: d.testo || "", icon: "/apple-touch-icon.png", badge: "/apple-touch-icon.png", lang: "it",
    tag: d.tag || undefined, data: { link: d.link || "" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL("./" + ((e.notification.data && e.notification.data.link) || ""), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope)) return (w.navigate ? w.navigate(url).catch(() => w) : Promise.resolve(w)).then((x) => (x || w).focus());
    return self.clients.openWindow(url);
  }));
});
