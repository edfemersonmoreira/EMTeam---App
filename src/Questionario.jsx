import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Voltar from './Voltar'
import Icone from './Icone'
import EscalaDeslizante from './EscalaDeslizante'
import { WHATSAPP } from './config'
import {
  TITULO, APRESENTACAO, PERGUNTAS, VERSAO, TEXTO_EXERCICIOS, EXTREMOS_EXERCICIO, faltando, fmtDia,
  mensagemWhatsApp, linkWhatsApp, exerciciosParaAvaliar,
} from './feedbackUtil'
import './questionario.css'

// Feedback do período (área da aluna), em duas etapas:
//   1. questionário geral (desafio e recuperação por barra deslizante, duração por opções, comentário livre);
//   2. avaliação individual dos exercícios da ficha: uma nota de 1 a 5 (e um comentário opcional) por exercício ÚNICO,
//      mesmo que ele apareça em vários dias. Os dias ficam em seções expansíveis.
// O envio grava tudo de uma vez (função enviar_feedback). Depois, o WhatsApp abre com o resumo e o lembrete das fotos.
// O rascunho (respostas, notas e etapa) fica guardado neste aparelho até o envio.
const chaveRascunho = (alunaId, fichaId) => `emteam-questionario:${alunaId}:${fichaId}`
function lerRascunho(k) { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return null } }
function gravarRascunho(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* sem armazenamento: segue sem rascunho */ } }
function apagarRascunho(k) { try { localStorage.removeItem(k) } catch { /* idem */ } }
const letra = i => String.fromCharCode(65 + i)

