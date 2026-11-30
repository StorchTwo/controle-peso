// Service worker: permite instalar como app e abrir a tela mesmo com internet instável.
// Estratégia "rede primeiro": sempre tenta a versão mais nova; usa a cópia só se estiver sem internet.
// Dados de pacientes NUNCA são guardados aqui (as chamadas à planilha vão para outro domínio e não são interceptadas).
const CACHE = "controle-peso-v12";
const ARQUIVOS = ["./", "./index.html", "./css/style.css", "./js/store.js", "./js/app.js", "./manifest.webmanifest", "./icones/icone-192.png", "./icones/logo.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // só arquivos do próprio site
  e.respondWith(
    fetch(e.request)
      .then((resp) => {
        if (resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request.url.split("?")[0], copia));
        }
        return resp;
      })
      .catch(() => caches.match(e.request.url.split("?")[0]).then((r) => r || caches.match("./index.html")))
  );
});
