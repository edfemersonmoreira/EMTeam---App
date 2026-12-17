import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Icone from './Icone'
import Etiqueta from './Etiqueta'
import { CabecalhoPagina } from './Cabecalho'
import { useDialogo } from './Dialogo'
import { perguntasDa, situacaoFicha, fmtDia, textoResposta } from './feedbackUtil'
import './questionario.css'

// Questionários de atualização (admin): situação de cada aluna, histórico (uma resposta por rodada: fim do período
// e cada envio do treinador), leitura de cada resposta, liberação de correção e envio do questionário a qualquer
// momento (fichas.questionario_liberado_em), para uma aluna ou para todas as ativas.
const quando = iso => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

function rotuloSituacao(s, fb) {
  switch (s.estado) {
    case 'enviado': return { tipo: 'sucesso', texto: `Respondido em ${quando(fb.corrigido_em || fb.enviado_em)}` }
    case 'correcao': return { tipo: 'destaque', texto: 'Correção liberada' }
    case 'aberto': return s.manual ? { tipo: 'destaque', texto: `Enviado por você em ${quando(s.liberadoEm)}: aguardando resposta` } : { tipo: 'destaque', texto: s.atrasado ? `Pendente (período terminou em ${fmtDia(s.periodo.fim)})` : `Pendente, aberto desde ${fmtDia(s.periodo.abre)}` }
    case 'aguardando': return fb ? { tipo: 'sucesso', texto: `Respondido em ${quando(fb.corrigido_em || fb.enviado_em)} · próximo abre em ${fmtDia(s.periodo.abre)}` } : { tipo: 'neutra', texto: `Abre em ${fmtDia(s.periodo.abre)}` }
    case 'sem_fim': return { tipo: 'neutra', texto: 'Ficha sem data de fim' }
    default: return { tipo: 'neutra', texto: 'Sem ficha ativa' }
  }
}

