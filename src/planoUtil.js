// Planos das alunas (somente admin): rótulos, situação de cada plano e avisos de vencimento.
// Datas são 'AAAA-MM-DD' (date do Postgres), comparadas no fuso local para não "virar" o dia.
export const AVISO_DIAS = 7

export const PLANOS = [['mensal', 'Mensal'], ['trimestral', 'Trimestral'], ['semestral', 'Semestral'], ['outro', 'Outro']]
export const PLATAFORMAS = [['eduzz', 'Eduzz'], ['meli', 'Mercado Livre'], ['pix', 'PIX'], ['outro', 'Outra']]
export const FORMAS = [['pix', 'PIX'], ['cartao', 'Cartão'], ['transferencia', 'Transferência'], ['outro', 'Outra']]
export const MODALIDADES = [['avista', 'À vista'], ['parcelado', 'Parcelado'], ['recorrencia', 'Recorrência']]
const MESES = { mensal: 1, trimestral: 3, semestral: 6 }

const rot = (lista, v) => (lista.find(([k]) => k === v) || [null, v])[1]
export const nomePlano = p => (p.plano === 'outro' ? p.plano_outro || 'Outro' : rot(PLANOS, p.plano))
export const nomePlataforma = p => (p.plataforma === 'outro' ? p.plataforma_outro || 'Outra' : rot(PLATAFORMAS, p.plataforma))
export const nomeForma = p => rot(FORMAS, p.forma_pagamento)
export const nomeModalidade = p => (p.modalidade === 'parcelado' && p.parcelas ? `Parcelado em ${p.parcelas}×` : rot(MODALIDADES, p.modalidade))
// "Cartão · parcelado em 3× · Eduzz"
export const resumoPagamento = p => `${nomeForma(p)} · ${nomeModalidade(p).toLowerCase()} · ${nomePlataforma(p)}`

export const lerData = d => { const [a, m, dia] = String(d).slice(0, 10).split('-').map(Number); return new Date(a, m - 1, dia) }
export const hojeISO = (agora = new Date()) => agora.toLocaleDateString('sv-SE')
export const fmtDataPlano = d => lerData(d).toLocaleDateString('pt-BR')
export const diasAte = (d, agora = new Date()) => Math.round((lerData(d) - lerData(hojeISO(agora))) / 864e5)

// Término sugerido (só sugestão; o treinador confirma): início + duração do plano − 1 dia
export function sugerirFim(plano, inicio) {
  if (!MESES[plano] || !inicio) return ''
  const d = lerData(inicio); d.setMonth(d.getMonth() + MESES[plano]); d.setDate(d.getDate() - 1)
  return d.toLocaleDateString('sv-SE')
}

// Situação de UM plano: cancelado | futuro | ativo | vence (até AVISO_DIAS) | encerrado
export function situacaoPlano(p, agora = new Date()) {
  if (p.cancelado) return { estado: 'cancelado', texto: 'Cancelado' }
  const ini = diasAte(p.inicio, agora), fim = diasAte(p.fim, agora)
  if (ini > 0) return { estado: 'futuro', texto: `Começa em ${fmtDataPlano(p.inicio)}`, dias: fim }
  if (fim < 0) return { estado: 'encerrado', texto: `Encerrado em ${fmtDataPlano(p.fim)}`, dias: fim }
  if (fim <= AVISO_DIAS) return { estado: 'vence', texto: fim === 0 ? 'Vence hoje' : fim === 1 ? 'Vence amanhã' : `Vence em ${fim} dias`, dias: fim }
  return { estado: 'ativo', texto: `Ativo até ${fmtDataPlano(p.fim)}`, dias: fim }
}

// Plano que vale para a aluna: o não cancelado com o término mais distante (uma renovação já cadastrada "cobre" o anterior).
// Planos futuros (renovação que ainda vai começar) também cobrem: a aluna não precisa de aviso.
export function planoVigente(planos) {
  const validos = (planos || []).filter(p => !p.cancelado)
  if (!validos.length) return null
  return validos.reduce((a, b) => (b.fim > a.fim || (b.fim === a.fim && b.inicio > a.inicio) ? b : a))
}

// Avisos do painel: alunas ATIVAS cujo plano vigente vence em até AVISO_DIAS ou já venceu sem renovação.
// Alunas sem nenhum plano cadastrado não geram aviso (o controle começa quando o primeiro plano é registrado).
export function avisosPlanos(alunas, planos, agora = new Date()) {
  const porAluna = new Map()
  ;(planos || []).forEach(p => { if (!porAluna.has(p.aluna_id)) porAluna.set(p.aluna_id, []); porAluna.get(p.aluna_id).push(p) })
  const avisos = []
  ;(alunas || []).filter(a => a.ativa).forEach(a => {
    const p = planoVigente(porAluna.get(a.id))
    if (!p) return
    const s = situacaoPlano(p, agora)
    if (s.estado === 'vence' || s.estado === 'encerrado') avisos.push({ aluna: a, plano: p, situacao: s })
  })
  return avisos.sort((x, y) => x.situacao.dias - y.situacao.dias)
}

// Etiqueta curta para a lista de alunas e o cabeçalho da página da aluna
export function etiquetaPlano(p, agora = new Date()) {
  if (!p) return null
  const s = situacaoPlano(p, agora)
  if (s.estado === 'vence') return { tipo: 'destaque', texto: `Plano ${s.texto.toLowerCase()}` }
  if (s.estado === 'encerrado') return { tipo: 'destaque', texto: 'Plano vencido' }
  return null
}
