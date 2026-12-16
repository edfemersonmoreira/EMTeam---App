import { createClient } from '@supabase/supabase-js'
import { fetchOffline } from './offline'
// fetchOffline: leituras guardadas no aparelho para o app abrir o treino sem internet (offline.js)
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  { global: { fetch: (...a) => fetchOffline(...a) } }
)

// ---------- Modo "Visualizar como aluna" ----------
// O admin vê o app da aluna dentro de uma moldura (iframe com ?visualizar=<id da aluna>). Nesse modo, nenhuma
// gravação chega ao banco: insert, update, upsert, delete, funções que alteram dados e envio de arquivos são
// recusados aqui mesmo, antes de qualquer requisição. As leituras continuam normais, para mostrar os dados reais.
// A trava só é ligada depois de confirmar que quem está logado é admin (ativarVisualizacao, em App.jsx).
export const MSG_VISUALIZACAO = 'Modo visualização: nada é salvo.'
export const idVisualizacao = (() => {
  try { return new URLSearchParams(window.location.search).get('visualizar') || null } catch { return null }
})()
const estado = { ativo: false }
export const emVisualizacao = () => estado.ativo
export function ativarVisualizacao() { estado.ativo = true }

// Resposta recusada que aceita qualquer encadeamento (.select().single().eq()...) e resolve com erro
function recusado() {
  const resultado = { data: null, error: { message: MSG_VISUALIZACAO, code: 'VISUALIZACAO' }, count: null, status: 403 }
  const p = new Proxy(function () {}, {
    get: (_, prop) => {
      if (prop === 'then') return (ok, falha) => Promise.resolve(resultado).then(ok, falha)
      if (prop === 'catch' || prop === 'finally') return fn => Promise.resolve(resultado)[prop](fn)
      return () => p
    },
    apply: () => p,
  })
  return p
}
const ESCRITA = ['insert', 'update', 'upsert', 'delete']
const RPC_LEITURA = new Set(['agora'])   // funções que só leem
const fromOriginal = supabase.from.bind(supabase)
supabase.from = tabela => {
  const q = fromOriginal(tabela)
  if (!estado.ativo) return q
  ESCRITA.forEach(m => { q[m] = () => recusado() })
  return q
}
const rpcOriginal = supabase.rpc.bind(supabase)
supabase.rpc = (fn, ...args) => (estado.ativo && !RPC_LEITURA.has(fn) ? recusado() : rpcOriginal(fn, ...args))
const storageOriginal = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(supabase), 'storage')
if (storageOriginal && storageOriginal.get) {
  Object.defineProperty(supabase, 'storage', {
    get() {
      const s = storageOriginal.get.call(supabase)
      if (!estado.ativo) return s
      const fromBucket = s.from.bind(s)
      s.from = bucket => {
        const b = fromBucket(bucket)
        ;['upload', 'update', 'remove', 'move', 'copy'].forEach(m => { b[m] = () => recusado() })
        return b
      }
      return s
    },
  })
}