// alunaFixa: aberta dentro da página de uma aluna (aba Questionários): mostra só o histórico dela.
export default function FeedbacksAdmin({ alunaFixa = null }) {
  const [dados, setDados] = useState(null)
  const [msg, setMsg] = useState('')
  const [filtro, setFiltro] = useState('todas')   // todas | pendentes | respondidas
  const [aluna, setAluna] = useState(alunaFixa)
  const [fbSel, setFbSel] = useState(null)
  const [ok, setOk] = useState('')
  const { confirmar } = useDialogo()

  async function carregar() {
    const [a, f, fb] = await Promise.all([
      supabase.from('profiles').select('id, nome').eq('papel', 'aluna').eq('ativa', true).order('nome'),
      supabase.from('fichas').select('id, aluna_id, nome, criado_em, validade_em, questionario_liberado_em').eq('ativa', true),
      supabase.from('feedbacks').select('*').order('enviado_em', { ascending: false }),
    ])
    const erro = a.error || f.error || fb.error
    if (erro) return setMsg(mensagemErro(erro))
    setDados({ alunas: a.data || [], fichas: f.data || [], feedbacks: fb.data || [] })
  }
  useEffect(() => { carregar() }, [])

  async function liberar(fb) {
    if (!(await confirmar({ titulo: 'Liberar correção?', texto: 'A aluna poderá ajustar as respostas deste período e enviar de novo. A resposta nova substitui esta.', acao: 'Liberar correção' }))) return
    const { error } = await supabase.from('feedbacks').update({ correcao_liberada: true }).eq('id', fb.id)
    if (error) return setMsg(mensagemErro(error))
    setMsg(''); setFbSel({ ...fb, correcao_liberada: true }); carregar()
  }

  if (msg && !dados) return <p className="erro">{msg}</p>
  if (!dados) return <p className="muted">Carregando…</p>

  const fichaDe = id => dados.fichas.find(x => x.aluna_id === id) || null
  const linhas = dados.alunas.map(al => {
    const ficha = fichaDe(al.id)
    const s = situacaoFicha(ficha, dados.feedbacks)
    const fb = s.feedback || null
    return { al, ficha, fb, s, rot: rotuloSituacao(s, fb) }
  })

  // Enviar o questionário agora (fora da última semana, ou de novo depois de respondido): abre na hora para a aluna
  async function enviarAgora(l) {
    if (!l.ficha) return setMsg(`${l.al.nome} não tem ficha ativa: ative uma ficha antes de enviar o questionário.`)
    if (!(await confirmar({ titulo: `Enviar o questionário para ${l.al.nome}?`, texto: 'O questionário de atualização abre agora no app dela, com um aviso no topo da tela inicial. A resposta fica no histórico como uma rodada nova; as anteriores continuam guardadas.', acao: 'Enviar agora' }))) return
    const { error } = await supabase.from('fichas').update({ questionario_liberado_em: new Date().toISOString() }).eq('id', l.ficha.id)
    if (error) return setMsg(mensagemErro(error))
    setMsg(''); setOk(`Questionário enviado para ${l.al.nome}.`); carregar()
  }
  async function cancelarEnvio(l) {
    if (!(await confirmar({ titulo: 'Cancelar o envio?', texto: `O questionário enviado por você deixa de aparecer para ${l.al.nome}. Respostas já enviadas não mudam.`, acao: 'Cancelar envio' }))) return
    const { error } = await supabase.from('fichas').update({ questionario_liberado_em: null }).eq('id', l.ficha.id)
    if (error) return setMsg(mensagemErro(error))
    setMsg(''); setOk('Envio cancelado.'); carregar()
  }
  async function enviarTodas() {
    const alvo = linhas.filter(l => l.ficha && !(l.s.estado === 'aberto' && l.s.manual))
    if (!alvo.length) return setMsg('Nenhuma aluna ativa com ficha ativa para enviar.')
    const sem = linhas.filter(l => !l.ficha).length
    if (!(await confirmar({ titulo: `Enviar o questionário para ${alvo.length} ${alvo.length === 1 ? 'aluna' : 'alunas'}?`, texto: `O questionário abre agora no app de todas as alunas ativas com ficha ativa${sem ? ` (${sem} sem ficha ativa ${sem === 1 ? 'fica' : 'ficam'} de fora)` : ''}. Quem já tem um envio seu aguardando resposta não recebe outro.`, acao: 'Enviar para todas' }))) return
    const { error } = await supabase.from('fichas').update({ questionario_liberado_em: new Date().toISOString() }).in('id', alvo.map(l => l.ficha.id))
    if (error) return setMsg(mensagemErro(error))
    setMsg(''); setOk(`Questionário enviado para ${alvo.length} ${alvo.length === 1 ? 'aluna' : 'alunas'}.`); carregar()
  }

  // ---------- Uma resposta ----------
  if (aluna && fbSel) {
    const r = fbSel.respostas || {}
    return (
      <>
        <CabecalhoPagina trilha={[{ rotulo: 'Questionários', onClick: () => { if (!alunaFixa) setAluna(null); setFbSel(null) } }, { rotulo: aluna.nome, onClick: () => setFbSel(null) }, { rotulo: `${fmtDia(fbSel.periodo_inicio)} a ${fmtDia(fbSel.periodo_fim)}` }]}
          titulo={`Feedback de ${aluna.nome}`}
          subtitulo={`Período de ${fmtDia(fbSel.periodo_inicio)} a ${fmtDia(fbSel.periodo_fim)} · enviado em ${quando(fbSel.enviado_em)}${fbSel.corrigido_em ? ` · corrigido em ${quando(fbSel.corrigido_em)}` : ''}`} />
        <section className="card">
          <dl className="fb-resp">
            {perguntasDa(r).map(p => (
              <div key={p.n}><dt>{p.n}. {p.texto}</dt><dd>{textoResposta(p, r)}</dd></div>
            ))}
          </dl>
        </section>
        <NotasExercicios feedbackId={fbSel.id} />
        <div className="fb-acoes">
          {fbSel.correcao_liberada
            ? <Etiqueta tipo="destaque">Correção liberada: aguardando a aluna reenviar</Etiqueta>
            : <button className="btn sec" onClick={() => liberar(fbSel)}>Liberar correção</button>}
        </div>
      </>
    )
  }

  // ---------- Histórico de uma aluna ----------
  if (aluna) {
    const lista = dados.feedbacks.filter(x => x.aluna_id === aluna.id)
    const atual = linhas.find(l => l.al.id === aluna.id)
    return (
      <>
        <CabecalhoPagina trilha={[{ rotulo: 'Questionários', onClick: () => { if (!alunaFixa) setAluna(null) } }, { rotulo: aluna.nome }]} titulo={aluna.nome}
          subtitulo={atual ? `Situação: ${atual.rot.texto}` : null}
          acoes={atual && atual.ficha && (atual.s.estado === 'aberto' && atual.s.manual
            ? <button className="btn sec sm" onClick={() => cancelarEnvio(atual)}>Cancelar envio</button>
            : <button className="btn sm" onClick={() => enviarAgora(atual)}><Icone nome="questionario" tam={16} />Enviar questionário agora</button>)} />
        {msg && <p className="erro">{msg}</p>}
        {ok && <p className="ok">{ok}</p>}
        {lista.length === 0 && <p className="muted">Nenhum questionário respondido ainda.</p>}
        <div className="fb-lista">
          {lista.map(fb => (
            <button key={fb.id} className="fb-linha" onClick={() => setFbSel(fb)}>
              <span className="grow"><strong>{fb.liberacao_em ? `Enviado por você em ${quando(fb.liberacao_em)}` : `Fim do período (${fmtDia(fb.periodo_inicio)} a ${fmtDia(fb.periodo_fim)})`}</strong>
                <span className="muted bl">Respondido em {quando(fb.enviado_em)}{fb.corrigido_em ? ` · corrigido em ${quando(fb.corrigido_em)}` : ''}{fb.liberacao_em ? ` · ficha de ${fmtDia(fb.periodo_inicio)} a ${fmtDia(fb.periodo_fim)}` : ''}</span></span>
              {fb.correcao_liberada && <Etiqueta tipo="destaque">Correção liberada</Etiqueta>}
              <Icone nome="chevron" tam={16} />
            </button>
          ))}
        </div>
      </>
    )
  }

  // ---------- Situação de todas as alunas ----------
  const pend = l => l.s.estado === 'aberto' || l.s.estado === 'correcao'
  const visiveis = linhas.filter(l => filtro === 'todas' || (filtro === 'pendentes' ? pend(l) : l.s.estado === 'enviado'))
  const nPend = linhas.filter(pend).length, nResp = linhas.filter(l => l.s.estado === 'enviado').length
  return (
    <>
      <CabecalhoPagina trilha={[{ rotulo: 'Questionários' }]} titulo="Questionários de atualização"
        subtitulo="Abrem sozinhos nos últimos 7 dias da ficha de cada aluna. Você também pode enviar a qualquer momento: para uma aluna (abra a aluna) ou para todas."
        acoes={<button className="btn sm" onClick={enviarTodas}><Icone nome="questionario" tam={16} />Enviar para todas</button>} />
      {msg && <p className="erro">{msg}</p>}
      {ok && <p className="ok">{ok}</p>}
      <div className="chips fb-filtros" role="tablist" aria-label="Filtrar">
        {[['todas', `Todas (${linhas.length})`], ['pendentes', `Pendentes (${nPend})`], ['respondidas', `Respondidas (${nResp})`]].map(([v, r]) => (
          <button key={v} role="tab" aria-selected={filtro === v} className={filtro === v ? 'on' : ''} onClick={() => setFiltro(v)}>{r}</button>
        ))}
      </div>
      {visiveis.length === 0 && <p className="muted">Nenhuma aluna nesta lista.</p>}
      <div className="fb-lista">
        {visiveis.map(({ al, s, rot }) => (
          <button key={al.id} className="fb-linha" onClick={() => setAluna(al)}>
            <span className="grow"><strong>{al.nome}</strong>
              <span className="muted bl">{s.periodo ? `Período: ${fmtDia(s.periodo.inicio)} a ${fmtDia(s.periodo.fim)}` : 'Sem período definido'}</span></span>
            <Etiqueta tipo={rot.tipo}>{rot.texto}</Etiqueta>
            <Icone nome="chevron" tam={16} />
          </button>
        ))}
      </div>
    </>
  )
}