// sit: situação calculada com todas as respostas da ficha (situacaoFicha); feedback = a resposta em correção, se houver
export default function Questionario({ perfil, ficha, sit, onVoltar }) {
  const feedback = sit.feedback
  const correcao = sit.estado === 'correcao'
  const k = chaveRascunho(perfil.id, sit.manual ? `${ficha.id}:${new Date(sit.liberadoEm).getTime()}` : ficha.id)   // rascunho por rodada
  const rascunho = useMemo(() => {
    const r = lerRascunho(k)
    // rascunho da versão anterior do questionário (só respostas): aproveita o que ainda existe
    if (r && !r.respostas) return { respostas: r, notas: {}, etapa: 1 }
    return r
  }, [k])
  const anterior = correcao && feedback.respostas?.versao === VERSAO ? feedback.respostas : {}
  const [respostas, setRespostas] = useState(() => rascunho?.respostas || { ...anterior })
  const [notas, setNotas] = useState(() => rascunho?.notas || {})   // { [exercicio_id]: { nota, comentario } }
  const [etapa, setEtapa] = useState(() => rascunho?.etapa || 1)
  const [treinos, setTreinos] = useState(null)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(null)   // texto da mensagem, depois de salvo
  const topo = useRef(null)

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const { data, error } = await supabase.from('treinos').select('id, nome, ordem, treino_exercicios(exercicio_id, ordem, exercicios(nome))').eq('ficha_id', ficha.id).order('ordem')
      if (!vivo) return
      if (error) { setErro(mensagemErro(error)); setTreinos([]); return }
      setTreinos(data || [])
      // correção: começa com as notas já enviadas (se não houver rascunho)
      if (correcao && !rascunho?.notas) {
        const fe = await supabase.from('feedback_exercicios').select('exercicio_id, nota, comentario').eq('feedback_id', feedback.id)
        if (vivo && !fe.error) setNotas(Object.fromEntries((fe.data || []).map(x => [x.exercicio_id, { nota: x.nota, comentario: x.comentario || '' }])))
      }
    })()
    return () => { vivo = false }
  }, [ficha.id])

  useEffect(() => { if (!enviado) gravarRascunho(k, { respostas, notas, etapa }) }, [respostas, notas, etapa, enviado, k])
  const set = (campo, v) => setRespostas(r => ({ ...r, [campo]: v }))
  const ir = n => { setEtapa(n); setErro(''); requestAnimationFrame(() => topo.current?.scrollIntoView({ block: 'start' })) }

  const lista = useMemo(() => exerciciosParaAvaliar(treinos || []), [treinos])
  const avaliado = id => notas[id]?.nota != null
  const pendentes = lista.unicos.filter(u => !avaliado(u.exercicio_id))

  function continuar(e) {
    e.preventDefault()
    const falta = faltando(respostas)
    if (falta.length) return setErro(`Responda ${falta.length === 1 ? 'a pergunta' : 'as perguntas'} ${falta.map(p => p.n).join(', ')} para continuar.`)
    ir(2)
  }

  async function enviar() {
    const falta = faltando(respostas)
    if (falta.length) { ir(1); setErro(`Responda ${falta.length === 1 ? 'a pergunta' : 'as perguntas'} ${falta.map(p => p.n).join(', ')} para enviar.`); return }
    if (pendentes.length) return setErro(`Falta avaliar ${pendentes.length === 1 ? '1 exercício' : `${pendentes.length} exercícios`}: ${pendentes.map(p => p.nome).join(', ')}.`)
    setEnviando(true); setErro('')
    const exercicios = lista.unicos.map(u => ({ exercicio_id: u.exercicio_id, nota: notas[u.exercicio_id].nota, comentario: (notas[u.exercicio_id].comentario || '').trim() }))
    const { error } = await supabase.rpc('enviar_feedback', { p_ficha_id: ficha.id, p_respostas: { ...respostas, versao: VERSAO }, p_exercicios: exercicios })
    setEnviando(false)
    if (error) {
      setErro(error.code === '23505' ? 'Este questionário já foi respondido.' : mensagemErro(error))
      return
    }
    apagarRascunho(k)
    setEnviado(mensagemWhatsApp({
      nome: perfil.nome, periodo: sit.periodo, respostas: { ...respostas, versao: VERSAO }, correcao,
      exercicios: lista.unicos.map(u => ({ nome: u.nome, nota: notas[u.exercicio_id].nota, comentario: (notas[u.exercicio_id].comentario || '').trim() })),
    }))
    requestAnimationFrame(() => topo.current?.scrollIntoView({ block: 'start' }))
  }

  if (enviado) {
    return (
      <section className="quest" ref={topo}>
        <div className="quest-ok card">
          <span className="quest-ok-ico" aria-hidden="true"><Icone nome="check" tam={28} /></span>
          <h2>Feedback {correcao ? 'corrigido' : 'enviado'}!</h2>
          <p className="muted">Suas respostas e a avaliação dos exercícios ficaram salvas no app. Agora envie para o seu treinador no WhatsApp: a mensagem já está pronta, é só tocar em Enviar.</p>
          {WHATSAPP && (
            <a className="btn" href={linkWhatsApp(WHATSAPP, enviado)} target="_blank" rel="noreferrer">
              <Icone nome="conversa" tam={18} />Enviar no WhatsApp
            </a>
          )}
          <p className="muted pequeno">Não esqueça de mandar também suas fotos de atualização na conversa.</p>
          <button type="button" className="btn sec" onClick={onVoltar}>Voltar ao início</button>
        </div>
      </section>
    )
  }

  return (
    <section className="quest" ref={topo}>
      <div className="topo-exec">
        <Voltar soIcone onClick={etapa === 2 ? () => ir(1) : onVoltar} />
        <div className="grow">
          <h2 style={{ margin: 0 }}>{TITULO}</h2>
          <div className="muted">{sit.manual ? `Enviado pelo seu treinador em ${new Date(sit.liberadoEm).toLocaleDateString('pt-BR')}` : `Período: ${fmtDia(sit.periodo.inicio)} a ${fmtDia(sit.periodo.fim)}`}</div>
        </div>
      </div>
      <ol className="quest-etapas" aria-label="Etapas">
        <li className={etapa === 1 ? 'on' : 'feita'}><button type="button" onClick={() => ir(1)} aria-current={etapa === 1 ? 'step' : undefined}><span>1</span>Questionário</button></li>
        <li className={etapa === 2 ? 'on' : ''}><button type="button" onClick={e => (etapa === 1 ? continuar(e) : null)} aria-current={etapa === 2 ? 'step' : undefined}><span>2</span>Exercícios</button></li>
      </ol>
      {correcao && <p className="quest-aviso">Seu treinador liberou a correção. Ajuste o que precisar e envie de novo.</p>}

      {etapa === 1 ? (
        <>
          <p className="quest-intro">{APRESENTACAO}</p>
          <form onSubmit={continuar} className="quest-form" noValidate>
            {PERGUNTAS.map(p => (
              <fieldset key={p.n} className="quest-perg card">
                <legend><span className="quest-n">{p.n}</span>{p.texto}</legend>
                {p.exemplo && <p className="muted pequeno quest-ex">{p.exemplo}</p>}
                {p.tipo === 'escala' && <EscalaDeslizante valor={respostas[p.campo] ?? null} onChange={v => set(p.campo, v)} min={p.min} max={p.max} rotulo={p.texto} />}
                {p.tipo === 'opcoes' && (
                  <div className="quest-opcoes" role="radiogroup" aria-label={p.texto}>
                    {p.opcoes.map(([valor, rotulo]) => (
                      <button key={valor} type="button" role="radio" aria-checked={respostas[p.campo] === valor}
                        className={respostas[p.campo] === valor ? 'on' : ''} onClick={() => set(p.campo, valor)}>
                        <span className="quest-radio" aria-hidden="true" />{rotulo}
                      </button>
                    ))}
                  </div>
                )}
                {p.tipo === 'texto' && <textarea rows={4} aria-label={p.texto} value={respostas[p.campo] || ''} onChange={e => set(p.campo, e.target.value)} />}
              </fieldset>
            ))}
            {erro && <p className="erro" role="alert">{erro}</p>}
            <button className="btn quest-enviar">Continuar: avaliar exercícios</button>
            <p className="muted pequeno quest-rodape">Suas respostas ficam salvas neste aparelho enquanto você preenche: pode sair e continuar depois.</p>
          </form>
        </>
      ) : (
        <AvaliacaoExercicios lista={lista} carregando={!treinos} notas={notas} setNotas={setNotas} pendentes={pendentes}
          erro={erro} enviando={enviando} correcao={correcao} onEnviar={enviar} />
      )}
    </section>
  )
}

