// Questionário de atualização: conteúdo, disponibilidade e mensagem para o WhatsApp do treinador.
// O período de treino é a ficha ativa da aluna: começa na criação da ficha e termina na data de validade (validade_em).
// O questionário abre nos últimos 7 dias desse período e fica aberto até a aluna responder ou uma nova ficha ser ativada.
// Uma resposta por ficha. Depois de enviada, só muda se o treinador liberar a correção.

export const TITULO = 'QUESTIONÁRIO DE ATUALIZAÇÃO'
export const APRESENTACAO = 'Esse questionário é essencial pra ajustar seu treino de forma mais precisa, respeitando sua evolução e adaptação ao plano e exercícios, então responda com atenção e o máximo de detalhe possível (principalmente nas perguntas sobre exercícios). Além disso, não esqueça de enviar também suas fotos de atualização, pois elas são fundamentais pra avaliar sua evolução física e alinhar os próximos passos do treino.'

// Perguntas na ordem e com o texto exatos do questionário. "campo" é a chave em feedbacks.respostas.
export const PERGUNTAS = [
  { n: 1, campo: 'desafio', tipo: 'escala', texto: 'De 1 a 5, o quanto os treinos atuais ainda te desafiam?', min: '1: Muito fáceis', max: '5: No limite' },
  { n: 2, campo: 'progresso', tipo: 'opcoes', texto: 'Você conseguiu aumentar cargas ou repetições neste mês?',
    opcoes: [['sim', 'Sim'], ['nao', 'Não'], ['alguns', 'Em alguns exercícios']] },
  { n: 3, tipo: 'grupo', texto: 'Em quais EXERCÍCIOS você sentiu melhor evolução?', exemplo: 'Exemplo: carga, execução, estabilidade.',
    campos: [['evolucao_superiores', 'Superiores'], ['evolucao_inferiores', 'Inferiores']] },
  { n: 4, campo: 'pouca_evolucao', tipo: 'texto', texto: 'Em quais EXERCÍCIOS você sentiu pouca ou nenhuma evolução?', exemplo: 'Exemplo: carga, execução, estabilidade, desconforto, dor.' },
  { n: 5, campo: 'recuperacao', tipo: 'escala', texto: 'Como está seu nível de recuperação entre treinos do mesmo grupamento (em relação a dor e performance)?', min: '1: Ainda dolorida.', max: '5: 100% recuperada, sem dor.' },
  { n: 6, campo: 'duracao', tipo: 'opcoes', texto: 'Como está a duração das sessões na sua rotina atual?',
    opcoes: [
      ['acelerar', 'Preciso acelerar o treino pra conseguir.'],
      ['ajustado', 'Consigo fazer com calma e descansando bem, mas o tempo fica ajustado.'],
      ['mais', 'Conseguiria ficar mais um pouco ou aumentar o volume do treino.'],
    ] },
  { n: 7, campo: 'feedback', tipo: 'texto', texto: 'Feedback aberto (importante):', exemplo: 'Faça qualquer comentário sobre os treinos atuais ou pedidos para a atualização.' },
]

// Perguntas de escolha precisam de resposta; os campos abertos podem ficar em branco.
export const OBRIGATORIAS = ['desafio', 'progresso', 'recuperacao', 'duracao']
export const faltando = respostas => PERGUNTAS.filter(p => p.campo && OBRIGATORIAS.includes(p.campo) && (respostas[p.campo] === undefined || respostas[p.campo] === null || respostas[p.campo] === ''))

// ---------- Datas (sempre no dia local, formato AAAA-MM-DD) ----------
export const diaLocal = d => new Date(d).toLocaleDateString('sv-SE')
export function somarDias(dia, n) {
  const [a, m, d] = dia.split('-').map(Number)
  return diaLocal(new Date(a, m - 1, d + n, 12))
}
export const fmtDia = dia => { if (!dia) return ''; const [a, m, d] = dia.split('-'); return `${d}/${m}/${a}` }

export function periodoDaFicha(ficha) {
  if (!ficha || !ficha.validade_em) return null
  return { inicio: diaLocal(ficha.criado_em), fim: ficha.validade_em, abre: somarDias(ficha.validade_em, -6) }
}

// Situação do questionário para a ficha ativa da aluna:
//  sem_ficha | sem_fim (ficha sem data de validade) | aguardando (abre em "abre") | aberto | enviado | correcao (liberada pelo treinador)
export function situacao(ficha, feedback, hoje = diaLocal(new Date())) {
  if (!ficha) return { estado: 'sem_ficha' }
  const periodo = periodoDaFicha(ficha)
  if (!periodo) return { estado: 'sem_fim' }
  if (feedback) return { estado: feedback.correcao_liberada ? 'correcao' : 'enviado', periodo }
  if (hoje < periodo.abre) return { estado: 'aguardando', periodo }
  return { estado: 'aberto', periodo, atrasado: hoje > periodo.fim }
}

// ---------- Texto das respostas (WhatsApp e consulta do admin) ----------
export function textoResposta(p, respostas) {
  if (p.tipo === 'escala') {
    const v = respostas[p.campo]
    return v ? `${v} (${p.min} · ${p.max})` : '—'
  }
  if (p.tipo === 'opcoes') {
    const o = p.opcoes.find(([k]) => k === respostas[p.campo])
    return o ? o[1] : '—'
  }
  if (p.tipo === 'grupo') return p.campos.map(([k, rot]) => `${rot}: ${(respostas[k] || '').trim() || '—'}`).join('\n')
  return (respostas[p.campo] || '').trim() || '—'
}

export function mensagemWhatsApp({ nome, periodo, respostas, correcao = false }) {
  const linhas = [
    `*${TITULO}*${correcao ? ' (correção)' : ''}`,
    `Aluna: ${nome}`,
    periodo ? `Período: ${fmtDia(periodo.inicio)} a ${fmtDia(periodo.fim)}` : null,
    '',
    ...PERGUNTAS.flatMap(p => [`*${p.n}. ${p.texto}*`, textoResposta(p, respostas), '']),
  ].filter(l => l !== null)
  return linhas.join('\n').trim()
}

export const linkWhatsApp = (numero, texto) => `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`
