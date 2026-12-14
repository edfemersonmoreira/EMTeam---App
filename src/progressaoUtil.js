// "Dica do Emerson" (dupla progressão): só aparece quando a aluna chegou ao limite de repetições em TODAS as séries
// principais de um exercício, com a mesma carga. É uma orientação para o próximo treino: a prescrição não muda.
// Regras (qualquer dúvida = sem dica):
//  - só séries do tipo Principal (categorias_serie.principal); aquecimento, reconhecimento, backoff, dropset,
//    rest pause, cluster, myo-reps etc. não entram;
//  - todas as séries principais prescritas concluídas na mesma execução, cada uma com carga e repetições;
//  - a mesma carga em todas;
//  - faixa de repetições legível na prescrição ("8-10", "8 a 10" ou um número fixo como "10"); o limite é o maior
//    número da faixa (ou o próprio número fixo). Se houver blocos principais com limites diferentes, sem dica;
//  - todas as séries com repetições no limite ou acima.

export const TITULO_DICA = 'Dica do Emerson'
export const TEXTO_DICA = 'Você alcançou o limite de repetições em todas as séries! No próximo treino, pode experimentar um pequeno aumento de carga.'

// Limite superior da faixa prescrita: "8-10" → 10, "8 a 10" → 10, "10" → 10. Texto livre ("falha", vazio) → null.
export function limiteDaFaixa(txt) {
  const t = String(txt ?? '').trim().toLowerCase()
  let m = /^(\d{1,3})\s*(?:-|–|a|até)\s*(\d{1,3})$/.exec(t)
  if (m) { const a = +m[1], b = +m[2]; return b >= a && b > 0 ? b : null }
  m = /^(\d{1,3})$/.exec(t)
  return m && +m[1] > 0 ? +m[1] : null
}

const num = v => (v === null || v === undefined || v === '' ? NaN : Number(v))

// blocos: prescrição do exercício (treino_exercicio_series com categorias_serie { principal })
// registros: séries deste exercício numa única execução (com bloco_id e/ou categoria_id, numero_serie, carga_kg, repeticoes, concluida)
// Devolve { carga, reps: [..], limite } quando cabe a dica; senão null.
export function dicaDeProgressao(blocos, registros) {
  const principais = (blocos || []).filter(b => b && b.categorias_serie && b.categorias_serie.principal === true)
  if (!principais.length) return null
  const limites = new Set(principais.map(b => limiteDaFaixa(b.repeticoes)))
  if (limites.has(null) || limites.size !== 1) return null
  const limite = [...limites][0]
  const total = principais.reduce((s, b) => s + (Number(b.series) || 0), 0)
  if (!total) return null
  const idsBloco = new Set(principais.map(b => b.id).filter(Boolean))
  const idsCat = new Set(principais.map(b => b.categoria_id).filter(Boolean))
  const regs = (registros || []).filter(r => r && r.concluida === true && (
    r.bloco_id ? idsBloco.has(r.bloco_id) : (r.categoria_id ? idsCat.has(r.categoria_id) : false)))
  if (regs.length !== total || new Set(regs.map(r => r.numero_serie)).size !== total) return null
  const cargas = regs.map(r => num(r.carga_kg)), reps = regs.map(r => num(r.repeticoes))
  if (cargas.some(c => !(c > 0)) || reps.some(r => !(r >= 0))) return null
  if (cargas.some(c => Math.abs(c - cargas[0]) > 1e-9)) return null
  if (reps.some(r => r < limite)) return null
  const ordem = [...regs].sort((a, b) => a.numero_serie - b.numero_serie)
  return { carga: cargas[0], reps: ordem.map(r => num(r.repeticoes)), limite }
}

export const fmtCarga = c => `${String(Math.round(c * 100) / 100).replace('.', ',')} kg`
