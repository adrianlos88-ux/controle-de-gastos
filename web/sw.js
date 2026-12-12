/* Service worker: guarda o app para abrir sem internet (RF-49, RNF-03).
 * Os DADOS não passam por aqui: ficam no IndexedDB e a conversa com o porteiro/IA nunca é guardada em cache. */
const CACHE_VERSAO = 'cg-86719a495907';
const CASCA = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/comum.js', 'js/config.js', 'js/util.js', 'js/db.js', 'js/transporte.js', 'js/api.js', 'js/dados.js', 'js/calc.js', 'js/ui.js',
  'js/icones.js', 'js/main.js', 'js/ia.js', 'js/assistente-motor.js',
  'js/leitura/imagem.js', 'js/leitura/bibliotecas.js', 'js/leitura/qr.js', 'js/leitura/ocr.js',
  'js/telas/partes.js', 'js/telas/inicio.js', 'js/telas/mensal.js', 'js/telas/categoria.js', 'js/telas/lancar.js', 'js/telas/compras.js',
  'js/telas/assistente.js', 'js/telas/mais.js', 'js/telas/metas.js', 'js/telas/pessoas.js', 'js/telas/documentos.js', 'js/telas/aprendizado.js',
  'js/telas/ajustes.js', 'js/telas/pendencias.js', 'js/telas/lancamentos.js', 'js/telas/transcrever.js', 'js/telas/holerites.js', 'js/telas/melhorias.js', 'js/telas/entrada.js', 'js/telas/bloqueio.js',
  'icones/icone-192.png', 'icones/icone-512.png', 'icones/apple-touch-icon.png'
];
// bibliotecas de leitura (versão fixa): guardadas depois do primeiro uso num cache PRÓPRIO, que não é apagado quando o app
// atualiza (o leitor de notas tem ~20 MB; antes o celular baixaria tudo de novo a cada versão do app)
const CDN_PERMITIDO = /^https:\/\/cdn\.jsdelivr\.net\/npm\/jsqr@1\.4\.0\//;
const CACHE_LIBS = 'cglib-ocr-ppu6.11.0-ort1.26.0-v6tiny';
const VENDOR = /\/vendor\//;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_VERSAO).then((c) => c.addAll(CASCA)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((nomes) => Promise.all(nomes.filter((n) => (n !== CACHE_VERSAO && n.indexOf('cg-') === 0) || (n.indexOf('cglib-') === 0 && n !== CACHE_LIBS)).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return; // pedidos ao porteiro e à IA (POST) nunca são interceptados
  const url = new URL(req.url);
  if (url.origin === self.location.origin && VENDOR.test(url.pathname)) {
    e.respondWith(caches.open(CACHE_LIBS).then((c) => c.match(req).then((r) => r || fetch(req).then((resp) => {
      if (resp.ok && resp.type === 'basic') c.put(req, resp.clone());
      return resp;
    }))));
    return;
  }
  if (url.origin === self.location.origin) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req).then((resp) => {
      if (resp.ok && resp.type === 'basic') { const copia = resp.clone(); caches.open(CACHE_VERSAO).then((c) => c.put(req, copia)); }
      return resp;
    }).catch(() => (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
    return;
  }
  if (CDN_PERMITIDO.test(req.url)) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((resp) => {
      if (resp.ok) { const copia = resp.clone(); caches.open(CACHE_LIBS).then((c) => c.put(req, copia)); }
      return resp;
    })));
  }
});
