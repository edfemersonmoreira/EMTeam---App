import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Icone from './Icone'
import Etiqueta from './Etiqueta'
import { PaginaAlunaCtx } from './Cabecalho'
import Categorias from './Categorias'
import { GRUPOS } from './grupos'
import { WHATSAPP, APP_URL } from './config'
import './alunaPagina.css'

// Configurações do treinador num só lugar: tipos de série, tipos de treino, grupamentos e contato.
export const ABAS_CONFIG = [['series', 'Tipos de série'], ['treinos', 'Tipos de treino'], ['grupos', 'Grupamentos'], ['contato', 'Contato e app']]

export default function Configuracoes() {
  const [aba, setAba] = useState('series')
  return (
    <div className="pag-aluna">
      <div>
        <h2 className="pag-titulo">Configurações</h2>
        <p className="muted pag-sub">Ajustes usados na montagem dos treinos e no app das alunas.</p>
      </div>
      <nav className="pa-abas" role="tablist" aria-label="Configurações">
        {ABAS_CONFIG.map(([id, rot]) => (
          <button key={id} role="tab" aria-selected={aba === id} className={aba === id ? 'on' : ''} onClick={() => setAba(id)}>{rot}</button>
        ))}
      </nav>
      <PaginaAlunaCtx.Provider value={{ nome: '' }}>
        <div className="pa-conteudo" key={aba}>
          {aba === 'series' && <Categorias trilha={[{ rotulo: 'Tipos de série' }]} />}
          {aba === 'treinos' && <TiposTreino />}
          {aba === 'grupos' && <Grupamentos />}
          {aba === 'contato' && <Contato />}
        </div>
      </PaginaAlunaCtx.Provider>
    </div>
  )
}

// Tipos de treino (Superiores, Inferiores...): aparecem no editor (tipo do dia) e no app da aluna, com o ícone.
const ICONES = [['superior', 'Braço'], ['inferior', 'Perna'], ['dumbbell', 'Halter'], ['coracao', 'Coração'], ['alongar', 'Alongamento'], ['grafico', 'Gráfico']]
const codigoDe = nome => nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tipo'

