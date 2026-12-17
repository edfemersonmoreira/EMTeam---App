import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Executar from './Executar'
import Historico from './Historico'
import AlongAluna from './AlongAluna'
import AerobicoAluna from './AerobicoAluna'
import Avatar from './Avatar'
import Icone from './Icone'
import './along.css'
import { WHATSAPP } from './config'
import Questionario from './Questionario'
import TreinoAlternativo from './TreinoAlternativo'
import CargasRetroativas from './CargasRetroativas'
import { guardarTreinosOffline } from './execDados'
import { estaOffline } from './offline'
import { sessoesConcluidasNaFila } from './filaOffline'
import { situacaoFicha, fmtDia } from './feedbackUtil'
import CategoriaTreino from './CategoriaTreino'
import { estadoDoDia } from './semanaUtil'
import { proximoTreino, quandoTexto, feitoAdiantado, quandoFoi } from './agendaUtil'

const ABREV = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const chaveDia = d => d.toLocaleDateString('sv-SE')
const zerar = d => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const ordenados = t => [...t.treino_exercicios].sort((a, b) => a.ordem - b.ordem)

// visualizacao: o admin está vendo como esta aluna (nada é gravado; ver supabase.js e Executar)
export default function Aluna({ perfil, visualizacao = false }) {
  const [tela, setTela] = useState('home')
  const [ficha, setFicha] = useState(undefined)
  const [treinos, setTreinos] = useState([])
  const [feitos, setFeitos] = useState({})
  const [feitosHoje, setFeitosHoje] = useState({})
  const [sessoesDia, setSessoesDia] = useState({})   // sessões concluídas por dia (para o check retroativo)
  const chaveAdiar = ficha ? `emteam-quest-adiado:${perfil.id}:${ficha.id}` : null
  const [adiadoQuest, setAdiadoQuest] = useState(null)   // dia (chave) em que a aluna tocou em "Lembrar amanhã"
  useEffect(() => { try { setAdiadoQuest(chaveAdiar ? localStorage.getItem(chaveAdiar) : null) } catch { setAdiadoQuest(null) } }, [chaveAdiar])
  const adiarQuest = () => { const d = chaveDia(zerar(new Date())); setAdiadoQuest(d); try { localStorage.setItem(chaveAdiar, d) } catch { /* sem armazenamento: só nesta tela */ } }
  const [check, setCheck] = useState(null)          // dia da semana aberto na janela de check retroativo
  const [retro, setRetro] = useState(null)          // { treino, data, sessao }: preenchendo as cargas de um dia que já passou
  const [mes, setMes] = useState(0)
  const [ultimoId, setUltimoId] = useState(null)
  const [escolher, setEscolher] = useState(false)
  const [exec, setExec] = useState(null)
  const [msg, setMsg] = useState('')
  const [seqN, setSeqN] = useState(0)
  const [aero, setAero] = useState({ presc: [], ativa: false })
  const [feitosPorTreino, setFeitosPorTreino] = useState({})   // conclusões dos últimos dias, para o próximo treino
  const [feedback, setFeedback] = useState([])   // respostas do questionário desta ficha (uma por rodada: fim do período e envios do treinador)
  const [alternativa, setAlternativa] = useState(null)   // ficha alternativa (treino opcional), se o treinador liberou uma

  async function carregar() {
    let idsPrincipal = []   // treinos da ficha principal: o treino alternativo não entra na programação dela
    const f = await supabase.from('fichas').select('*').eq('aluna_id', perfil.id).eq('ativa', true).maybeSingle()
    if (f.error) return setMsg(mensagemErro(f.error))
    setFicha(f.data)
    // Treino alternativo: só aparece quando existe (sem a coluna no banco, simplesmente não aparece)
    const alt = await supabase.from('fichas').select('*').eq('aluna_id', perfil.id).eq('opcional', true).maybeSingle()
    setAlternativa(alt.error ? null : alt.data)
    if (f.data) {
      // Questionário de atualização desta ficha. Sem a tabela (banco antigo), o questionário simplesmente não aparece.
      const q = await supabase.from('feedbacks').select('*').eq('ficha_id', f.data.id).order('enviado_em', { ascending: false })
      setFeedback(q.error ? [] : (q.data || []))
    } else setFeedback([])
    if (f.data) {
      const t = await supabase.from('treinos')
        .select('*, treino_exercicios(id, ordem, series, repeticoes, exercicios(nome, grupo_muscular))')
        .eq('ficha_id', f.data.id).order('ordem')
      if (t.error) return setMsg(mensagemErro(t.error))
      // Tipo do treino (superiores/inferiores). Se a migração da Etapa 8 ainda não foi rodada, a tabela não existe e os treinos aparecem sem ícone.
      const ct = await supabase.from('categorias_treino').select('*')
      const mapaCat = Object.fromEntries((ct.error ? [] : ct.data).map(c => [c.id, c]))
      setTreinos(t.data.map(x => ({ ...x, categoria: x.categoria_id ? (mapaCat[x.categoria_id] || null) : null })))
      idsPrincipal = t.data.map(x => x.id)
    } else {
      setTreinos([])
    }

    const hoje0 = zerar(new Date())
    const iniMes = new Date(hoje0.getFullYear(), hoje0.getMonth(), 1)
    const iniSemana = new Date(hoje0.getFullYear(), hoje0.getMonth(), hoje0.getDate() - ((hoje0.getDay() + 6) % 7))
    const desde = (iniMes < iniSemana ? iniMes : iniSemana).toISOString()
    const s = await supabase.from('sessoes').select('id, treino_id, treino_nome, finalizada_em, retroativo')
      .eq('aluna_id', perfil.id).not('finalizada_em', 'is', null).gte('finalizada_em', desde)
    if (s.error && !estaOffline()) return setMsg(mensagemErro(s.error))
    // Treinos concluídos sem internet que ainda estão na fila de envio contam como feitos desde já
    const naFila = sessoesConcluidasNaFila().filter(x => !(s.data || []).some(y => y.id === x.id))
    s.data = [...(s.data || []), ...naFila.filter(x => x.finalizada_em >= desde)]
    const fd = {}, fh = {}, sd = {}
    let n = 0
    ;(s.data || []).forEach(x => {
      const d = new Date(x.finalizada_em)
      fd[chaveDia(d)] = true
      ;(sd[chaveDia(d)] || (sd[chaveDia(d)] = [])).push(x)
      if (chaveDia(d) === chaveDia(new Date()) && x.treino_id) fh[x.treino_id] = true
      if (d >= iniMes) n++
    })
    setFeitos(fd); setFeitosHoje(fh); setMes(n); setSessoesDia(sd)

    // Treinos concluídos nos últimos 8 dias: um treino já feito antes do dia programado não aparece como próximo
    const recentes = await supabase.from('sessoes').select('treino_id, finalizada_em')
      .eq('aluna_id', perfil.id).not('finalizada_em', 'is', null).not('treino_id', 'is', null)
      .gte('finalizada_em', new Date(hoje0.getFullYear(), hoje0.getMonth(), hoje0.getDate() - 8).toISOString())
    const fpt = {}
    ;[...(recentes.data || []), ...naFila].forEach(x => { (fpt[x.treino_id] || (fpt[x.treino_id] = [])).push(x.finalizada_em) })
    setFeitosPorTreino(fpt)

    // Último treino da ficha principal (para a ordem do "próximo treino" quando a ficha não tem dias definidos)
    const u = idsPrincipal.length ? await supabase.from('sessoes').select('treino_id').eq('aluna_id', perfil.id)
      .not('finalizada_em', 'is', null).in('treino_id', idsPrincipal)
      .order('finalizada_em', { ascending: false }).limit(1).maybeSingle() : { data: null }
    const ultFila = naFila.filter(x => idsPrincipal.includes(x.treino_id)).sort((a, b) => b.finalizada_em.localeCompare(a.finalizada_em))[0]
    setUltimoId(ultFila && (!u.data || !u.data.finalizada_em || ultFila.finalizada_em > u.data.finalizada_em) ? ultFila.treino_id : (u.data ? u.data.treino_id : null))

    // Alongamentos e Flexibilidade: só mostra a seção se houver sequência prescrita
    const sq = await supabase.from('sequencias_alongamento').select('id, sequencia_alongamento_alunas!inner(aluna_id)', { count: 'exact', head: true })
      .eq('ativa', true).eq('modelo', false).eq('sequencia_alongamento_alunas.aluna_id', perfil.id)
    setSeqN(sq.error ? 0 : (sq.count || 0))

    // Aeróbico: mostra a seção se houver prescrição ativa ou atividade em andamento
    const pr = await supabase.from('aerobico_prescricoes').select('modalidade, tempo_previsto_min').eq('aluna_id', perfil.id).eq('ativa', true)
    const at = await supabase.from('aerobico_registros').select('id').eq('aluna_id', perfil.id).in('status', ['em_andamento', 'pausada']).limit(1)
    setAero({ presc: pr.error ? [] : (pr.data || []), ativa: !at.error && (at.data || []).length > 0 })

    // Modo offline: com internet, guarda no celular (em segundo plano) tudo o que a execução precisa para cada
    // treino da ficha principal e do treino alternativo. Sem internet, o app usa essas cópias.
    if (!estaOffline() && !visualizacao) {
      ;(async () => {
        const ids = [...idsPrincipal]
        if (alt.data) {
          const ta = await supabase.from('treinos')
            .select('*, treino_exercicios(id, ordem, series, repeticoes, exercicios(nome, grupo_muscular))')
            .eq('ficha_id', alt.data.id).order('ordem')
          if (!ta.error) ids.push(...(ta.data || []).map(x => x.id))
        }
        await guardarTreinosOffline(perfil.id, ids)
      })()
    }
  }
  useEffect(() => { carregar() }, [])

  if (exec) {
    return <Executar treino={exec} perfil={perfil} visualizacao={visualizacao} onSair={() => { setExec(null); setEscolher(false); if (tela === 'alternativo') setTela('home'); carregar() }} />
  }
  if (retro) {
    return <main><CargasRetroativas treino={retro.treino} data={retro.data} sessao={retro.sessao} perfil={perfil}
      onVoltar={() => setRetro(null)} onSalvo={() => { setRetro(null); carregar() }} /></main>
  }
  if (tela === 'aerobico') {
    return <main><AerobicoAluna perfil={perfil} onVoltar={() => { setTela('home'); carregar() }} /></main>
  }
  if (tela === 'alongamentos') {
    return <main><AlongAluna perfil={perfil} onVoltar={() => { setTela('home'); carregar() }} /></main>
  }
  if (tela === 'questionario' && ficha) {
    return <main><Questionario perfil={perfil} ficha={ficha} sit={situacaoFicha(ficha, feedback)} onVoltar={() => { setTela('home'); carregar() }} /></main>
  }
  if (tela === 'alternativo' && alternativa) {
    return <main><TreinoAlternativo ficha={alternativa} onIniciar={t => setExec(t)} onVoltar={() => { setTela('home'); carregar() }} /></main>
  }
  if (tela === 'historico') {
    return <main><Historico alunaId={perfil.id} titulo="Histórico de cargas" onVoltar={() => setTela('home')} /></main>
  }

  const hoje0 = zerar(new Date())
  const temPlano = treinos.some(t => (t.dias || []).length > 0)
  let treinoHoje = null
  if (temPlano) {
    treinoHoje = treinos.find(t => (t.dias || []).includes(hoje0.getDay())) || null
  } else if (treinos.length) {
    const i = treinos.findIndex(t => t.id === ultimoId)
    treinoHoje = treinos[(i + 1) % treinos.length]
  }
  const concluidoHoje = treinoHoje
    ? (temPlano ? !!feitosHoje[treinoHoje.id] : treinos.some(t => feitosHoje[t.id]))
    : false

  // Treino de hoje que a aluna já adiantou (feito antes de hoje, depois da última vez em que estava programado):
  // não aparece de novo como pendente; a tela oferece o próximo treino ainda não feito, para quem quiser treinar.
  const adiantadoEm = temPlano && treinoHoje && !concluidoHoje ? feitoAdiantado(treinos, treinoHoje, hoje0, feitosPorTreino) : null

  const iniSemana = new Date(hoje0.getFullYear(), hoje0.getMonth(), hoje0.getDate() - ((hoje0.getDay() + 6) % 7))
  const semana = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(iniSemana.getFullYear(), iniSemana.getMonth(), iniSemana.getDate() + i)
    const dow = d.getDay()
    const t = temPlano ? (treinos.find(x => (x.dias || []).includes(dow)) || null) : null
    const feito = !!feitos[chaveDia(d)]
    const eHoje = chaveDia(d) === chaveDia(hoje0)
    const estado = estadoDoDia({ feito, programado: !!t, passado: d < hoje0 })
    return { i, dow, t, estado, eHoje, data: d, passado: d < hoje0, sessoes: sessoesDia[chaveDia(d)] || [] }
  })

  const diaNome = hoje0.toLocaleDateString('pt-BR', { weekday: 'long' })

  // Lembrete do questionário de atualização no topo da tela (o primeiro lugar que a aluna vê): aparece enquanto ele
  // estiver aberto (última semana do período, ou atrasado) ou com correção liberada. "Lembrar amanhã" esconde só
  // hoje; enquanto isso, a linha de sempre continua na lista de seções.
  const questSit = situacaoFicha(ficha, feedback)
  const questAberto = questSit.estado === 'aberto' || questSit.estado === 'correcao'
  const questTopo = questAberto && adiadoQuest !== chaveDia(hoje0)
  const questDias = questSit.periodo ? Math.round((new Date(questSit.periodo.fim + 'T00:00:00') - hoje0) / 864e5) : null
  const zapHref = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent('Olá! Sou ' + perfil.nome + ', da consultoria EM Team.')}`

  let bloco = null
  if (ficha === null) {
    bloco = <div className="bloco calmo"><h3>Você ainda não tem uma ficha ativa</h3><p className="muted">Fale com o seu treinador para receber o seu treino.</p></div>
  } else if (ficha && treinos.length === 0) {
    bloco = <div className="bloco calmo"><h3>Sua ficha ainda não tem treinos</h3><p className="muted">Assim que o seu treinador montar, eles aparecem aqui.</p></div>
  } else if (ficha && !treinoHoje) {
    // Dia de descanso: mostra o próximo treino programado (só informativo, sem botão de iniciar) e mantém o aviso de descanso
    const prox = proximoTreino(treinos, hoje0, feitosPorTreino)
    const exProx = prox ? ordenados(prox.treino) : []
    bloco = (
      <div className="bloco calmo dia-descanso">
        {prox && (
          <div className="proximo">
            <div className="data topo-cat"><span>Próximo treino</span><CategoriaTreino categoria={prox.treino.categoria} /></div>
            <h3>{prox.treino.nome}</h3>
            <p className="prox-quando">Previsto para {quandoTexto(prox.data, prox.emDias)}.</p>
            {exProx.length > 0 && (
              <div className="previa">
                {exProx.slice(0, 3).map(x => (
                  <div key={x.id} className="linha-prev"><span>{x.exercicios ? x.exercicios.nome : ''}</span><strong>{x.series}×{x.repeticoes}</strong></div>
                ))}
                {exProx.length > 3 && <div className="data mais">e mais {exProx.length - 3} {exProx.length - 3 === 1 ? 'exercício' : 'exercícios'}</div>}
              </div>
            )}
          </div>
        )}
        <div className={prox ? 'descanso-aviso' : ''}>
          <h3 className="titulo-descanso"><Icone nome="descanso" tam={20} />Hoje é dia de descanso</h3>
          <p className="muted">{prox ? 'Aproveite para recuperar! ' : ''}Quer treinar mesmo assim? Toque em um dia da semana abaixo ou escolha um treino.</p>
        </div>
      </div>
    )
  } else if (ficha && treinoHoje && adiantadoEm) {
    const p0 = proximoTreino(treinos, hoje0, feitosPorTreino)
    const prox = p0 && p0.treino.id !== treinoHoje.id ? p0 : null   // ficha com um treino só: não oferece o mesmo de novo
    bloco = (
      <div className="bloco calmo dia-descanso adiantado">
        <div className="data topo-cat"><span>Hoje, {diaNome}</span><CategoriaTreino categoria={treinoHoje.categoria} /></div>
        <h3 className="titulo-descanso"><Icone nome="check" tam={20} />Treino de hoje já feito</h3>
        <p className="muted">Você adiantou o {treinoHoje.nome} {quandoFoi(adiantadoEm, hoje0)}. Hoje pode descansar.</p>
        {prox && (
          <div className="proximo">
            <div className="data topo-cat"><span>Quer treinar mesmo assim?</span><CategoriaTreino categoria={prox.treino.categoria} /></div>
            <h3>{prox.treino.nome}</h3>
            <p className="prox-quando">Próximo treino ainda não feito, previsto para {quandoTexto(prox.data, prox.emDias)}.</p>
            <button className="btn" onClick={() => setExec(prox.treino)}><Icone nome="play" tam={18} />Fazer {prox.treino.nome} hoje</button>
          </div>
        )}
        <button type="button" className="link-texto" onClick={() => setExec(treinoHoje)}>Refazer {treinoHoje.nome}</button>
      </div>
    )
  } else if (ficha && treinoHoje) {
    const ex = ordenados(treinoHoje)
    const resto = ex.length - 3
    bloco = (
      <div className="bloco">
        <div className="data topo-cat"><span>{concluidoHoje ? 'Concluído hoje' : (temPlano ? `Hoje, ${diaNome}` : 'Próximo treino')}</span><CategoriaTreino categoria={treinoHoje.categoria} /></div>
        <h2>{treinoHoje.nome}</h2>
        <div className="previa">
          {ex.slice(0, 3).map(x => (
            <div key={x.id} className="linha-prev"><span>{x.exercicios ? x.exercicios.nome : ''}</span><strong>{x.series}×{x.repeticoes}</strong></div>
          ))}
        </div>
        {resto > 0 && <div className="data mais">e mais {resto} {resto === 1 ? 'exercício' : 'exercícios'}</div>}
        <button className="btn" onClick={() => setExec(treinoHoje)}>
          <Icone nome="play" tam={18} />{concluidoHoje ? 'Treinar de novo' : 'Iniciar treino'}
        </button>
      </div>
    )
  }

  return (
    <main className="home">
      <div className="perfil">
        <Avatar perfil={perfil} onErro={setMsg} />
        <div className="grow">
          <h2>Oi, {perfil.nome.split(' ')[0]}</h2>
          <div className="muted">{ficha ? ficha.nome : 'Sem ficha ativa'}{ficha ? `, ${mes} ${mes === 1 ? 'treino' : 'treinos'} neste mês` : ''}</div>
        </div>
      </div>
      {msg && <p className="erro">{msg}</p>}
      {ficha === undefined && !msg && <p className="muted">Carregando…</p>}

      {questTopo && (
        <section className="quest-aviso-topo" aria-label="Questionário de atualização">
          <div className="qa-cab"><span className="qa-ico" aria-hidden="true"><Icone nome="questionario" tam={20} /></span>
            <strong>{questSit.estado === 'correcao' ? 'Correção do questionário liberada' : questSit.manual ? 'Seu treinador enviou o questionário' : 'Questionário de atualização'}</strong></div>
          <p>{questSit.estado === 'correcao' ? 'Seu treinador liberou a correção das suas respostas. Ajuste o que precisar e envie de novo.'
            : questSit.manual ? 'Responda o questionário de atualização para o seu treinador acompanhar como estão os treinos. Leva poucos minutos.'
            : questSit.atrasado ? 'Seu período de treino terminou. Responda o questionário para o seu próximo treino ser ajustado.'
            : `${questDias <= 0 ? 'Seu período termina hoje' : questDias === 1 ? 'Falta 1 dia para o fim do seu período' : `Faltam ${questDias} dias para o fim do seu período`}. Responda o questionário para o seu próximo treino ser ajustado. Leva poucos minutos.`}</p>
          <div className="qa-acoes">
            <button className="btn sm" onClick={() => setTela('questionario')}>{questSit.estado === 'correcao' ? 'Corrigir respostas' : 'Responder agora'}</button>
            <button type="button" className="link-texto" onClick={adiarQuest}>Lembrar amanhã</button>
          </div>
        </section>
      )}

      {bloco}

      {treinos.length > 0 && (
        <button className="link-texto" onClick={() => setEscolher(!escolher)}>
          {escolher ? 'Fechar lista' : 'Escolher outro treino'}
        </button>
      )}
      {escolher && (
        <div className="lista-escolha">
          {treinos.map(t => (
            <button key={t.id} className="linha-ex" onClick={() => setExec(t)}>
              {t.categoria && <span className="num cat-ico"><Icone nome={t.categoria.icone} tam={16} /></span>}
              <span className="grow"><strong>{t.nome}</strong><span className="muted bl">{t.categoria ? `${t.categoria.nome}, ` : ''}{t.treino_exercicios.length} exercícios</span></span>
              <Icone nome="chevron" tam={16} />
            </button>
          ))}
        </div>
      )}

      <div className="semana">
        {semana.map(d => {
          const cat = d.t ? d.t.categoria : null
          const icone = cat ? cat.icone : 'dumbbell'
          const rot = d.estado === 'feito' ? 'feito' : d.estado === 'falta' ? 'não realizado' : d.estado === 'plan' ? 'programado' : 'sem treino programado'
          return (
            // Dias que já passaram nesta semana abrem o check retroativo (marcar como feito / ver o que foi feito);
            // hoje e os próximos dias continuam abrindo o treino.
            <button key={d.i} disabled={!d.t && !d.passado} onClick={() => (d.passado ? setCheck(d) : d.t && setExec(d.t))}
              className={`dia-sem ${d.estado}${d.eHoje ? ' hoje' : ''}`}
              aria-label={`${ABREV[d.dow]}${d.t ? ', ' + d.t.nome : ''}, ${rot}${d.sessoes.some(x => x.retroativo) ? ' (marcado depois)' : ''}`}>
              <span className="bola">
                {d.estado === 'feito' && <Icone nome={cat ? cat.icone : 'check'} tam={16} />}
                {(d.estado === 'plan' || d.estado === 'falta') && <Icone nome={icone} tam={16} />}
                {d.estado === 'sem' && <Icone nome="descanso" tam={16} />}
                {d.estado === 'feito' && cat && <span className="selo"><Icone nome="check" tam={9} /></span>}
              </span>
              {ABREV[d.dow]}
            </button>
          )
        })}
      </div>
      {check && (
        <CheckRetroativo dia={check} treinos={treinos} perfil={perfil}
          onFechar={() => setCheck(null)} onFazer={t => { setCheck(null); setExec(t) }}
          onPreencher={(t, sessao) => { setCheck(null); setRetro({ treino: t, data: check.data, sessao }) }}
          onMudou={() => { setCheck(null); carregar() }} />
      )}
      <div className="legenda">
        <span><i className="pt plan" />Programado</span>
        <span><i className="pt feito" />Feito</span>
        <span><i className="pt falta" />Não realizado</span>
        <span><span className="pt-ico" aria-hidden="true"><Icone nome="descanso" tam={14} /></span>Descanso</span>
      </div>

      <div className="secoes">
      {(() => {
        const q = questSit
        if (q.estado !== 'aberto' && q.estado !== 'correcao') return null
        if (questTopo) return null   // já aparece no topo da tela
        return (
          <button className="linha-sec quest-chamada" onClick={() => setTela('questionario')}>
            <span className="ico"><Icone nome="questionario" tam={22} /></span>
            <span className="grow">
              <strong>Questionário de atualização</strong>
              <span className="muted bl">{q.estado === 'correcao' ? 'Correção liberada pelo treinador' : q.manual ? 'Enviado pelo seu treinador' : q.atrasado ? 'Seu período terminou: responda para a atualização do treino' : `Disponível até o fim do período (${fmtDia(q.periodo.fim)})`}</span>
            </span>
            <Icone nome="chevron" tam={16} />
          </button>
        )
      })()}
      {alternativa && (
        <button className="linha-sec alt-chamada" onClick={() => setTela('alternativo')}>
          <span className="ico"><Icone nome="modelos" tam={22} /></span>
          <span className="grow"><strong>Treino alternativo</strong><span className="muted bl">{alternativa.nome} · para quando não der para seguir a rotina</span></span>
          <Icone nome="chevron" tam={16} />
        </button>
      )}
      {seqN > 0 && (
        <button className="linha-sec" onClick={() => setTela('alongamentos')}>
          <span className="ico"><Icone nome="alongar" tam={22} /></span>
          <span className="grow"><strong>Alongamentos e Flexibilidade</strong><span className="muted bl">Para fazer antes do treino</span></span>
          <Icone nome="chevron" tam={16} />
        </button>
      )}

      {(aero.presc.length > 0 || aero.ativa) && (
        <button className="linha-sec" onClick={() => setTela('aerobico')}>
          <span className="ico"><Icone nome="coracao" tam={22} /></span>
          <span className="grow">
            <strong>Aeróbico</strong>
            <span className="muted bl">
              {aero.ativa ? 'Atividade em andamento'
                : aero.presc.length === 1 ? `${aero.presc[0].modalidade}${aero.presc[0].tempo_previsto_min ? `, ${aero.presc[0].tempo_previsto_min} min` : ''}`
                : `${aero.presc.length} prescrições`}
            </span>
          </span>
          <Icone nome="chevron" tam={16} />
        </button>
      )}

      {/* Mesmo formato para todas as seções: ícone, título, descrição curta e seta */}
      <button className="linha-sec" onClick={() => setTela('historico')}>
        <span className="ico"><Icone nome="grafico" tam={22} /></span>
        <span className="grow"><strong>Histórico de cargas</strong><span className="muted bl">A evolução das suas cargas</span></span>
        <Icone nome="chevron" tam={16} />
      </button>
      {WHATSAPP && (
        <a className="linha-sec" href={zapHref} target="_blank" rel="noreferrer">
          <span className="ico"><Icone nome="conversa" tam={22} /></span>
          <span className="grow"><strong>Falar com o treinador</strong><span className="muted bl">Abre uma conversa no WhatsApp</span></span>
          <Icone nome="chevron" tam={16} />
        </a>
      )}
      </div>
    </main>
  )
}

// Check retroativo: a aluna treinou num dia desta semana e esqueceu de registrar no app. Marca o dia como feito
// (uma sessão concluída naquele dia, sem cargas, marcada como "retroativo"), ou desfaz um check marcado por engano.
// Só dias que já passaram na semana atual (segunda a domingo); a semana anterior não muda mais.
function CheckRetroativo({ dia, treinos, perfil, onFechar, onFazer, onMudou, onPreencher }) {
  const sugerido = dia.t || treinos[0] || null
  const [treinoId, setTreinoId] = useState(sugerido ? sugerido.id : '')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [series, setSeries] = useState({})   // checks retroativos: quantas séries têm registradas
  useEffect(() => {
    dia.sessoes.filter(x => x.retroativo).forEach(x => {
      supabase.from('registros_series').select('id', { count: 'exact', head: true }).eq('sessao_id', x.id)
        .then(({ count, error }) => { if (!error) setSeries(m => ({ ...m, [x.id]: count || 0 })) })
    })
  }, [dia])
  useEffect(() => {
    const f = e => { if (e.key === 'Escape') onFechar() }
    document.addEventListener('keydown', f)
    return () => document.removeEventListener('keydown', f)
  }, [onFechar])
  const nomeDia = dia.data.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })
  const escolhido = treinos.find(t => t.id === treinoId) || null

  async function marcar() {
    if (!escolhido) return
    setSalvando(true); setErro('')
    const quando = new Date(dia.data.getFullYear(), dia.data.getMonth(), dia.data.getDate(), 12).toISOString()
    const { error } = await supabase.from('sessoes').insert({
      aluna_id: perfil.id, treino_id: escolhido.id, treino_nome: escolhido.nome, iniciada_em: quando, finalizada_em: quando, retroativo: true,
    })
    setSalvando(false)
    if (error) return setErro(mensagemErro(error))
    onMudou()
  }
  async function desfazer(sessao) {
    setSalvando(true); setErro('')
    const { error } = await supabase.from('sessoes').delete().eq('id', sessao.id).eq('retroativo', true)
    setSalvando(false)
    if (error) return setErro(mensagemErro(error))
    onMudou()
  }

  return (
    <div className="ck-fundo" onClick={e => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="ck card" role="dialog" aria-modal="true" aria-labelledby="t-ck">
        <h3 id="t-ck">{nomeDia.charAt(0).toUpperCase() + nomeDia.slice(1)}</h3>
        {dia.sessoes.length > 0 ? (
          <>
            {dia.sessoes.map(x => (
              <div key={x.id} className="ck-feito">
                <span className="ck-ok"><Icone nome="check" tam={16} /></span>
                <span className="grow"><strong>{x.treino_nome || 'Treino'}</strong>
                  <span className="muted bl">{!x.retroativo ? 'Feito pelo app' : series[x.id] ? `Marcado depois, com ${series[x.id]} ${series[x.id] === 1 ? 'série registrada' : 'séries registradas'}` : 'Marcado depois, sem cargas registradas'}</span></span>
                {x.retroativo && (
                  <span className="ck-botoes">
                    <button type="button" className="btn sec sm" disabled={salvando} onClick={() => onPreencher(treinos.find(t => t.id === x.treino_id) || { id: x.treino_id, nome: x.treino_nome }, x)}>{series[x.id] ? 'Editar cargas' : 'Preencher cargas'}</button>
                    <button type="button" className="btn sec sm" disabled={salvando} onClick={() => desfazer(x)}>Desfazer</button>
                  </span>
                )}
              </div>
            ))}
            {erro && <p className="erro">{erro}</p>}
            <button type="button" className="btn sec ck-largo" onClick={onFechar}>Fechar</button>
          </>
        ) : (
          <>
            <p className="muted">{dia.t ? `Era dia do ${dia.t.nome}. ` : 'Era dia de descanso. '}Você treinou neste dia e esqueceu de registrar no app?</p>
            {treinos.length > 1 && (
              <label className="campo-rotulo">Treino feito
                <select value={treinoId} onChange={e => setTreinoId(e.target.value)}>
                  {treinos.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
                </select>
              </label>
            )}
            {erro && <p className="erro">{erro}</p>}
            <button type="button" className="btn ck-largo" disabled={!escolhido || salvando} aria-busy={salvando} onClick={marcar}>
              <Icone nome="check" tam={18} />{salvando ? 'Marcando…' : `Marcar ${escolhido ? escolhido.nome : 'treino'} como feito`}</button>
            <button type="button" className="btn sec ck-largo" disabled={!escolhido || salvando} onClick={() => onPreencher(escolhido, null)}>
              <Icone nome="lapiz" tam={18} />Marcar e preencher as cargas</button>
            <p className="muted pequeno ck-nota">Marcar só o check conta o treino como feito neste dia, sem cargas. Preenchendo, as cargas entram no seu histórico neste dia.</p>
            <div className="ck-acoes">
              {escolhido && <button type="button" className="link-texto" onClick={() => onFazer(escolhido)}>Fazer o treino agora</button>}
              <button type="button" className="link-texto" onClick={onFechar}>Cancelar</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
