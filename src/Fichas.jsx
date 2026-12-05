import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import Icone from './Icone'
import { mensagemErro } from './erros'
import Editor from './Editor'
import Menu from './Menu'
import Voltar from './Voltar'
import { CabecalhoPagina } from './Cabecalho'
import Etiqueta from './Etiqueta'
import { VALIDADE_PADRAO_SEMANAS, dataValidade, vencimentoDaFicha, diasParaVencer, fmtData } from './painelUtil'

// O banco ainda pode não ter a coluna validade_em (antes da migração): nesse caso a ficha é criada sem ela, como antes.
const faltaColuna = e => e && (e.code === '42703' || e.code === 'PGRST204' || /validade_em/i.test(e.message || ''))
const vencTxt = semanas => fmtData(new Date(dataValidade(semanas) + 'T00:00:00'))

export default function Fichas({ aluna, onVoltar, trilha, criarAoAbrir = false, onMudou }) {
  const [fichas, setFichas] = useState([])
  const [alunas, setAlunas] = useState([])
  const [editar, setEditar] = useState(null)
  const [novo, setNovo] = useState(criarAoAbrir ? { nome: '', objetivo: '', semanas: VALIDADE_PADRAO_SEMANAS } : null)
  const [dup, setDup] = useState(null)
  const [destino, setDestino] = useState(aluna.id)
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState('')
  const [renovar, setRenovar] = useState(null)   // { id, semanas }
  const [enviando, setEnviando] = useState(false)

  async function carregar() {
    const { data, error } = await supabase.from('fichas').select('*')
      .eq('aluna_id', aluna.id).order('criado_em', { ascending: false })
    if (error) setMsg(mensagemErro(error)); else setFichas(data)
  }
  useEffect(() => {
    carregar()
    supabase.from('profiles').select('id, nome').eq('papel', 'aluna').order('nome')
      .then(({ data }) => setAlunas(data || []))
  }, [])

  async function criar(e) {
    e.preventDefault()
    setEnviando(true)
    try { await criarFicha() } finally { setEnviando(false) }
  }
  async function criarFicha() {
    const base = { aluna_id: aluna.id, nome: novo.nome, objetivo: novo.objetivo || null, ativa: false }
    let r = await supabase.from('fichas').insert({ ...base, validade_em: dataValidade(novo.semanas) }).select().single()
    if (faltaColuna(r.error)) r = await supabase.from('fichas').insert(base).select().single()
    const { data, error } = r
    if (error) return setMsg(mensagemErro(error))
    await supabase.from('treinos').insert({ ficha_id: data.id, nome: 'Treino A', ordem: 0 })
    setNovo(null); setMsg(''); setEditar(data)
  }

  // Ficha principal ("ativa"): só uma por aluna. Se a escolhida era a alternativa, ela deixa de ser alternativa.
  async function ativar(f) {
    setOk('')
    const a = await supabase.from('fichas').update({ ativa: false }).eq('aluna_id', aluna.id).eq('ativa', true)
    if (a.error) return setMsg(mensagemErro(a.error))
    const b = await supabase.from('fichas').update({ ativa: true, opcional: false, arquivada_em: null }).eq('id', f.id)
    if (b.error) return setMsg(mensagemErro(b.error))
    setMsg(''); setOk(`${f.nome} é a ficha principal.`); carregar(); onMudou && onMudou()
  }

  // Ficha alternativa (treino opcional): no máximo uma por aluna; não mexe na principal.
  async function usarComoAlternativa(f) {
    setOk('')
    const atual = fichas.find(x => x.opcional && x.id !== f.id)
    if (atual) {
      const a = await supabase.from('fichas').update({ opcional: false }).eq('id', atual.id)
      if (a.error) return setMsg(mensagemErro(a.error))
    }
    const b = await supabase.from('fichas').update({ opcional: true, arquivada_em: null }).eq('id', f.id)
    if (b.error) return setMsg(mensagemErro(b.error))
    setMsg(''); setOk(`${f.nome} é o treino alternativo${atual ? ` (no lugar de ${atual.nome})` : ''}. A ficha principal não mudou.`); carregar(); onMudou && onMudou()
  }

  async function mudar(f, campos) {
    const { error } = await supabase.from('fichas').update(campos).eq('id', f.id)
    if (error) setMsg(mensagemErro(error)); else { setMsg(''); carregar(); onMudou && onMudou() }
  }

  async function salvarValidade(f) {
    const { error } = await supabase.from('fichas').update({ validade_em: dataValidade(renovar.semanas) }).eq('id', f.id)
    if (error) return setMsg(faltaColuna(error) ? 'A validade ainda não está disponível no banco. Rode a migração da validade antes.' : mensagemErro(error))
    setRenovar(null); setMsg(''); carregar()
  }

  async function duplicar(e) {
    e.preventDefault()
    setEnviando(true)
    try { await duplicarFicha() } finally { setEnviando(false) }
  }
  async function duplicarFicha() {
    const { data: novaId, error } = await supabase.rpc('duplicar_ficha', {
      p_ficha_id: dup.id, p_aluna_destino: destino, p_nome: dup.novoNome || null,
    })
    if (error) return setMsg(mensagemErro(error))
    // A função do banco devolve o id da cópia: gravamos nela a validade escolhida.
    if (novaId) {
      const v = await supabase.from('fichas').update({ validade_em: dataValidade(dup.semanas) }).eq('id', novaId)
      if (v.error && !faltaColuna(v.error)) return setMsg(mensagemErro(v.error))
    }
    const nomeDest = alunas.find(a => a.id === destino)?.nome
    setOk(destino === aluna.id ? 'Ficha duplicada (inativa).' : `Ficha copiada para ${nomeDest} (inativa).`)
    setDup(null); setMsg(''); carregar()
  }

  // Trilha: Alunas › Ana Souza › Treinos (› nome da ficha, dentro do editor)
  const fecharTudo = () => { setEditar(null); setNovo(null); setDup(null); setMsg(''); carregar() }
  const base = trilha ? [...trilha, { rotulo: aluna.nome }] : null
  const trilhaTreinos = base && [...base, { rotulo: 'Treinos', onClick: fecharTudo }]

  if (editar) return <Editor ficha={editar} aluna={aluna} trilha={trilhaTreinos && [...trilhaTreinos, { rotulo: editar.nome }]} onVoltar={() => { setEditar(null); carregar() }} />

  if (novo) return (
    <>
    {trilhaTreinos ? <CabecalhoPagina trilha={[...trilhaTreinos, { rotulo: 'Nova ficha' }]} titulo={`Nova ficha de ${aluna.nome}`} /> : <h3>Nova ficha de {aluna.nome}</h3>}
    <form onSubmit={criar} className="card form-estreito">
      <label className="campo-rotulo">Nome da ficha
        <input placeholder="Por exemplo, Hipertrofia, ciclo 1" value={novo.nome} onChange={e => setNovo({ ...novo, nome: e.target.value })} required />
      </label>
      <label className="campo-rotulo">Objetivo (opcional)
        <input value={novo.objetivo} onChange={e => setNovo({ ...novo, objetivo: e.target.value })} />
      </label>
      <label className="campo-rotulo">Validade da ficha (semanas)
        <input type="number" min="1" max="104" inputMode="numeric" value={novo.semanas} onChange={e => setNovo({ ...novo, semanas: e.target.value })} required />
      </label>
      <div className="muted">Vence em {vencTxt(novo.semanas)}.</div>
      {msg && <p className="erro">{msg}</p>}
      <div className="row">
        <button className="btn" disabled={enviando} aria-busy={enviando}>{enviando ? 'Criando…' : 'Criar e montar treinos'}</button>
        <button type="button" className="btn sec" onClick={() => setNovo(null)}>Cancelar</button>
      </div>
    </form>
    </>
  )

  if (dup) return (
    <>
    {trilhaTreinos ? <CabecalhoPagina trilha={[...trilhaTreinos, { rotulo: 'Duplicar' }]} titulo={`Duplicar ${dup.nome}`} /> : <h3>Duplicar "{dup.nome}"</h3>}
    <form onSubmit={duplicar} className="card form-estreito">
      <label className="campo-rotulo">Copiar para
        <select value={destino} onChange={e => setDestino(e.target.value)}>
          {alunas.map(a => <option key={a.id} value={a.id}>{a.id === aluna.id ? `${a.nome} (mesma aluna)` : a.nome}</option>)}
        </select>
      </label>
      <label className="campo-rotulo">Nome da cópia (opcional)
        <input value={dup.novoNome || ''} onChange={e => setDup({ ...dup, novoNome: e.target.value })} />
      </label>
      <label className="campo-rotulo">Validade da cópia (semanas)
        <input type="number" min="1" max="104" inputMode="numeric" value={dup.semanas} onChange={e => setDup({ ...dup, semanas: e.target.value })} required />
      </label>
      <div className="muted">Vence em {vencTxt(dup.semanas)}.</div>
      {msg && <p className="erro">{msg}</p>}
      <div className="row">
        <button className="btn" disabled={enviando} aria-busy={enviando}>{enviando ? 'Duplicando…' : 'Duplicar'}</button>
        <button type="button" className="btn sec" onClick={() => setDup(null)}>Cancelar</button>
      </div>
    </form>
    </>
  )

  return (
    <>
      {(() => {
        const nova = <button className="btn sm" onClick={() => setNovo({ nome: '', objetivo: '', semanas: VALIDADE_PADRAO_SEMANAS })}><Icone nome="mais" tam={18} />Nova ficha</button>
        return base
          ? <CabecalhoPagina trilha={[...base, { rotulo: 'Treinos' }]} titulo={`Treinos de ${aluna.nome}`} subtitulo="Uma ficha principal (a rotina) e, se quiser, um treino alternativo para viagens, férias ou semanas fora da rotina." acoes={nova} />
          : <><Voltar onClick={onVoltar} rotulo="Alunas" /><div className="topo"><h3 style={{ margin: 0 }}>Fichas de {aluna.nome}</h3>{nova}</div></>
      })()}
      {msg && <p className="erro">{msg}</p>}
      {ok && <p className="ok">{ok}</p>}
      {fichas.length === 0 && (
        <div className="vazio-acao"><p className="muted">Nenhuma ficha ainda.</p>
          <button className="btn sm" onClick={() => setNovo({ nome: '', objetivo: '', semanas: VALIDADE_PADRAO_SEMANAS })}><Icone nome="mais" tam={18} />Criar a primeira ficha</button></div>
      )}
      {fichas.map(f => (
        <div key={f.id} className={'card' + (f.arquivada_em ? ' off' : '')}>
          <div className="topo">
            <strong>{f.nome}</strong>
            {f.ativa && <Etiqueta tipo="sucesso">Principal</Etiqueta>}
            {f.opcional && <Etiqueta tipo="neutra">Treino alternativo</Etiqueta>}
            {f.arquivada_em && <Etiqueta>Arquivada</Etiqueta>}
          </div>
          {f.objetivo && <div className="muted">{f.objetivo}</div>}
          {!f.arquivada_em && (() => {
            const v = vencimentoDaFicha(f), r = diasParaVencer(f)
            return <div className="muted">Validade: {v ? `${r < 0 ? 'venceu' : 'vence'} em ${fmtData(v)}` : 'não definida'}</div>
          })()}
          {renovar?.id === f.id && (
            <div className="row wrap">
              <input type="number" min="1" max="104" inputMode="numeric" style={{ width: 90, margin: 0 }} value={renovar.semanas} onChange={e => setRenovar({ ...renovar, semanas: e.target.value })} aria-label="Semanas de validade" />
              <span className="muted">semanas a partir de hoje, até {vencTxt(renovar.semanas)}</span>
              <button className="btn sm" onClick={() => salvarValidade(f)}>Salvar</button>
              <button className="btn sec sm" onClick={() => setRenovar(null)}>Cancelar</button>
            </div>
          )}
          <div className="acoes-cartao">
            <button className="btn sm" onClick={() => setEditar(f)}>Abrir treinos</button>
            {!f.ativa && !f.arquivada_em && <button className="btn sec sm" onClick={() => ativar(f)}>Ativar como principal</button>}
            {f.arquivada_em && <button className="btn sec sm" onClick={() => mudar(f, { arquivada_em: null })}>Restaurar</button>}
            {!f.arquivada_em && <button className="btn fantasma sm" onClick={() => setRenovar({ id: f.id, semanas: VALIDADE_PADRAO_SEMANAS })}>Alterar validade</button>}
            <Menu rotulo={`Mais ações para ${f.nome}`} itens={[
              { rotulo: 'Duplicar ou copiar para outra aluna', onClick: () => { setDup({ ...f, novoNome: '', semanas: VALIDADE_PADRAO_SEMANAS }); setDestino(aluna.id); setOk('') } },
              { rotulo: 'Usar como treino alternativo', onClick: () => usarComoAlternativa(f), oculto: f.ativa || f.opcional || !!f.arquivada_em },
              { rotulo: 'Desativar treino alternativo', onClick: () => { setOk(''); mudar(f, { opcional: false }) }, oculto: !f.opcional },
              { rotulo: 'Desativar ficha', onClick: () => mudar(f, { ativa: false }), oculto: !f.ativa },
              { rotulo: 'Arquivar ficha', onClick: () => mudar(f, { arquivada_em: new Date().toISOString(), ativa: false, opcional: false }), oculto: !!f.arquivada_em },
            ]} />
          </div>
        </div>
      ))}
    </>
  )
}
