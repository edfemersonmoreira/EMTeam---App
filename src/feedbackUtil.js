// Questionário de atualização: conteúdo, disponibilidade e mensagem para o WhatsApp do treinador.
// O período de treino é a ficha ativa da aluna: começa na criação da ficha e termina na data de validade (validade_em).
// O questionário abre nos últimos 7 dias desse período e fica aberto até a aluna responder ou uma nova ficha ser ativada.
// Uma resposta por ficha. Depois de enviada, só muda se o treinador liberar a correção.

export const TITULO = 'QUESTIONÁRIO DE ATUALIZAÇÃO'
export const APRESENTACAO = 'Esse questionário é essencial pra ajustar seu treino de forma mais precisa, respeitando sua evolução e adaptação ao plano e exercícios, então responda com atenção e o máximo de detalhe possível (principalmente nas perguntas sobre exercícios). Além disso, não esqueça de enviar também suas fotos de atualização, pois elas são fundamentais pra avaliar sua evolução física e alinhar os próximos passos do treino.'

// Perguntas do questionário geral (versão 2). "campo" é a chave em feedbacks.respostas (respostas.versao = 2).
// As escalas de 1 a 5 usam a barra deslizante (EscalaDeslizante); a duração usa opções.
export const PERGUNTAS = [
  { n: 1, campo: 'desafio', tipo: 'escala', texto: 'Como você avalia o nível de desafio dos treinos atuais?', min: 'Muito fácil', max: 'Muito próximo do meu limite' },
  { n: 2, campo: 'recuperacao', tipo: 'escala', texto: 'Como está sua recuperação entre sessões que trabalham o mesmo grupo muscular?', min: 'Ainda sinto bastante dor ou cansaço', max: 'Estou totalmente recuperada, sem dores' },
  { n: 3, campo: 'duracao', tipo: 'opcoes', texto: 'Como você avalia a duração das sessões?',
    opcoes: [
      ['acelerar', 'Preciso correr para conseguir terminar.'],
      ['ajustado', 'Consigo realizar com tranquilidade, mas o tempo fica apertado.'],
      ['mais', 'Poderia ficar mais tempo ou aumentar o volume.'],
    ] },
  { n: 4, campo: 'feedback', tipo: 'texto', texto: 'Comentários gerais', exemplo: 'Compartilhe observações, dificuldades ou sugestões sobre os treinos e a consultoria.' },
]
export const VERSAO = 2