function TiposTreino() {
  const [lista, setLista] = useState(null)
  const [msg, setMsg] = useState('')
  const [novo, setNovo] = useState({ nome: '', icone: 'dumbbell' })
  async function carregar() {
    const { data, error } = await supabase.from('categorias_treino').select('*').order('ordem')
    if (error) return setMsg(mensagemErro(error))
    setLista(data || [])
  }
  useEffect(() => { carregar() }, [])
  async function atualizar(c, campos) {
    const { error } = await supabase.from('categorias_treino').update(campos).eq('id', c.id)
    if (error) setMsg(mensagemErro(error)); else { setMsg(''); carregar() }
  }
  async function mover(i, d) {
    const j = i + d
    if (j < 0 || j >= lista.length) return
    const arr = [...lista]; [arr[i], arr[j]] = [arr[j], arr[i]]
    await Promise.all(arr.map((c, k) => (c.ordem !== k + 1 ? supabase.from('categorias_treino').update({ ordem: k + 1 }).eq('id', c.id) : null)))
    carregar()
  }
  async function adicionar(e) {
    e.preventDefault()
    const nome = novo.nome.trim()
    if (!nome) return
    const usados = new Set(lista.map(c => c.codigo))
    let codigo = codigoDe(nome), n = 2
    while (usados.has(codigo)) codigo = `${codigoDe(nome)}-${n++}`
    const ordem = lista.reduce((m, c) => Math.max(m, c.ordem || 0), 0) + 1
    const { error } = await supabase.from('categorias_treino').insert({ nome, codigo, icone: novo.icone, ordem, ativa: true })
    if (error) return setMsg(mensagemErro(error))
    setNovo({ nome: '', icone: 'dumbbell' }); setMsg(''); carregar()
  }
  if (!lista) return <p className="muted">{msg || 'Carregando…'}</p>
  return (
    <>
      <p className="muted">O tipo aparece no editor (tipo de cada dia) e no app da aluna, com o ícone, no calendário e no treino do dia.</p>
      {msg && <p className="erro">{msg}</p>}
      {lista.map((c, i) => (
        <div key={c.id} className={'card cfg-linha' + (c.ativa ? '' : ' off')}>
          <span className="cfg-ico"><Icone nome={c.icone} tam={22} /></span>
          <input key={c.id + c.nome} defaultValue={c.nome} aria-label={`Nome do tipo ${c.nome}`} style={{ margin: 0, flex: 1, minWidth: 140 }}
            onBlur={e => { const v = e.target.value.trim(); if (v && v !== c.nome) atualizar(c, { nome: v }) }} />
          <select value={c.icone} onChange={e => atualizar(c, { icone: e.target.value })} aria-label={`Ícone de ${c.nome}`} style={{ margin: 0, width: 150 }}>
            {ICONES.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select>
          {!c.ativa && <Etiqueta>Desativado</Etiqueta>}
          <button className="mini icone" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={`Subir ${c.nome}`} title="Subir"><Icone nome="cima" tam={16} /></button>
          <button className="mini icone" disabled={i === lista.length - 1} onClick={() => mover(i, 1)} aria-label={`Descer ${c.nome}`} title="Descer"><Icone nome="baixo" tam={16} /></button>
          <button className="mini" onClick={() => atualizar(c, { ativa: !c.ativa })}>{c.ativa ? 'Desativar' : 'Reativar'}</button>
        </div>
      ))}
      <form onSubmit={adicionar} className="card cfg-novo">
        <strong>Novo tipo de treino</strong>
        <div className="row wrap">
          <input placeholder="Nome (por exemplo, Corpo inteiro)" value={novo.nome} onChange={e => setNovo({ ...novo, nome: e.target.value })} aria-label="Nome do novo tipo" style={{ flex: 1, minWidth: 180, margin: 0 }} />
          <select value={novo.icone} onChange={e => setNovo({ ...novo, icone: e.target.value })} aria-label="Ícone do novo tipo" style={{ width: 150, margin: 0 }}>
            {ICONES.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select>
          <button className="btn"><Icone nome="mais" tam={18} />Adicionar</button>
        </div>
      </form>
      <p className="muted pequeno">Tipos já usados em treinos não são excluídos: desative para deixar de oferecê-los no editor.</p>
    </>
  )
}

function Grupamentos() {
  return (
    <section className="card">
      <p className="muted" style={{ marginTop: 0 }}>Lista de grupamentos usada no cadastro dos exercícios e na contagem do volume. Cada exercício pode ter vários; o principal e os secundários são definidos em cada treino.</p>
      <div className="cfg-grupos">{GRUPOS.map(g => <span key={g} className="chip">{g}</span>)}</div>
      <p className="muted pequeno" style={{ marginBottom: 0 }}>Para incluir ou renomear um grupamento, peça uma atualização do app: ele é usado nos cálculos de volume.</p>
    </section>
  )
}

function Contato() {
  const fone = WHATSAPP ? `+${WHATSAPP.slice(0, 2)} (${WHATSAPP.slice(2, 4)}) ${WHATSAPP.slice(4, -4)}-${WHATSAPP.slice(-4)}` : 'não definido'
  return (
    <div className="pa-dados">
      <section className="card"><h3>WhatsApp do treinador</h3><p className="cfg-valor">{fone}</p>
        <p className="muted pequeno" style={{ margin: 0 }}>Usado no botão "Falar com o treinador" e no envio do questionário. Para trocar o número, peça uma atualização do app.</p></section>
      <section className="card"><h3>Endereço do app</h3><p className="cfg-valor">{APP_URL}</p>
        <p className="muted pequeno" style={{ margin: 0 }}>Vai na mensagem de acesso enviada às alunas.</p></section>
    </div>
  )
}
