// Service worker do EM Team: guarda o app no aparelho para ele abrir mesmo sem internet.
//  - Página (HTML): rede primeiro; sem conexão, usa a última versão guardada. Assim uma versão nova do app
//    é carregada sempre que houver internet.
//  - Arquivos do app (JS/CSS com nome versionado, ícones e imagens): guardados no primeiro uso.
//  - Fonte (Google Fonts): usa a guardada e atualiza em segundo plano.
//  - Dados (Supabase) NÃO passam por aqui: o app guarda a própria cópia da ficha (offline.js).
const VERSAO = 'emteam-v1'
const ARQUIVOS = `${VERSAO}-arquivos`
const FONTES = `${VERSAO}-fontes`

// Na instalação, guarda a página e os arquivos que ela carrega (lidos do próprio index.html)
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(ARQUIVOS)
    try {
      const resp = await fetch('/', { cache: 'no-store' })
      if (resp.ok) {
        const html = await resp.clone().text()
        await cache.put('/', resp)
        const urls = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css|png|svg|ico|webmanifest))"/g)].map(m => m[1])
        await Promise.all([...new Set(urls)].map(u => cache.add(u).catch(() => {})))
      }
    } catch { /* sem internet na instalação: guarda nos próximos acessos */ }
    self.skipWaiting()
  })())
})

// Tira do aparelho os JS/CSS de versões antigas (os nomes mudam a cada versão do app)
async function limpar(resp) {
  try {
    const html = await resp.text()
    const atuais = new Set([...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css))"/g)].map(m => m[1]))
    if (!atuais.size) return
    const cache = await caches.open(ARQUIVOS)
    for (const req of await cache.keys()) {
      const p = new URL(req.url).pathname
      if (/\/assets\/.+\.(?:js|css)$/.test(p) && !atuais.has(p)) await cache.delete(req)
    }
  } catch { /* limpeza é opcional */ }
}

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (!k.startsWith(VERSAO)) await caches.delete(k)
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  // Fonte do Google: guardada, atualizada em segundo plano
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith((async () => {
      const cache = await caches.open(FONTES)
      const guardada = await cache.match(req)
      const rede = fetch(req).then(r => { if (r.ok || r.type === 'opaque') cache.put(req, r.clone()); return r }).catch(() => null)
      return guardada || (await rede) || Response.error()
    })())
    return
  }
  if (url.origin !== self.location.origin) return   // Supabase, YouTube etc.: direto na rede

  // Página: rede primeiro, cópia guardada sem conexão
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(ARQUIVOS)
      try {
        const r = await fetch(req)
        if (r.ok) { const copia = r.clone(); e.waitUntil(cache.put('/', copia.clone()).then(() => limpar(copia))) }
        return r
      } catch {
        return (await cache.match('/')) || Response.error()
      }
    })())
    return
  }

  // Arquivos do app: guardados no primeiro uso
  if (/\.(?:js|css|png|svg|ico|webmanifest|woff2?)$/.test(url.pathname)) {
    e.respondWith((async () => {
      const cache = await caches.open(ARQUIVOS)
      const guardado = await cache.match(req)
      if (guardado) return guardado
      try {
        const r = await fetch(req)
        if (r.ok) cache.put(req, r.clone())
        return r
      } catch {
        return Response.error()
      }
    })())
  }
})