// Perguntas da primeira versão: só para exibir respostas antigas (enviadas antes da versão 2).
export const PERGUNTAS_V1 = [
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
// Perguntas certas para exibir uma resposta já enviada
export const perguntasDa = respostas => (respostas && respostas.versao === 2 ? PERGUNTAS : PERGUNTAS_V1)

// Texto da avaliação dos exercícios (exatamente como pedido) e extremos da barra
export const TEXTO_EXERCICIOS = 'Arraste a barra de acordo com sua experiência com cada exercício, considerando sua afinidade, domínio e percepção de progresso.'
export const EXTREMOS_EXERCICIO = { min: 'Baixa', max: 'Alta' }

// Perguntas de escolha precisam de resposta; o comentário pode ficar em branco.
export const OBRIGATORIAS = ['desafio', 'recuperacao', 'duracao']
export const faltando = respostas => PERGUNTAS.filter(p => p.campo && OBRIGATORIAS.includes(p.campo) && (respostas[p.campo] === undefined || respostas[p.campo] === null || respostas[p.campo] === ''))

// Exercícios únicos da ficha (pelo id da biblioteca, nunca pelo nome), na ordem dos dias.
// Cada exercício pertence ao PRIMEIRO dia em que aparece; nos outros dias ele aparece como "avaliado no Treino X".
//   treinos: [{ id, nome, ordem, treino_exercicios: [{ exercicio_id, ordem, exercicios: { nome } }] }]
// Devolve { dias: [{ treino, itens: [{ exercicio_id, nome, dono: bool, diaDono }] }], unicos: [{ exercicio_id, nome, dia }] }
export function exerciciosParaAvaliar(treinos) {
  const dono = new Map()
  const dias = [...(treinos || [])].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map(t => {
    const vistosNoDia = new Set()
    const itens = [...(t.treino_exercicios || [])].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
      .filter(te => te.exercicio_id && !vistosNoDia.has(te.exercicio_id) && vistosNoDia.add(te.exercicio_id))
      .map(te => {
        if (!dono.has(te.exercicio_id)) dono.set(te.exercicio_id, { exercicio_id: te.exercicio_id, nome: te.exercicios?.nome || 'Exercício', dia: t })
        const d = dono.get(te.exercicio_id)
        return { exercicio_id: te.exercicio_id, nome: te.exercicios?.nome || 'Exercício', dono: d.dia.id === t.id, diaDono: d.dia }
      })
    return { treino: t, itens }
  }).filter(d => d.itens.length)
  return { dias, unicos: [...dono.values()] }
}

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

// Situação considerando TODAS as respostas da ficha (há uma por rodada: fim do período e cada envio do treinador).
// Prioridade: 1) envio do treinador pendente (ficha.questionario_liberado_em sem resposta), 2) correção liberada,
// 3) rodada do fim do período (última semana; já conta como respondida se houver resposta manual nessa semana).
// Mesma ordem da função enviar_feedback no banco. Devolve também `feedback` (a resposta da situação, se houver).
const mesmoInstante = (a, b) => !!a && !!b && new Date(a).getTime() === new Date(b).getTime()
export function situacaoFicha(ficha, feedbacks = [], hoje = diaLocal(new Date())) {
  if (!ficha) return { estado: 'sem_ficha' }
  const fbs = (feedbacks || []).filter(x => x.ficha_id === ficha.id).sort((a, b) => new Date(b.enviado_em) - new Date(a.enviado_em))
  const periodo = periodoDaFicha(ficha)
  const lib = ficha.questionario_liberado_em
  if (lib && !fbs.some(x => mesmoInstante(x.liberacao_em, lib))) {
    return { estado: 'aberto', manual: true, liberadoEm: lib, periodo: periodo || { inicio: diaLocal(ficha.criado_em), fim: hoje, abre: hoje }, feedback: null }
  }
  const corr = fbs.find(x => x.correcao_liberada)
  if (corr) return { estado: 'correcao', periodo: periodo || { inicio: corr.periodo_inicio, fim: corr.periodo_fim, abre: corr.periodo_fim }, feedback: corr }
  if (!periodo) return { estado: 'sem_fim', feedback: fbs[0] || null }
  const doPeriodo = fbs.find(x => !x.liberacao_em) || fbs.find(x => diaLocal(x.enviado_em) >= periodo.abre)
  if (doPeriodo) return { estado: 'enviado', periodo, feedback: doPeriodo }
  if (hoje < periodo.abre) return { estado: 'aguardando', periodo, feedback: fbs[0] || null }
  return { estado: 'aberto', periodo, atrasado: hoje > periodo.fim, feedback: null }
}

// ---------- Texto das respostas (WhatsApp e consulta do admin) ----------
export function textoResposta(p, respostas) {
  if (p.tipo === 'escala') {
    const v = respostas[p.campo]
    if (!v) return '—'
    return /^\d/.test(p.min) ? `${v} (${p.min} · ${p.max})` : `${v} de 5 (1 = ${p.min} · 5 = ${p.max})`
  }
  if (p.tipo === 'opcoes') {
    const o = p.opcoes.find(([k]) => k === respostas[p.campo])
    return o ? o[1] : '—'
  }
  if (p.tipo === 'grupo') return p.campos.map(([k, rot]) => `${rot}: ${(respostas[k] || '').trim() || '—'}`).join('\n')
  return (respostas[p.campo] || '').trim() || '—'
}

// exercicios: [{ nome, nota, comentario }] (avaliação individual, opcional)
export function mensagemWhatsApp({ nome, periodo, respostas, correcao = false, exercicios = [] }) {
  const linhas = [
    `*${TITULO}*${correcao ? ' (correção)' : ''}`,
    `Aluna: ${nome}`,
    periodo ? `Período: ${fmtDia(periodo.inicio)} a ${fmtDia(periodo.fim)}` : null,
    '',
    ...perguntasDa(respostas).flatMap(p => [`*${p.n}. ${p.texto}*`, textoResposta(p, respostas), '']),
    ...(exercicios.length ? ['*Avaliação dos exercícios (1 a 5)*', ...exercicios.map(e => `${e.nome}: ${e.nota}${e.comentario ? ` · ${e.comentario}` : ''}`), ''] : []),
  ].filter(l => l !== null)
  return linhas.join('\n').trim()
}

export const linkWhatsApp = (numero, texto) => `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`
