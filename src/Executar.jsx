import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import { ytEmbed } from './Exercicios'
import Icone from './Icone'
import { blocosDoExercicio, expandir, chaveUltimo, resumo } from './seriesUtil'
import './aluna.css'
import ResumoTreino from './Resumo'
import Etiqueta from './Etiqueta'
import { unidades, rodadas, descansoDaRodada } from './bisetUtil'
import { useDialogo } from './Dialogo'
import { TITULO_DICA, fmtCarga } from './progressaoUtil'
import { buscarPrescricao, buscarUltimos } from './execDados'
import { estaOffline } from './offline'
import { enviar, novaId, pendentesDaSessao, sessaoAbertaLocal, guardarSessaoAberta, esquecerSessaoAberta } from './filaOffline'

const fmtT = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const primeiroNumero = t => { const m = String(t || '').match(/\d+/); return m ? m[0] : '' }
const numeroDe = t => { const m = String(t || '').match(/\d+(?:[.,]\d+)?/); return m ? m[0] : '' }
const chave = (ex, slot) => `${ex.exercicio_id}:${slot.numero}`
const principalDe = ex => ex.blocos.find(b => b.categorias_serie && b.categorias_serie.principal) || ex.blocos[0]
// Orientações que a aluna vê: as próprias do treino; em treinos antigos (campo vazio no banco), as da biblioteca.
const orientDe = ex => (ex.orientacoes != null ? ex.orientacoes : (ex.exercicios ? ex.exercicios.orientacoes : null))
const nomeDe = ex => (ex.exercicios ? ex.exercicios.nome : '')
const prescricaoDe = ex => ex.blocos.map(b => `${b.categorias_serie.nome} ${b.series}×${b.repeticoes || '–'}${b.carga ? ` (${b.carga})` : ''}`).join(' · ')

