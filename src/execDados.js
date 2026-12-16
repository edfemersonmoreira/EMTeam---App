import { supabase } from './supabase'
import { blocosDoExercicio, expandir, chaveUltimo } from './seriesUtil'
import { dicaDeProgressao } from './progressaoUtil'

// Consultas da tela de execução, num só lugar: a execução usa estas funções e a tela inicial as chama antes
// (com internet) para deixar cada treino guardado no aparelho. Como a consulta é exatamente a mesma, a cópia
// guardada (offline.js) é encontrada quando a aluna abre o treino sem internet.

// Prescrição do treino (exercícios, blocos e tipos de série). legado: banco antigo, sem tipos de série.
export async function buscarPrescricao(treinoId) {
  let te = await supabase.from('treino_exercicios')
    .select('*, exercicios(*), blocos:treino_exercicio_series(*, categorias_serie(nome, cor, principal))')
    .eq('treino_id', treinoId).order('ordem')
  let legado = false
  if (te.error) {
    legado = true
    te = await supabase.from('treino_exercicios').select('*, exercicios(*)').eq('treino_id', treinoId).order('ordem')
  }
  if (te.error) return { error: te.error, legado }
  const lista = te.data.map(it => { const blocos = blocosDoExercicio(it); return { ...it, blocos, slots: expandir(blocos) } })
  return { lista, legado }
}

// Última carga de cada exercício (por tipo de série) e a "Dica do Emerson" da última execução de cada um.
export async function buscarUltimos(alunaId, lista, sessaoAtual, legado = false) {
  const ids = lista.map(x => x.exercicio_id)
  if (!ids.length) return { ultimo: {}, dicas: {} }
  let q = supabase.from('registros_series')
    .select(legado ? 'exercicio_id, carga_kg, repeticoes, registrado_em, sessao_id, numero_serie, concluida' : 'exercicio_id, categoria_id, carga_kg, repeticoes, registrado_em, sessao_id, numero_serie, concluida, bloco_id')
    .eq('aluna_id', alunaId).in('exercicio_id', ids).eq('concluida', true)
  if (sessaoAtual) q = q.neq('sessao_id', sessaoAtual)
  const h = await q.order('registrado_em', { ascending: false }).limit(600)
  const ultimo = {}
  ;(h.data || []).forEach(x => { const k = chaveUltimo(x.exercicio_id, x.categoria_id); if (!ultimo[k]) ultimo[k] = x })
  const dicas = {}
  // Dica do Emerson do último treino: a última execução de cada exercício (fora checks retroativos) chegou ao limite
  // de repetições em todas as séries principais, com a mesma carga? Só leitura; nada é gravado.
  if (legado || h.error) return { ultimo, dicas }
  const ultSessao = {}
  ;(h.data || []).forEach(x => { if (!ultSessao[x.exercicio_id]) ultSessao[x.exercicio_id] = x.sessao_id })
  const sess = [...new Set(Object.values(ultSessao))]
  if (!sess.length) return { ultimo, dicas }
  const rt = await supabase.from('sessoes').select('id, retroativo').in('id', sess)
  if (rt.error) return { ultimo, dicas }
  const retro = new Set((rt.data || []).filter(x => x.retroativo).map(x => x.id))
  lista.forEach(ex => {
    const sid = ultSessao[ex.exercicio_id]
    if (!sid || retro.has(sid) || dicas[ex.exercicio_id]) return
    const dica = dicaDeProgressao(ex.blocos, (h.data || []).filter(x => x.exercicio_id === ex.exercicio_id && x.sessao_id === sid))
    if (dica) dicas[ex.exercicio_id] = dica
  })
  return { ultimo, dicas }
}

// Guarda no aparelho tudo o que a execução precisa para os treinos indicados (chamado com internet).
export async function guardarTreinosOffline(alunaId, treinoIds) {
  for (const id of treinoIds || []) {
    try {
      const p = await buscarPrescricao(id)
      if (!p.error) await buscarUltimos(alunaId, p.lista, null, p.legado)
    } catch { /* sem conexão: fica para a próxima vez */ }
  }
}
