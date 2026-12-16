// Modo offline (etapa 1: ver o treino sem internet).
// Camada única entre o app e o Supabase (fetch do cliente):
//  - leituras (GET) que dão certo são guardadas no aparelho (Cache Storage), separadas por usuária;
//  - sem conexão (ou conexão que não responde), a leitura devolve a última cópia guardada daquela mesma consulta;
//  - gravações não passam por aqui (continuam indo direto; o registro offline é a etapa 2).
// O app avisa quando está mostrando a cópia guardada (eventos 'emteam-offline' / 'emteam-online').
const CACHE = 'emteam-dados-v1'
const LIMITE_MS = 8000   // conexão muito fraca: depois disso, usa a cópia guardada (se houver)
let offline = false
export const estaOffline = () => offline
function marcar(v) {
  if (offline === v) return
  offline = v
  try { window.dispatchEvent(new Event(v ? 'emteam-offline' : 'emteam-online')) } catch { /* sem janela */ }
}

// Dono da consulta (sub do token): a cópia de uma usuária nunca é usada para outra no mesmo aparelho
function dono(headers) {
  try {
    const h = headers instanceof Headers ? headers : new Headers(headers || {})
    const tok = (h.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const corpo = JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    if (corpo.sub) return corpo.sub
  } catch { /* token sem dados de usuária */ }
  // Sem login válido (ex.: login vencido e sem internet para renovar): usa a última usuária deste aparelho.
  // As cópias são apagadas ao sair da conta, então nunca são de outra pessoa.
  try { return localStorage.getItem('emteam-usuario') || 'anon' } catch { return 'anon' }
}
const chave = (url, quem) => `https://emteam.local/${encodeURIComponent(quem)}?u=${encodeURIComponent(url)}`
const temCache = () => typeof caches !== 'undefined'

async function guardada(url, quem) {
  if (!temCache()) return null
  try { const c = await caches.open(CACHE); return await c.match(chave(url, quem)) } catch { return null }
}

export async function fetchOffline(input, init = {}) {
  const url = typeof input === 'string' ? input : input.url
  const metodo = (init.method || (typeof input !== 'string' && input.method) || 'GET').toUpperCase()
  const ehLeitura = metodo === 'GET' && /\/rest\/v1\//.test(url)
  if (!ehLeitura) {
    try { const r = await fetch(input, init); marcar(false); return r } catch (e) { marcar(true); throw e }
  }
  const quem = dono(init.headers || (typeof input !== 'string' ? input.headers : null))
  const copia = guardada(url, quem)
  let resp
  try {
    const rede = fetch(input, init)
    // Conexão fraca: se demorar demais e houver cópia, usa a cópia (a resposta da rede ainda atualiza a cópia depois)
    resp = await Promise.race([rede, new Promise(res => setTimeout(() => res(null), LIMITE_MS))])
    if (resp === null) {
      const c = await copia
      if (c) { marcar(true); rede.then(r => salvar(url, quem, r)).catch(() => {}); return marcarResposta(c) }
      resp = await rede
    }
  } catch (e) {
    const c = await copia
    if (c) { marcar(true); return marcarResposta(c) }
    marcar(true)
    throw e
  }
  marcar(false)
  if (resp.ok) salvar(url, quem, resp.clone())
  return resp
}

// Só as contas de aluna guardam cópia (o painel do treinador não precisa funcionar sem internet)
const guardaCopias = () => { try { return localStorage.getItem('emteam-copia-offline') === '1' } catch { return false } }
export function definirCopiaOffline(ligada) {
  try { if (ligada) localStorage.setItem('emteam-copia-offline', '1'); else localStorage.removeItem('emteam-copia-offline') } catch { /* sem armazenamento */ }
  if (!ligada) limparDadosOffline()
}

async function salvar(url, quem, resp) {
  if (!temCache() || !resp || !resp.ok || !guardaCopias()) return
  try { const c = await caches.open(CACHE); await c.put(chave(url, quem), resp) } catch { /* armazenamento cheio ou indisponível */ }
}
// Cópia guardada devolvida como resposta normal (o Supabase lê corpo e cabeçalhos como sempre)
function marcarResposta(c) {
  const h = new Headers(c.headers); h.set('x-emteam-offline', '1')
  return new Response(c.body, { status: c.status, statusText: c.statusText, headers: h })
}

// Apaga as cópias ao sair da conta (o aparelho pode ser compartilhado)
export async function limparDadosOffline() {
  if (!temCache()) return
  try { await caches.delete(CACHE) } catch { /* nada a fazer */ }
}

// Registra o service worker (só no app publicado; no desenvolvimento atrapalharia as atualizações)
export function registrarServiceWorker() {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}
