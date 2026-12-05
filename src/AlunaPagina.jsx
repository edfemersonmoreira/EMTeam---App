import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Icone from './Icone'
import Etiqueta from './Etiqueta'
import { Trilha, PaginaAlunaCtx } from './Cabecalho'
import Editor from './Editor'
import Fichas from './Fichas'
import Historico from './Historico'
import AerobicoAdmin from './AerobicoAdmin'
import FeedbacksAdmin from './FeedbacksAdmin'
import PreviaAluna from './PreviaAluna'
import EnviarAcesso from './EnviarAcesso'
import PlanosAluna from './PlanosAluna'
import { planoVigente, etiquetaPlano } from './planoUtil'
import { vencimentoDaFicha, diasParaVencer, fmtData } from './painelUtil'
import './alunaPagina.css'

// Página única da aluna (admin): cabeçalho com a situação dela e as ações mais usadas, e abas com
// tudo o que antes ficava em telas separadas. As telas de sempre (editor, fichas, cargas, aeróbico,
// questionários) entram como abas, sem cópias: o cabeçalho delas fica compacto aqui dentro (Cabecalho.jsx).
export const ABAS_ALUNA = [
  ['treino', 'Treino atual'],
  ['fichas', 'Fichas'],
  ['cargas', 'Cargas e treinos'],
  ['aerobico', 'Aeróbico'],
  ['questionarios', 'Questionários'],
  ['plano', 'Plano'],
  ['dados', 'Dados e acesso'],
]
const iniciais = n => (n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase()
const soDigitos = t => String(t || '').replace(/\D/g, '')
const linkZap = tel => { const d = soDigitos(tel); return d ? `https://wa.me/${d.length <= 11 ? '55' + d : d}` : null }
const quando = iso => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

export default function AlunaPagina({ aluna: inicial, abaInicial = 'treino', trilhaBase, onAlterada }) {
  const [aluna, setAluna] = useState(inicial)
  // "visualizar" e "acesso" (vindos do menu da lista) abrem direto essas telas, sobre a aba Treino atual
  const especial = { visualizar: 'previa', acesso: 'acesso' }[abaInicial] || null
  const [aba, setAba] = useState(especial ? 'treino' : abaInicial)
  const [ficha, setFicha] = useState(undefined)     // ficha ativa (null = nenhuma)
  const [ultimo, setUltimo] = useState(null)        // último treino concluído (com cansaço e observação)
  const [plano, setPlano] = useState(null)          // plano vigente (controle de vencimento; só o admin lê)
  const [planoN, setPlanoN] = useState(0)
  const [alternativa, setAlternativa] = useState(null)   // ficha alternativa (treino opcional), se houver
  const [recarga, setRecarga] = useState(0)
  const [sobre, setSobre] = useState(especial)      // 'previa' | 'acesso': telas que cobrem a página
  const [criarFicha, setCriarFicha] = useState(false)

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const [f, s, pl, alt] = await Promise.all([
        supabase.from('fichas').select('*').eq('aluna_id', aluna.id).eq('ativa', true).maybeSingle(),
        supabase.from('sessoes').select('id, treino_nome, finalizada_em, cansaco, observacao')
          .eq('aluna_id', aluna.id).not('finalizada_em', 'is', null).order('finalizada_em', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('planos_alunas').select('id, inicio, fim, cancelado').eq('aluna_id', aluna.id),
        supabase.from('fichas').select('id, nome').eq('aluna_id', aluna.id).eq('opcional', true).maybeSingle(),
      ])
      if (!vivo) return
      setFicha(f.error ? null : f.data)
      setUltimo(s.error ? null : s.data)
      setPlano(pl.error ? null : planoVigente(pl.data))
      setAlternativa(alt.error ? null : alt.data)
    })()
    return () => { vivo = false }
  }, [aluna.id, recarga, planoN])

  // No celular a barra de abas rola na horizontal: mantém a aba atual à vista (ex.: aberta direto em "Plano")
  useEffect(() => {
    const el = document.querySelector('.pa-abas [aria-selected="true"]')
    const barra = el && el.parentElement
    if (barra && barra.scrollWidth > barra.clientWidth) barra.scrollLeft = el.offsetLeft - (barra.clientWidth - el.offsetWidth) / 2
  }, [aba, sobre])

  const trilha = [...trilhaBase, { rotulo: aluna.nome }]
  const irPara = a => { setAba(a); setCriarFicha(false); setRecarga(r => r + 1) }

  if (sobre === 'previa') return <PreviaAluna aluna={aluna} trilha={trilha} onFechar={() => setSobre(null)} />
  if (sobre === 'acesso') return <EnviarAcesso aluna={aluna} trilha={trilha} onVoltar={() => setSobre(null)} />

  const venc = ficha ? vencimentoDaFicha(ficha) : null
  const dias = ficha ? diasParaVencer(ficha) : null
  const zap = linkZap(aluna.telefone)
  let situacao = null
  if (ficha === null) situacao = <Etiqueta tipo="destaque">Sem ficha ativa</Etiqueta>
  else if (ficha && venc) situacao = <Etiqueta tipo={dias < 0 ? 'neutra' : dias <= 7 ? 'destaque' : 'sucesso'}>{dias < 0 ? `Ficha venceu em ${fmtData(venc)}` : `Ficha vence em ${fmtData(venc)}`}</Etiqueta>

  return (
    <div className="pag-aluna">
      <Trilha itens={trilha} />
      <header className="pa-cab">
        {aluna.avatar_url ? <img className="pa-foto" src={aluna.avatar_url} alt="" /> : <span className="pa-foto">{iniciais(aluna.nome)}</span>}
        <div className="pa-id">
          <h2>{aluna.nome}{!aluna.ativa && <Etiqueta>Inativa</Etiqueta>}</h2>
          <div className="pa-meta">
            {ficha && <span>{ficha.nome}</span>}
            {alternativa && <button type="button" className="pa-alt" onClick={() => irPara('fichas')} title="Ficha alternativa (treino opcional)"><Etiqueta tipo="neutra">Alternativo: {alternativa.nome}</Etiqueta></button>}
            {situacao}
            {(() => { const e = etiquetaPlano(plano); return e && <button type="button" className="pa-etq-plano" onClick={() => irPara('plano')}><Etiqueta tipo={e.tipo}>{e.texto}</Etiqueta></button> })()}
            {ultimo && <span className="muted">Último treino {quando(ultimo.finalizada_em)}</span>}
            {aluna.telefone && <span className="muted">{aluna.telefone}</span>}
          </div>
        </div>
        <div className="pa-acoes">
          {zap && <a className="btn sec sm" href={zap} target="_blank" rel="noreferrer"><Icone nome="conversa" tam={16} />WhatsApp</a>}
          <button className="btn sec sm" aria-label="Visualizar como aluna" onClick={() => setSobre('previa')}><Icone nome="olho" tam={16} /><span className="pa-longo">Visualizar como aluna</span><span className="pa-curto">Visualizar</span></button>
          <button className="btn sec sm" onClick={() => setSobre('acesso')}><Icone nome="usuario" tam={16} />Enviar acesso</button>
        </div>
      </header>

      {ultimo && (ultimo.observacao || ultimo.cansaco) && (
        <button type="button" className="pa-retorno" onClick={() => irPara('cargas')}>
          <Icone nome="conversa" tam={18} />
          <span className="grow">
            <strong>Retorno do último treino</strong> <span className="muted">· {ultimo.treino_nome || 'Treino'}, {quando(ultimo.finalizada_em)}{ultimo.cansaco ? ` · cansaço ${ultimo.cansaco}/5` : ''}</span>
            {ultimo.observacao && <span className="pa-obs">"{ultimo.observacao}"</span>}
          </span>
        </button>
      )}

      <nav className="pa-abas" role="tablist" aria-label={`Áreas de ${aluna.nome}`}>
        {ABAS_ALUNA.map(([id, rot]) => (
          <button key={id} role="tab" aria-selected={aba === id} className={aba === id ? 'on' : ''} onClick={() => irPara(id)}>{rot}</button>
        ))}
      </nav>

      <PaginaAlunaCtx.Provider value={{ nome: aluna.nome }}>
        <div className="pa-conteudo" key={aba + ':' + recarga}>
          {aba === 'treino' && (
            ficha === undefined ? <p className="muted">Carregando…</p>
              : ficha ? <Editor ficha={ficha} trilha={[...trilha, { rotulo: 'Treino atual' }]} onVoltar={() => irPara('fichas')}
                  topo={<button type="button" className="link-texto" onClick={() => irPara('fichas')}>Validade, nova ficha e fichas anteriores</button>} />
              : (
                <div className="vazio-acao">
                  <h3>{aluna.nome.split(' ')[0]} não tem uma ficha ativa</h3>
                  <p className="muted">Crie uma ficha nova ou ative uma das anteriores na aba Fichas.</p>
                  <div className="row">
                    <button className="btn" onClick={() => { setAba('fichas'); setCriarFicha(true) }}><Icone nome="mais" tam={18} />Criar ficha</button>
                    <button className="btn sec" onClick={() => irPara('fichas')}>Ver fichas anteriores</button>
                  </div>
                </div>
              )
          )}
          {aba === 'fichas' && <Fichas aluna={aluna} trilha={trilhaBase} criarAoAbrir={criarFicha} onVoltar={() => irPara('treino')} onMudou={() => setPlanoN(n => n + 1)} />}
          {aba === 'cargas' && <Historico alunaId={aluna.id} titulo={`Cargas de ${aluna.nome}`} trilha={trilha} onVoltar={() => irPara('treino')} />}
          {aba === 'aerobico' && <AerobicoAdmin aluna={aluna} trilha={trilhaBase} onVoltar={() => irPara('treino')} />}
          {aba === 'questionarios' && <FeedbacksAdmin alunaFixa={aluna} />}
          {aba === 'plano' && <PlanosAluna aluna={aluna} onAlterado={() => { setPlanoN(n => n + 1); onAlterada && onAlterada() }} />}
          {aba === 'dados' && <DadosAluna aluna={aluna} onSalva={a => { setAluna(a); onAlterada && onAlterada() }} onAcesso={() => setSobre('acesso')} />}
        </div>
      </PaginaAlunaCtx.Provider>
    </div>
  )
}

