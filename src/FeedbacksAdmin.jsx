import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Icone from './Icone'
import Etiqueta from './Etiqueta'
import { CabecalhoPagina } from './Cabecalho'
import { useDialogo } from './Dialogo'
import { PERGUNTAS, situacao, fmtDia, textoResposta } from './feedbackUtil'
import './questionario.css'

// Questionários de atualização (admin): situação de cada aluna no período atual, histórico por período,
// leitura de cada resposta e liberação de correção. Só leitura, exceto a liberação.
const quando = iso => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

function rotuloSituacao(s, fb) {
  switch (s.estado) {
    case 'enviado': return { tipo: 'sucesso', texto: `Respondido em ${quando(fb.corrigido_em || fb.enviado_em)}` }
    case 'correcao': return { tipo: 'destaque', texto: 'Correção liberada' }
    case 'aberto': return { tipo: 'destaque', texto: s.atrasado ? `Pendente (período terminou em ${fmtDia(s.periodo.fim)})` : `Pendente, aberto desde ${fmtDia(s.periodo.abre)}` }
    case 'aguardando': return { tipo: 'neutra', texto: `Abre em ${fmtDia(s.periodo.abre)}` }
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
  const { confirmar } = useDialogo()

  async function carregar() {
    const [a, f, fb] = await Promise.all([
      supabase.from('profiles').select('id, nome').eq('papel', 'aluna').eq('ativa', true).order('nome'),
      supabase.from('fichas').select('id, aluna_id, nome, criado_em, validade_em').eq('ativa', true),
      supabase.from('feedbacks').select('*').order('periodo_fim', { ascending: false }),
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

  if (msg) return <p className="erro">{msg}</p>
  if (!dados) return <p className="muted">Carregando…</p>

  const fichaDe = id => dados.fichas.find(x => x.aluna_id === id) || null
  const linhas = dados.alunas.map(al => {
    const ficha = fichaDe(al.id)
    const fb = ficha ? dados.feedbacks.find(x => x.ficha_id === ficha.id) || null : null
    const s = situacao(ficha, fb)
    return { al, ficha, fb, s, rot: rotuloSituacao(s, fb) }
  })

  // ---------- Uma resposta ----------
  if (aluna && fbSel) {
    const r = fbSel.respostas || {}
    return (
      <>
        <CabecalhoPagina trilha={[{ rotulo: 'Questionários', onClick: () => { if (!alunaFixa) setAluna(null); setFbSel(null) } }, { rotulo: aluna.nome, onClick: () => setFbSel(null) }, { rotulo: `${fmtDia(fbSel.periodo_inicio)} a ${fmtDia(fbSel.periodo_fim)}` }]}
          titulo={`Questionário de ${aluna.nome}`}
          subtitulo={`Período de ${fmtDia(fbSel.periodo_inicio)} a ${fmtDia(fbSel.periodo_fim)} · enviado em ${quando(fbSel.enviado_em)}${fbSel.corrigido_em ? ` · corrigido em ${quando(fbSel.corrigido_em)}` : ''}`} />
        <section className="card">
          <dl className="fb-resp">
            {PERGUNTAS.map(p => (
              <div key={p.n}><dt>{p.n}. {p.texto}</dt><dd>{textoResposta(p, r)}</dd></div>
            ))}
          </dl>
        </section>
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
          subtitulo={atual ? `Período atual: ${atual.rot.texto}` : null} />
        {lista.length === 0 && <p className="muted">Nenhum questionário enviado ainda.</p>}
        <div className="fb-lista">
          {lista.map(fb => (
            <button key={fb.id} className="fb-linha" onClick={() => setFbSel(fb)}>
              <span className="grow"><strong>{fmtDia(fb.periodo_inicio)} a {fmtDia(fb.periodo_fim)}</strong>
                <span className="muted bl">Enviado em {quando(fb.enviado_em)}{fb.corrigido_em ? ` · corrigido em ${quando(fb.corrigido_em)}` : ''}</span></span>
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
        subtitulo="Abrem nos últimos 7 dias da ficha de cada aluna e ficam abertos até ela responder ou uma nova ficha ser ativada." />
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