// Avaliação individual dos exercícios de um período: resumo (mais baixas e mais altas) e lista com nota e comentário.
function NotasExercicios({ feedbackId }) {
  const [lista, setLista] = useState(null)
  const [msg, setMsg] = useState('')
  const [ordem, setOrdem] = useState('menor')
  useEffect(() => {
    supabase.from('feedback_exercicios').select('id, exercicio_id, exercicio_nome, nota, comentario').eq('feedback_id', feedbackId)
      .then(({ data, error }) => { if (error) setMsg(mensagemErro(error)); else setLista(data || []) })
  }, [feedbackId])
  if (msg) return <p className="erro">{msg}</p>
  if (!lista) return <p className="muted">Carregando avaliação dos exercícios…</p>
  if (lista.length === 0) return <section className="card"><h3 style={{ marginTop: 0 }}>Avaliação dos exercícios</h3><p className="muted">Este período não tem avaliação individual dos exercícios (enviado antes desta etapa existir).</p></section>
  const ordenada = [...lista].sort((a, b) => (ordem === 'nome' ? a.exercicio_nome.localeCompare(b.exercicio_nome)
    : (ordem === 'menor' ? a.nota - b.nota : b.nota - a.nota) || a.exercicio_nome.localeCompare(b.exercicio_nome)))
  const media = lista.reduce((t, x) => t + x.nota, 0) / lista.length
  const baixas = lista.filter(x => x.nota <= 2).sort((a, b) => a.nota - b.nota)
  const altas = lista.filter(x => x.nota >= 4).sort((a, b) => b.nota - a.nota)
  const nomes = l => l.length ? l.map(x => `${x.exercicio_nome} (${x.nota})`).join(', ') : 'Nenhum'
  return (
    <section className="card fb-ex-sec" aria-labelledby="t-fb-ex">
      <h3 id="t-fb-ex" style={{ marginTop: 0 }}>Avaliação dos exercícios</h3>
      <p className="muted pequeno">Uma nota por exercício (afinidade, domínio e percepção de progresso), de 1 a 5 · {lista.length} exercícios · média {media.toFixed(1).replace('.', ',')}</p>
      <div className="fb-ex-resumo">
        <div className="card"><h4>Notas mais baixas (1 e 2)</h4><p>{nomes(baixas)}</p></div>
        <div className="card"><h4>Notas mais altas (4 e 5)</h4><p>{nomes(altas)}</p></div>
      </div>
      <div className="chips fb-ordem" role="group" aria-label="Ordenar exercícios">
        {[['menor', 'Menor nota primeiro'], ['maior', 'Maior nota primeiro'], ['nome', 'Nome']].map(([v, r]) => (
          <button key={v} type="button" aria-pressed={ordem === v} className={ordem === v ? 'on' : ''} onClick={() => setOrdem(v)}>{r}</button>
        ))}
      </div>
      <ul className="fb-ex">
        {ordenada.map(x => (
          <li key={x.id} className={x.nota <= 2 ? 'baixa' : x.nota >= 4 ? 'alta' : ''}>
            <span className="nota" aria-label={`Nota ${x.nota} de 5`}>{x.nota}</span>
            <strong>{x.exercicio_nome}</strong>
            {x.comentario ? <span className="coment">“{x.comentario}”</span> : <span className="coment">Sem comentário</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