// Aba "Dados e acesso": nome, telefone, e-mail de login, envio do acesso e ativar/desativar.
function DadosAluna({ aluna, onSalva, onAcesso }) {
  const [form, setForm] = useState({ nome: aluna.nome, telefone: aluna.telefone || '' })
  const [email, setEmail] = useState(null)
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [confirmar, setConfirmar] = useState(false)

  useEffect(() => {
    supabase.rpc('emails_das_alunas').then(({ data, error }) => {
      if (!error) { const e = (data || []).find(x => x.id === aluna.id); setEmail(e ? e.email : '') } else setEmail('')
    })
  }, [aluna.id])

  async function salvar(e) {
    e.preventDefault()
    setSalvando(true); setMsg(''); setOk('')
    const campos = { nome: form.nome.trim(), telefone: form.telefone.trim() || null }
    const { error } = await supabase.from('profiles').update(campos).eq('id', aluna.id)
    setSalvando(false)
    if (error) return setMsg(mensagemErro(error))
    setOk('Dados salvos.'); onSalva({ ...aluna, ...campos })
  }
  async function alternar() {
    const { error } = await supabase.from('profiles').update({ ativa: !aluna.ativa }).eq('id', aluna.id)
    setConfirmar(false)
    if (error) return setMsg(mensagemErro(error))
    onSalva({ ...aluna, ativa: !aluna.ativa })
  }

  return (
    <div className="pa-dados">
      <form onSubmit={salvar} className="card form-estreito">
        <label className="campo-rotulo">Nome
          <input value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} required />
        </label>
        <div className="campo-rotulo">E-mail (login no app)
          <div className="campo-ler" aria-label={`E-mail de ${aluna.nome}`}>{email === null ? 'Carregando…' : email || <span className="muted">Não foi possível carregar o e-mail.</span>}</div>
        </div>
        <label className="campo-rotulo">Telefone
          <input value={form.telefone} onChange={e => setForm({ ...form, telefone: e.target.value })} />
        </label>
        {msg && <p className="erro">{msg}</p>}
        {ok && <p className="ok">{ok}</p>}
        <div className="row wrap">
          <button className="btn" disabled={salvando} aria-busy={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
          <button type="button" className="btn sec" onClick={onAcesso}>Enviar acesso</button>
        </div>
      </form>
      <section className="card form-estreito">
        <h3>{aluna.ativa ? 'Acesso ativo' : 'Acesso desativado'}</h3>
        <p className="muted">{aluna.ativa ? 'Desativar tira o acesso ao app. O cadastro, as fichas e o histórico continuam guardados.' : 'Reativar devolve o acesso ao app com os mesmos dados.'}</p>
        {!confirmar
          ? <button className={'btn sm ' + (aluna.ativa ? 'sec' : '')} onClick={() => (aluna.ativa ? setConfirmar(true) : alternar())}>{aluna.ativa ? 'Desativar aluna' : 'Reativar aluna'}</button>
          : (
            <div className="row wrap">
              <button className="btn perigo sm" onClick={alternar}>Sim, desativar</button>
              <button className="btn sec sm" onClick={() => setConfirmar(false)}>Cancelar</button>
            </div>
          )}
      </section>
    </div>
  )
}
