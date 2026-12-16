import { supabase } from './supabase'
import { estaOffline } from './offline'

// Modo offline, etapa 2: fila de envio das gravações do treino (criar a sessão, salvar séries e finalizar).
//  - Cada gravação tenta ir na hora. Sem conexão (ou com login aguardando renovação), ela fica guardada no aparelho
//    e é enviada sozinha, na ordem em que aconteceu, quando a conexão voltar.
//  - Se já há algo esperando na fila, a gravação nova entra no fim dela (a ordem nunca se inverte).
//  - Envio repetido não duplica: a sessão nasce com a identificação criada no aparelho (inserir de novo = já existe)
//    e as séries usam upsert pela mesma chave (sessão, exercício, número da série).
//  - Erro do servidor que não é falta de conexão (ex.: regra de acesso) não fica travando a fila: a gravação sai da
//    fila e vai para a lista de falhas, e a tela avisa.
// A fila é guardada por usuária (localStorage), para sobreviver ao app fechado.
const usuaria = () => { try { return localStorage.getItem('emteam-usuario') || 'anon' } catch { return 'anon' } }
const chaveFila = () => `emteam-fila:${usuaria()}`
const chaveFalhas = () => `emteam-fila-falhas:${usuaria()}`
const ler = k => { try { return JSON.parse(localStorage.getItem(k) || '[]') } catch { return [] } }
const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* armazenamento cheio: segue só na memória */ } }

export const novaId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16) }))

export const pendentes = () => ler(chaveFila())
export const falhas = () => ler(chaveFalhas())
function avisar() {
  try { window.dispatchEvent(new CustomEvent('emteam-fila', { detail: { pendentes: pendentes().length, falhas: falhas().length } })) } catch { /* sem janela */ }
}

// Falta de conexão ou login aguardando renovação: tenta de novo depois. Qualquer outro erro é definitivo.
export function ehTemporario(error, status) {
  if (!error) return false
  const m = `${error.message || ''} ${error.details || ''} ${error.code || ''}`
  return estaOffline() || status === 0 || status === 401 || status >= 500 || /fetch|network|Load failed|timeout|JWT|PGRST301/i.test(m)
}

async function executar(op) {
  const q = supabase.from(op.tabela)
  let r
  if (op.tipo === 'insert') r = await q.insert(op.dados)
  else if (op.tipo === 'upsert') r = await q.upsert(op.dados, { onConflict: op.onConflict })
  else if (op.tipo === 'update') r = await q.update(op.dados).match(op.filtro)
  else return { ok: true }
  if (!r.error) return { ok: true }
  if (op.tipo === 'insert' && r.error.code === '23505') return { ok: true }   // já tinha chegado antes
  return { ok: false, temporario: ehTemporario(r.error, r.status), error: r.error }
}

// Grava agora ou guarda na fila. Devolve { ok, naFila } ou { ok: false, error } (erro definitivo).
export async function enviar(op) {
  const item = { ...op, id: novaId(), em: new Date().toISOString() }
  if (pendentes().length) {            // já há coisa esperando: entra no fim, para manter a ordem
    guardarNaFila(item); esvaziar()
    return { ok: true, naFila: true }
  }
  const r = await executar(item)
  if (r.ok) return { ok: true, naFila: false }
  if (r.temporario) { guardarNaFila(item); return { ok: true, naFila: true } }
  return { ok: false, error: r.error }
}

// Mesma série (ou mesma finalização) ainda não enviada: a gravação nova substitui a antiga no mesmo lugar da fila.
// O resultado no banco é o mesmo (a última versão vale) e a fila não cresce a cada campo editado.
const mesmaChave = (a, b) => a.tabela === b.tabela && a.tipo === b.tipo && (
  (a.tipo === 'upsert' && a.onConflict && a.onConflict === b.onConflict && a.onConflict.split(',').every(c => String(a.dados?.[c]) === String(b.dados?.[c])))
  || (a.tipo === 'update' && JSON.stringify(a.filtro) === JSON.stringify(b.filtro)))
function guardarNaFila(item) {
  const fila = pendentes()
  // não mexe na primeira da fila se um envio estiver em andamento (ela pode já estar a caminho do servidor)
  const i = fila.findIndex((x, k) => !(enviando && k === 0) && mesmaChave(x, item))
  if (i >= 0) fila[i] = { ...fila[i], dados: item.tipo === 'update' ? { ...fila[i].dados, ...item.dados } : item.dados, em: item.em }
  else fila.push(item)
  gravar(chaveFila(), fila); avisar()
}

// Envia o que estiver na fila, um por vez, na ordem. Para no primeiro erro de conexão.
let enviando = null
export function esvaziar() {
  if (enviando) return enviando
  enviando = (async () => {
    try {
      for (;;) {
        const fila = pendentes()
        if (!fila.length) break
        const r = await executar(fila[0])
        if (!r.ok && r.temporario) break
        const resto = pendentes().filter(x => x.id !== fila[0].id)
        gravar(chaveFila(), resto)
        if (!r.ok) gravar(chaveFalhas(), [...falhas(), { ...fila[0], erro: r.error?.message || 'erro' }])
        avisar()
      }
    } finally { enviando = null; avisar() }
  })()
  return enviando
}

// O que ainda está na fila para uma sessão (para reabrir o treino sem internet com tudo o que foi feito)
export const pendentesDaSessao = sessaoId => pendentes().filter(x => (x.tabela === 'registros_series' && x.dados?.sessao_id === sessaoId) || (x.tabela === 'sessoes' && (x.dados?.id === sessaoId || x.filtro?.id === sessaoId)))

export function descartarFila() { gravar(chaveFila(), []); gravar(chaveFalhas(), []); avisar() }

// Envio automático: ao abrir o app, quando a conexão volta, ao voltar para o app e de tempos em tempos
let iniciado = false
export function iniciarFila() {
  if (iniciado || typeof window === 'undefined') return
  iniciado = true
  const tentar = () => { if (pendentes().length) esvaziar() }
  window.addEventListener('online', tentar)
  window.addEventListener('emteam-online', tentar)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tentar() })
  setInterval(tentar, 30000)
  setTimeout(tentar, 1500)
}

// Sessão aberta guardada no aparelho (treino iniciado sem internet): reabrir o mesmo treino continua a mesma sessão
const chaveAberta = treinoId => `emteam-sessao-aberta:${usuaria()}:${treinoId}`
export function sessaoAbertaLocal(treinoId) {
  try {
    const s = JSON.parse(localStorage.getItem(chaveAberta(treinoId)) || 'null')
    return s && Date.now() - new Date(s.iniciada_em).getTime() < 12 * 3600 * 1000 ? s : null
  } catch { return null }
}
export function guardarSessaoAberta(treinoId, sessao) { try { localStorage.setItem(chaveAberta(treinoId), JSON.stringify(sessao)) } catch { /* nada */ } }
export function esquecerSessaoAberta(treinoId) { try { localStorage.removeItem(chaveAberta(treinoId)) } catch { /* nada */ } }

// Treinos concluídos que ainda estão na fila (para a tela inicial já mostrar o dia como feito)
export function sessoesConcluidasNaFila() {
  const porId = {}
  pendentes().filter(x => x.tabela === 'sessoes').forEach(x => {
    const id = x.dados?.id || x.filtro?.id
    if (id) porId[id] = { ...(porId[id] || {}), ...x.dados, id }
  })
  return Object.values(porId).filter(x => x.finalizada_em && x.treino_id)
}