// visualizacao: o admin está vendo como a aluna. A tela é a mesma, mas nada é gravado:
// não abre sessão, não salva séries e não finaliza o treino (os toques valem só nesta tela).
export default function Executar({ treino, perfil, onSair, visualizacao = false }) {
  const [itens, setItens] = useState([])
  const [sessao, setSessao] = useState(null)
  const [reg, setReg] = useState({})
  // Séries que a aluna digitou, concluiu ou que já estavam salvas: aparecem como registradas.
  // As demais mostram a sugestão da última vez em tom mais claro. Só afeta a aparência, não o salvamento.
  const [tocados, setTocados] = useState({})
  const [resumoDe, setResumoDe] = useState(null)   // sessão finalizada: mostra o resumo antes de voltar ao início
  const [ultimo, setUltimo] = useState({})
  const [resumoLocal, setResumoLocal] = useState(false)   // treino concluído com registros ainda na fila (sem internet)
  const [semRede, setSemRede] = useState(estaOffline())
  useEffect(() => {
    const off = () => setSemRede(true), on = () => setSemRede(false)
    window.addEventListener('emteam-offline', off); window.addEventListener('emteam-online', on)
    return () => { window.removeEventListener('emteam-offline', off); window.removeEventListener('emteam-online', on) }
  }, [])
  const [dicaAnt, setDicaAnt] = useState({})   // Dica do Emerson da última execução de cada exercício (orientação; a prescrição não muda)
  const [idx, setIdx] = useState(null)
  const [fim, setFim] = useState(null)
  const [ate, setAte] = useState(null)
  const [agora, setAgora] = useState(Date.now())
  const [carregando, setCarregando] = useState(true)
  const [msg, setMsg] = useState('')
  const [histEx, setHistEx] = useState(null)
  const legado = useRef(false)   // true quando o banco ainda não tem a migração da Etapa 7.1
  const fila = useRef({})   // salvamentos de cada série, um depois do outro (o último toque sempre prevalece)
  const { confirmar } = useDialogo()

  useEffect(() => {
    (async () => {
      const pr = await buscarPrescricao(treino.id)
      legado.current = pr.legado
      if (pr.error) { setMsg(estaOffline() ? 'Sem internet, e este treino ainda não foi guardado no celular. Abra o app com internet uma vez para guardar seus treinos.' : mensagemErro(pr.error)); return setCarregando(false) }
      const lista = pr.lista
      setItens(lista)

      if (visualizacao) {
        setSessao({ id: null }); setReg({}); setTocados({})
        await carregarUltimos(lista, null)
        return setCarregando(false)
      }
      // Sessão do treino (funciona com ou sem internet): primeiro a que foi aberta neste aparelho (ex.: treino
      // iniciado sem internet), depois a que está aberta no servidor, senão uma nova. A sessão nova nasce com a
      // identificação criada aqui e vai pela fila de envio (filaOffline): sem conexão, é enviada quando ela voltar.
      let sess = sessaoAbertaLocal(treino.id)
      if (!sess && !estaOffline()) {
        const desde = new Date(Date.now() - 12 * 3600 * 1000).toISOString()
        const s = await supabase.from('sessoes').select('*').eq('aluna_id', perfil.id)
          .eq('treino_id', treino.id).is('finalizada_em', null).gte('iniciada_em', desde)
          .order('iniciada_em', { ascending: false }).limit(1).maybeSingle()
        if (s.data && !s.data.finalizada_em) sess = s.data
      }
      if (!sess) {
        const nova = { id: novaId(), aluna_id: perfil.id, treino_id: treino.id, treino_nome: treino.nome, iniciada_em: new Date().toISOString() }
        const n = await enviar({ tabela: 'sessoes', tipo: 'insert', dados: nova })
        if (!n.ok) { setMsg(mensagemErro(n.error)); return setCarregando(false) }
        sess = nova
      }
      guardarSessaoAberta(treino.id, { id: sess.id, iniciada_em: sess.iniciada_em })
      setSessao(sess)

      // Séries já registradas: as do servidor (ou da cópia guardada) e as que ainda estão na fila de envio
      const r = estaOffline() ? { data: [] } : await supabase.from('registros_series').select('*').eq('sessao_id', sess.id)
      const m = {}
      ;[...(r.data || []), ...pendentesDaSessao(sess.id).filter(x => x.tabela === 'registros_series').map(x => x.dados)].forEach(x => {
        m[`${x.exercicio_id}:${x.numero_serie}`] = { carga: x.carga_kg ?? '', reps: x.repeticoes ?? '', concluida: x.concluida }
      })
      setReg(m)
      setTocados(Object.fromEntries(Object.keys(m).map(k => [k, true])))

      // Sem internet, usa exatamente a consulta guardada pela tela inicial (sem excluir esta sessão, que é nova)
      await carregarUltimos(lista, estaOffline() ? null : sess.id)
      setCarregando(false)
    })()
  }, [])

  useEffect(() => {
    if (!ate) return
    const id = setInterval(() => {
      const n = Date.now()
      setAgora(n)
      if (n >= ate) { setAte(null); if (navigator.vibrate) navigator.vibrate(300) }
    }, 500)
    return () => clearInterval(id)
  }, [ate])

  // Última carga de cada exercício, separada por categoria (a principal não se mistura com aquecimento etc.)
  async function carregarUltimos(lista, sessaoAtual) {
    const { ultimo: u, dicas } = await buscarUltimos(perfil.id, lista, sessaoAtual, legado.current)
    setUltimo(u); setDicaAnt(dicas)
  }

  function valor(ex, slot) {
    const r = reg[chave(ex, slot)]
    if (r) return r
    const u = ultimo[chaveUltimo(ex.exercicio_id, slot.bloco.categoria_id)]
    return { carga: u ? (u.carga_kg ?? '') : '', reps: u ? (u.repeticoes ?? '') : '', concluida: false }
  }

  function editar(ex, slot, campo, val) {
    setTocados(t => ({ ...t, [chave(ex, slot)]: true }))
    setReg(r => ({ ...r, [chave(ex, slot)]: { ...valor(ex, slot), [campo]: val } }))
  }

  // Ao digitar e tocar no ✓ em seguida, saem dois salvamentos quase juntos (o do campo e o do ✓).
  // A fila garante que cheguem ao banco na ordem em que aconteceram, para a série não ficar como "não concluída".
  function salvar(ex, slot, novo = {}) {
    const atual = { ...valor(ex, slot), ...novo }
    const k = chave(ex, slot)
    setReg(r => ({ ...r, [k]: atual }))
    if (visualizacao) return Promise.resolve()   // visualização: só na tela
    const p = (fila.current[k] || Promise.resolve()).then(() => gravar(ex, slot, atual))
    fila.current[k] = p.catch(() => {})
    return p
  }

  async function gravar(ex, slot, atual) {
    const c = parseFloat(String(atual.carga).replace(',', '.'))
    const rp = parseInt(atual.reps, 10)
    const base = {
      sessao_id: sessao.id, aluna_id: perfil.id, exercicio_id: ex.exercicio_id, numero_serie: slot.numero,
      carga_kg: Number.isNaN(c) ? null : c, repeticoes: Number.isNaN(rp) ? null : rp,
      concluida: atual.concluida, registrado_em: new Date().toISOString(),
    }
    const completo = legado.current ? base : { ...base, categoria_id: slot.bloco.categoria_id, bloco_id: slot.bloco.id }
    // Pela fila: sem conexão, a série fica guardada no aparelho e é enviada depois (sem erro na tela)
    const r = await enviar({ tabela: 'registros_series', tipo: 'upsert', dados: completo, onConflict: 'sessao_id,exercicio_id,numero_serie' })
    setMsg(r.ok ? '' : mensagemErro(r.error))
  }

  // Séries com carga ou repetições digitadas, mas sem o ✓: não iniciam o descanso nem entram no resumo.
  function pendentes(lista) {
    return lista.flatMap(ex => ex.slots.filter(slot => {
      const k = chave(ex, slot), r = reg[k]
      return tocados[k] && r && !r.concluida && (String(r.carga ?? '') !== '' || String(r.reps ?? '') !== '')
    }).map(slot => [ex, slot]))
  }

  // Antes de avançar ou finalizar, pergunta se as séries preenchidas sem ✓ foram feitas.
  async function conferirPendentes(lista) {
    const p = pendentes(lista)
    if (!p.length) return
    const ok = await confirmar({
      titulo: p.length === 1 ? 'Marcar 1 série como feita?' : `Marcar ${p.length} séries como feitas?`,
      texto: 'Você preencheu carga ou repetições, mas não tocou em ✓. Séries sem ✓ não entram no seu resumo nem no histórico.',
      acao: 'Marcar como feitas', cancelar: 'Deixar como está',
    })
    if (ok) await Promise.all(p.map(([ex, slot]) => salvar(ex, slot, { concluida: true })))
  }

  function alternar(ex, slot, ultimaDoTreino) {
    const concl = !valor(ex, slot).concluida
    salvar(ex, slot, { concluida: concl })
    const desc = slot.bloco.descanso_seg
    if (concl && desc && !ultimaDoTreino) {
      setAte(Date.now() + desc * 1000); setAgora(Date.now())
    }
  }

  // Bi-set: cada série é registrada no seu exercício, como sempre. O descanso só começa quando as duas séries
  // da rodada estiverem concluídas (o primeiro exercício não tem intervalo), com o tempo do segundo exercício.
  function alternarNoBiset(ex, slot, r, exA, exB, fimDoTreino) {
    const concl = !valor(ex, slot).concluida
    salvar(ex, slot, { concluida: concl })
    if (!concl) return
    const outro = ex === exA ? (r.b ? [exB, r.b] : null) : (r.a ? [exA, r.a] : null)
    const outroFeito = !outro || valor(outro[0], outro[1]).concluida
    const desc = descansoDaRodada(r)
    if (outroFeito && desc && !fimDoTreino) { setAte(Date.now() + desc * 1000); setAgora(Date.now()) }
  }

  // Histórico de cargas dentro do exercício: somente séries principais
  async function abrirHist(ex) {
    if (histEx && histEx.id === ex.exercicio_id) return setHistEx(null)
    const { data, error } = await supabase.from(legado.current ? 'registros_series' : 'registros_principais')
      .select('carga_kg, repeticoes, registrado_em').eq('aluna_id', perfil.id)
      .eq('exercicio_id', ex.exercicio_id).eq('concluida', true).not('carga_kg', 'is', null)
      .order('registrado_em', { ascending: false }).limit(60)
    if (error) return setMsg(mensagemErro(error))
    const m = {}
    data.forEach(r => {
      const k = new Date(r.registrado_em).toLocaleDateString('sv-SE')
      const c = Number(r.carga_kg), rp = r.repeticoes || 0
      if (!m[k] || c > m[k].carga || (c === m[k].carga && rp > m[k].reps)) m[k] = { k, carga: c, reps: rp }
    })
    setHistEx({ id: ex.exercicio_id, dias: Object.values(m).sort((a, b) => b.k.localeCompare(a.k)).slice(0, 5) })
  }

  const feitas = ex => ex.slots.filter(s => valor(ex, s).concluida).length

  async function finalizar(e) {
    e.preventDefault()
    if (visualizacao) { setAte(null); return onSair() }   // visualização: o treino não é finalizado
    const r = await enviar({
      tabela: 'sessoes', tipo: 'update', filtro: { id: sessao.id },
      dados: { finalizada_em: new Date().toISOString(), cansaco: fim.cansaco || null, observacao: fim.obs || null, treino_id: treino.id, treino_nome: treino.nome },
    })
    if (!r.ok) return setMsg(mensagemErro(r.error))
    esquecerSessaoAberta(treino.id)
    setAte(null)
    // Com algo ainda na fila (sem internet), o resumo completo só existe depois do envio: mostra o resumo local
    if (r.naFila || pendentesDaSessao(sessao.id).length) setResumoLocal(true)
    else setResumoDe(sessao.id)
  }

  if (carregando) return <p className="center">Carregando treino…</p>
  const us = unidades(itens)   // exercício simples ou bi-set (par); a navegação anda de unidade em unidade

  const restante = ate ? Math.max(0, Math.ceil((ate - agora) / 1000)) : 0
  const barra = ate && (
    <div className="descanso" role="timer">
      <div><div className="rot">Descanso</div><span className="tempo">{fmtT(restante)}</span></div>
      <div>
        <button onClick={() => setAte(a => a + 15000)}>+15 s</button>
        <button onClick={() => setAte(null)}>Pular</button>
      </div>
    </div>
  )

  const tabelaHist = ex => histEx && histEx.id === ex.exercicio_id && (
    <div className="card">
      {histEx.dias.length === 0
        ? <p className="muted" style={{ margin: 0 }}>Ainda sem registros principais deste exercício.</p>
        : (
          <table className="hist" style={{ margin: 0 }}>
            <tbody>
              {histEx.dias.map(d => (
                <tr key={d.k}>
                  <td>{new Date(d.k + 'T12:00:00').toLocaleDateString('pt-BR')}</td>
                  <td>{d.carga} kg</td><td>{d.reps} reps</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </div>
  )
  const avisoSemInternet = semRede ? <p className="aviso-offline" role="status"><Icone nome="sino" tam={16} /><span><strong>Sem internet.</strong> Pode seguir o treino normalmente: as séries ficam salvas no celular e são enviadas sozinhas quando a conexão voltar.</span></p> : null
  const topoExec = (
    <>
    <div className="topo-exec">
      <button className="icone-btn" onClick={() => setIdx(null)} aria-label="Voltar à lista de exercícios"><Icone nome="voltar" /></button>
      <div className="grow">
        <div className="muted">{treino.nome}, exercício {idx + 1} de {us.length}</div>
        <div className="regua-prog" aria-hidden="true">
          {us.map((_, i) => <i key={i} className={i < idx ? 'f' : i === idx ? 'a' : ''} />)}
        </div>
      </div>
    </div>
    {avisoSemInternet}
    </>
  )
  const acoes = (ehUltimo, extra) => (
    <div className="acoes-exec">
      {extra}
      {!ehUltimo
        ? <button className="btn" onClick={async () => { await conferirPendentes(us[idx].itens); setIdx(idx + 1) }}>Próximo exercício<Icone nome="chevron" tam={16} /></button>
        : <button className="btn" onClick={async () => { await conferirPendentes(itens); setFim({ cansaco: 0, obs: '' }) }}>Finalizar treino</button>}
    </div>
  )

  if (resumoDe) {
    return <main><ResumoTreino sessaoId={resumoDe} onFechar={onSair} rotuloFechar="Voltar ao início" comDestaque /></main>
  }
  // Treino concluído sem internet: o resumo completo (volume, destaques, Dica do Emerson) é calculado no servidor
  // depois do envio. Aqui, o que já se sabe no aparelho.
  if (resumoLocal) {
    const series = Object.values(reg).filter(v => v.concluida).length
    const exs = itens.filter(ex => ex.slots.some(sl => valor(ex, sl).concluida)).length
    return (
      <main>
        <section className="resumo">
          <div className="resumo-topo"><span className="resumo-eti">Treino concluído</span><h2>{treino.nome}</h2></div>
          <p className="aviso-offline" role="status"><Icone nome="check" tam={16} /><span><strong>Tudo salvo no celular.</strong> Seus registros serão enviados sozinhos quando a internet voltar. O resumo completo fica no seu histórico depois do envio.</span></p>
          <div className="resumo-local">
            <div><strong>{series}</strong><span>{series === 1 ? 'série concluída' : 'séries concluídas'}</span></div>
            <div><strong>{exs}</strong><span>{exs === 1 ? 'exercício' : 'exercícios'}</span></div>
          </div>
          <button className="btn resumo-fechar" onClick={onSair}>Voltar ao início</button>
        </section>
      </main>
    )
  }

  if (fim) {
    return (
      <main className="exec">
        <form onSubmit={finalizar} className="card">
          <h3>Finalizar {treino.nome}</h3>
          <p className="muted">Como foi o cansaço hoje? De 1 (leve) a 5 (exaustivo).</p>
          <div className="cansaco">
            {[1, 2, 3, 4, 5].map(n => (
              <button type="button" key={n} className={fim.cansaco === n ? 'on' : ''} onClick={() => setFim({ ...fim, cansaco: n })}>{n}</button>
            ))}
          </div>
          <textarea rows="3" placeholder="Observação para o treinador (opcional)" value={fim.obs} onChange={e => setFim({ ...fim, obs: e.target.value })} />
          {msg && <p className="erro">{msg}</p>}
          <div className="row">
            <button className="btn">Concluir treino</button>
            <button type="button" className="btn sec" onClick={() => setFim(null)}>Voltar</button>
          </div>
        </form>
      </main>
    )
  }

  if (idx !== null && us[idx] && us[idx].tipo === 'biset') {
    const [a, b] = us[idx].itens
    const rs = rodadas(a.slots, b.slots)
    const ehUltimo = idx === us.length - 1
    const temSugestao = [a, b].some(ex => ex.slots.some(s => !valor(ex, s).concluida && !tocados[chave(ex, s)] && (valor(ex, s).carga !== '' || valor(ex, s).reps !== '')))
    return (
      <main className={'exec' + (ate ? ' pad-desc' : '')}>
        {topoExec}
        <div className="biset-exec-cab"><Etiqueta tipo="destaque">Bi-set</Etiqueta></div>
        <h2 className="ex-nome">{nomeDe(a)} + {nomeDe(b)}</h2>
        <p className="biset-dica">Faça os dois em sequência, sem descanso entre eles. O descanso começa quando você concluir a série dos dois.</p>

        {[a, b].map((ex, k) => {
          const pb = principalDe(ex)
          const u = ultimo[chaveUltimo(ex.exercicio_id, pb.categoria_id)]
          const emb = ytEmbed(ex.exercicios ? ex.exercicios.video_url : '')
          const orient = orientDe(ex)
          return (
            <section key={ex.id} className="ex-biset" aria-label={`Exercício ${k + 1} do bi-set: ${nomeDe(ex)}`}>
              <div className="ex-biset-cab">
                <span className="bx">{k + 1}</span>
                <div className="grow"><strong>{nomeDe(ex)}</strong><span className="muted bl">{prescricaoDe(ex)}</span></div>
              </div>
              {u && <div className="ultima">Última vez: {u.carga_kg ?? '–'} kg, {u.repeticoes ?? '–'} repetições</div>}
              {dicaAnt[ex.exercicio_id] && <DicaAnterior d={dicaAnt[ex.exercicio_id]} />}
              {(orient || ex.observacao || emb) && (
                <details className="como-fazer">
                  <summary>Como fazer</summary>
                  {orient && <p className="orient">{orient}</p>}
                  {ex.observacao && <p className="orient"><strong>Observação:</strong> {ex.observacao}</p>}
                  {emb && <iframe className="video" src={emb} allowFullScreen title={nomeDe(ex)} />}
                </details>
              )}
              <button className="link-texto ex-biset-hist" onClick={() => abrirHist(ex)}>
                <Icone nome="grafico" tam={16} />{histEx && histEx.id === ex.exercicio_id ? 'Ocultar histórico' : 'Histórico de cargas'}
              </button>
              {tabelaHist(ex)}
            </section>
          )
        })}

        {temSugestao && <p className="dica-sugestao">Números em cinza são da última vez. Ajuste se precisar e toque em <Icone nome="check" tam={14} /> para registrar.</p>}

        <div className="rodadas">
          {rs.map(r => {
            const linhas = [[a, r.a, 1], [b, r.b, 2]].filter(x => x[1])
            const completa = linhas.every(([ex, slot]) => valor(ex, slot).concluida)
            const cats = [...new Set(linhas.map(([, slot]) => slot.bloco.categorias_serie.nome))].join(' + ')
            return (
              <div key={r.i} className={'rodada' + (completa ? ' completa' : '')} role="group" aria-label={`Série ${r.i + 1} do bi-set`}>
                <div className="rodada-cab">
                  <strong>Série {r.i + 1}</strong>
                  <span className="muted">{cats}</span>
                  {completa && <span className="rodada-ok"><Icone nome="check" tam={14} />Feita</span>}
                </div>
                {linhas.map(([ex, slot, n]) => {
                  const v = valor(ex, slot)
                  const sug = !v.concluida && !tocados[chave(ex, slot)] ? ' sugerido' : ''
                  const nome = nomeDe(ex)
                  return (
                    <div key={n} className={'serie' + (v.concluida ? ' done' : '') + sug} style={{ '--cat': slot.bloco.categorias_serie.cor }}>
                      <span className="bx pequena" title={nome}>{n}</span>
                      <label className="campo">
                        <input inputMode="decimal" placeholder={numeroDe(slot.bloco.carga) || '0'} value={v.carga} aria-label={`Carga de ${nome}, série ${r.i + 1}`}
                          onChange={e => editar(ex, slot, 'carga', e.target.value)} onBlur={() => salvar(ex, slot)} />
                        <span className="un">kg</span>
                      </label>
                      <label className="campo">
                        <input inputMode="numeric" placeholder={primeiroNumero(slot.bloco.repeticoes)} value={v.reps} aria-label={`Repetições de ${nome}, série ${r.i + 1}`}
                          onChange={e => editar(ex, slot, 'reps', e.target.value)} onBlur={() => salvar(ex, slot)} />
                        <span className="un">reps</span>
                      </label>
                      <button className={'chk' + (v.concluida ? ' on' : '')} aria-pressed={v.concluida}
                        aria-label={`Concluir série ${r.i + 1} de ${nome}`}
                        onClick={() => alternarNoBiset(ex, slot, r, a, b, ehUltimo && r.i === rs.length - 1)}>
                        <Icone nome="check" tam={22} />
                      </button>
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
        {msg && <p className="erro">{msg}</p>}
        {acoes(ehUltimo)}
        {barra}
      </main>
    )
  }

  if (idx !== null) {
    const ex = us[idx].itens[0]
    const emb = ytEmbed(ex.exercicios ? ex.exercicios.video_url : '')
    const ehUltimoEx = idx === us.length - 1
    const nome = ex.exercicios ? ex.exercicios.nome : ''
    const pb = principalDe(ex)
    const u = ultimo[chaveUltimo(ex.exercicio_id, pb.categoria_id)]
    return (
      <main className={'exec' + (ate ? ' pad-desc' : '')}>
        {topoExec}

        {emb && <iframe className="video" src={emb} allowFullScreen title={nome} />}
        <h2 className="ex-nome">{nome}</h2>
        {u && <div className="ultima">Última vez ({pb.categorias_serie.nome.toLowerCase()}): {u.carga_kg ?? '–'} kg, {u.repeticoes ?? '–'} repetições</div>}
        {dicaAnt[ex.exercicio_id] && <DicaAnterior d={dicaAnt[ex.exercicio_id]} />}
        {orientDe(ex) && <p className="orient">{orientDe(ex)}</p>}
        {ex.observacao && <p className="orient"><strong>Observação:</strong> {ex.observacao}</p>}

        {ex.slots.some(s => !valor(ex, s).concluida && !tocados[chave(ex, s)] && (valor(ex, s).carga !== '' || valor(ex, s).reps !== '')) && (
          <p className="dica-sugestao">Números em cinza são da última vez. Ajuste se precisar e toque em <Icone nome="check" tam={14} /> para registrar.</p>
        )}

        {ex.blocos.map((b, bi) => {
          const cat = b.categorias_serie
          const slotsB = ex.slots.filter(s => s.bloco === b)
          return (
            <div key={b.id || `p${bi}`} className="bloco-exec" style={{ '--cat': cat.cor }}>
              <div className="bloco-cab">
                <span className="cat-tag"><i className="cat-dot" />{cat.nome}</span>
                <span className="muted">
                  {b.series} {b.series === 1 ? 'série' : 'séries'} de {b.repeticoes || '–'}
                  {b.carga ? `, carga ${b.carga}` : ''}{b.descanso_seg ? `, descanso ${b.descanso_seg} s` : ''}
                </span>
              </div>
              {b.observacao && <p className="orient" style={{ margin: '4px 0' }}>{b.observacao}</p>}
              <div className="series">
                {slotsB.map(slot => {
                  const v = valor(ex, slot)
                  const sug = !v.concluida && !tocados[chave(ex, slot)] ? ' sugerido' : ''
                  return (
                    <div key={slot.numero} className={'serie' + (v.concluida ? ' done' : '') + sug}>
                      <span className="n">{slot.k}</span>
                      <label className="campo">
                        <input inputMode="decimal" placeholder={numeroDe(b.carga) || '0'} value={v.carga} aria-label={`Carga da série ${slot.k} de ${cat.nome}`}
                          onChange={e => editar(ex, slot, 'carga', e.target.value)} onBlur={() => salvar(ex, slot)} />
                        <span className="un">kg</span>
                      </label>
                      <label className="campo">
                        <input inputMode="numeric" placeholder={primeiroNumero(b.repeticoes)} value={v.reps} aria-label={`Repetições da série ${slot.k} de ${cat.nome}`}
                          onChange={e => editar(ex, slot, 'reps', e.target.value)} onBlur={() => salvar(ex, slot)} />
                        <span className="un">reps</span>
                      </label>
                      <button className={'chk' + (v.concluida ? ' on' : '')} aria-pressed={v.concluida}
                        aria-label={`Concluir série ${slot.k} de ${cat.nome}`} onClick={() => alternar(ex, slot, ehUltimoEx && slot.numero === ex.slots.length)}>
                        <Icone nome="check" tam={22} />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
        {msg && <p className="erro">{msg}</p>}

        {tabelaHist(ex)}

        {acoes(ehUltimoEx, (
          <button className="link-texto" style={{ margin: 0 }} onClick={() => abrirHist(ex)}>
            <Icone nome="grafico" tam={18} />{histEx && histEx.id === ex.exercicio_id ? 'Ocultar histórico' : 'Histórico de cargas'}
          </button>
        ))}
        {barra}
      </main>
    )
  }

  const totalSeries = itens.reduce((a, x) => a + x.slots.length, 0)
  const concluidas = itens.reduce((a, x) => a + feitas(x), 0)
  return (
    <main className={'exec' + (ate ? ' pad-desc' : '')}>
      <div className="topo-exec">
        <button className="icone-btn" onClick={onSair} aria-label="Sair do treino"><Icone nome="voltar" /></button>
        <div className="grow">
          <h2 style={{ margin: 0 }}>{treino.nome}</h2>
          <div className="muted">{concluidas} de {totalSeries} séries concluídas</div>
        </div>
      </div>
      {avisoSemInternet}
      {msg && <p className="erro">{msg}</p>}
      {itens.length === 0 && <p className="muted">Este treino ainda não tem exercícios.</p>}
      <div className="lista-escolha">
        {us.map((u, i) => {
          if (u.tipo === 'biset') {
            const [a, b] = u.itens
            const total = a.slots.length + b.slots.length, feitasPar = feitas(a) + feitas(b)
            const okPar = total > 0 && feitasPar >= total
            return (
              <button key={u.grupo} className="linha-ex linha-biset" onClick={() => setIdx(i)}>
                <span className={'num' + (okPar ? ' ok' : '')}>{okPar ? <Icone nome="check" tam={16} /> : i + 1}</span>
                <span className="grow">
                  <Etiqueta tipo="destaque">Bi-set</Etiqueta>
                  <strong className="bl">{nomeDe(a)} + {nomeDe(b)}</strong>
                  <span className="muted bl">Em sequência, sem descanso entre eles</span>
                </span>
                <span className="muted">{feitasPar}/{total}</span>
                <Icone nome="chevron" tam={16} />
              </button>
            )
          }
          const ex = u.itens[0]
          const ok = ex.slots.length > 0 && feitas(ex) >= ex.slots.length
          return (
            <button key={ex.id} className="linha-ex" onClick={() => setIdx(i)}>
              <span className={'num' + (ok ? ' ok' : '')}>{ok ? <Icone nome="check" tam={16} /> : i + 1}</span>
              <span className="grow">
                <strong>{ex.exercicios ? ex.exercicios.nome : ''}</strong>
                <span className="cat-dots">{ex.blocos.map((b, k) => <i key={k} className="cat-dot" style={{ '--cat': b.categorias_serie.cor }} />)}</span>
                <span className="muted bl">{resumo(ex.blocos)}</span>
              </span>
              <span className="muted">{feitas(ex)}/{ex.slots.length}</span>
              <Icone nome="chevron" tam={16} />
            </button>
          )
        })}
      </div>
      <button className="btn" style={{ width: '100%', marginTop: 16 }} onClick={async () => { await conferirPendentes(itens); setFim({ cansaco: 0, obs: '' }) }}>Finalizar treino</button>
      {barra}
    </main>
  )
}

// Lembrete discreto, no exercício, da Dica do Emerson do último treino. A carga prescrita continua a mesma:
// a aluna escolhe se experimenta um pouco mais e registra o que usar.
function DicaAnterior({ d }) {
  return (
    <p className="dica-anterior">
      <span className="da-tit"><Icone nome="grafico" tam={14} />{TITULO_DICA}</span>
      No último treino você fez {d.reps.join(' · ')} com {fmtCarga(d.carga)}, no limite de repetições em todas as séries. Se se sentir bem, pode experimentar um pequeno aumento de carga.
    </p>
  )
}