function AvaliacaoExercicios({ lista, carregando, notas, setNotas, pendentes, erro, enviando, correcao, onEnviar }) {
  const avaliado = id => notas[id]?.nota != null
  const primeiroPendente = () => { const d = lista.dias.find(d => d.itens.some(i => i.dono && !avaliado(i.exercicio_id))); return d ? d.treino.id : null }
  const [aberto, setAberto] = useState(() => primeiroPendente() ?? lista.dias[0]?.treino.id ?? null)
  const [comentando, setComentando] = useState({})
  useEffect(() => { if (aberto == null && lista.dias.length) setAberto(primeiroPendente() ?? lista.dias[0].treino.id) }, [lista])
  const nota = (id, v) => setNotas(n => ({ ...n, [id]: { ...(n[id] || {}), nota: v } }))
  const comentario = (id, t) => setNotas(n => ({ ...n, [id]: { ...(n[id] || {}), comentario: t } }))
  const total = lista.unicos.length, feitos = total - pendentes.length
  const concluirDia = id => {
    const resto = lista.dias.find(d => d.treino.id !== id && d.itens.some(i => i.dono && !avaliado(i.exercicio_id)))
    setAberto(resto ? resto.treino.id : null)
  }

  if (carregando) return <p className="muted">Carregando exercícios…</p>
  return (
    <div className="av-ex">
      <div className="av-ex-cab card">
        <h3>Avaliação dos exercícios</h3>
        <p className="muted">{TEXTO_EXERCICIOS}</p>
        <div className="av-progresso" aria-live="polite">
          <span>{feitos} de {total} avaliados</span>
          <span className="barra" aria-hidden="true"><span style={{ width: `${total ? (100 * feitos) / total : 0}%` }} /></span>
        </div>
      </div>
      {total === 0 && <p className="muted">Sua ficha não tem exercícios para avaliar.</p>}
      {lista.dias.map((d, i) => {
        const meus = d.itens.filter(x => x.dono)
        const meusFeitos = meus.filter(x => avaliado(x.exercicio_id)).length
        const completo = meus.length > 0 && meusFeitos === meus.length
        const estaAberto = aberto === d.treino.id
        return (
          <section key={d.treino.id} className={'av-dia' + (estaAberto ? ' aberto' : '') + (completo ? ' completo' : '')}>
            <button type="button" className="av-dia-cab" aria-expanded={estaAberto} onClick={() => setAberto(estaAberto ? null : d.treino.id)}>
              <span className="av-dia-letra" aria-hidden="true">{letra(i)}</span>
              <span className="grow">
                <strong>{d.treino.nome}</strong>
                <span className="muted pequeno">{meus.length === 0 ? 'Exercícios já avaliados em outro dia' : completo ? `Todos avaliados (${meus.length})` : `${meusFeitos} de ${meus.length} avaliados`}</span>
              </span>
              {completo && <Icone nome="check" tam={18} />}
              <Icone nome="chevron" tam={18} className="chev" />
            </button>
            {estaAberto && (
              <div className="av-dia-corpo">
                {d.itens.map(it => it.dono ? (
                  <div key={it.exercicio_id} className={'av-item' + (avaliado(it.exercicio_id) ? ' feito' : '')}>
                    <div className="av-item-nome"><span>{it.nome}</span><span className="av-marca" aria-label={avaliado(it.exercicio_id) ? 'Avaliado' : 'Pendente'}><Icone nome="check" tam={14} /></span></div>
                    <EscalaDeslizante compacta valor={notas[it.exercicio_id]?.nota ?? null} onChange={v => nota(it.exercicio_id, v)}
                      min={EXTREMOS_EXERCICIO.min} max={EXTREMOS_EXERCICIO.max} rotulo={`Avaliação de ${it.nome}`} />
                    {comentando[it.exercicio_id] || notas[it.exercicio_id]?.comentario
                      ? <textarea rows={2} aria-label={`Comentário sobre ${it.nome}`} placeholder="Opcional: explique sua nota ou conte alguma dificuldade, desconforto ou dor."
                          value={notas[it.exercicio_id]?.comentario || ''} onChange={e => comentario(it.exercicio_id, e.target.value)} autoFocus={!!comentando[it.exercicio_id] && !notas[it.exercicio_id]?.comentario} />
                      : <button type="button" className="av-coment" onClick={() => setComentando(c => ({ ...c, [it.exercicio_id]: true }))}>+ Adicionar comentário (opcional)</button>}
                  </div>
                ) : (
                  <div key={it.exercicio_id} className="av-repetido">
                    <span className="av-marca" aria-hidden="true"><Icone nome="check" tam={14} /></span>
                    <span><strong>{it.nome}</strong> · também está no {it.diaDono.nome}: {avaliado(it.exercicio_id) ? `avaliado lá (nota ${notas[it.exercicio_id].nota})` : 'avalie lá, uma vez só'}</span>
                  </div>
                ))}
                {completo && <button type="button" className="btn sec sm av-recolher" onClick={() => concluirDia(d.treino.id)}>Recolher {d.treino.nome}</button>}
              </div>
            )}
          </section>
        )
      })}
      <p className="muted pequeno">As fotos de atualização você envia na conversa do WhatsApp, logo depois do envio.</p>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button type="button" className="btn quest-enviar" disabled={enviando} aria-busy={enviando} onClick={onEnviar}>
        {enviando ? 'Enviando…' : correcao ? 'Enviar correção' : pendentes.length ? `Enviar feedback (faltam ${pendentes.length})` : 'Enviar feedback'}
      </button>
    </div>
  )
}
