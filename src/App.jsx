import { useEffect, useState } from 'react'
import { supabase, idVisualizacao, ativarVisualizacao } from './supabase'
import AlunaPagina from './AlunaPagina'
import Biblioteca from './Biblioteca'
import Configuracoes from './Configuracoes'
import { situacao as situacaoQuestionario } from './feedbackUtil'
import { avisosPlanos } from './planoUtil'
import Planos from './Planos'
import Alunas from './Alunas'
import FeedbacksAdmin from './FeedbacksAdmin'
import Inicio from './Inicio'
import Aluna from './Aluna'
import Senha from './Senha'
import Logo from './Logo'
import TemaBotao from './TemaBotao'
import NavAdmin from './NavAdmin'
import Menu from './Menu'
import { estaOffline, definirCopiaOffline } from './offline'
import { pendentes as filaPendentes, falhas as filaFalhas, descartarFila, esvaziar } from './filaOffline'
import { useDialogo } from './Dialogo'

function Login({ aviso }) {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [entrando, setEntrando] = useState(false)
  async function entrar(e) {
    e.preventDefault()
    setErro(''); setEntrando(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
    setEntrando(false)
    if (error) setErro('E-mail ou senha incorretos.')
  }
  return (
    <div className="login">
      <Logo grande />
      <form onSubmit={entrar}>
        <input type="email" placeholder="E-mail" aria-label="E-mail" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required />
        <input type="password" placeholder="Senha" aria-label="Senha" autoComplete="current-password" value={senha} onChange={e => setSenha(e.target.value)} required />
        {erro && <p className="erro">{erro}</p>}
        {aviso && !erro && <p className="muted">{aviso}</p>}
        <button className="btn" disabled={entrando} aria-busy={entrando}>{entrando ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  )
}

// Cabeçalho do app (logo, tema e menu da conta). O mesmo para admin, aluna e visualização como aluna.
function CabecalhoApp({ itensConta }) {
  return (
    <header>
      <Logo />
      <span className="cab-acoes">
        <TemaBotao />
        {/* Conta: trocar senha e sair ficam juntos num menu, longe de toques acidentais */}
        <Menu rotulo="Conta" icone="usuario" classe="cab-btn" itens={itensConta} />
      </span>
    </header>
  )
}

// "Visualizar como aluna": roda dentro da moldura aberta pelo admin (?visualizar=<id>). É o mesmo componente
// da aluna (Aluna), com os dados dela; a trava de gravação é ligada antes de qualquer tela da aluna aparecer.
function VisualizacaoAluna({ alunaId }) {
  useState(() => { ativarVisualizacao(); return true })
  const [aluna, setAluna] = useState(undefined)
  useEffect(() => {
    supabase.from('profiles').select('*').eq('id', alunaId).maybeSingle().then(({ data }) => setAluna(data && data.papel === 'aluna' ? data : null))
  }, [alunaId])
  const sair = () => {
    if (window.parent !== window) window.parent.postMessage({ tipo: 'emteam-sair-visualizacao' }, window.location.origin)
    else window.location.href = window.location.pathname
  }
  return (
    <div className="app">
      <div className="faixa-visualizacao" role="status">
        <span><strong>Visualizando como {aluna ? aluna.nome.split(' ')[0] : 'aluna'}</strong> · nada do que você tocar é salvo</span>
        <button type="button" onClick={sair}>Sair</button>
      </div>
      <CabecalhoApp itensConta={[{ rotulo: 'Sair da visualização', onClick: sair }]} />
      {aluna === undefined ? <p className="center">Carregando…</p>
        : aluna === null ? <main><p className="muted">Aluna não encontrada.</p></main>
        : <Aluna perfil={aluna} visualizacao />}
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined)
  const [perfil, setPerfil] = useState(null)
  const [aba, setAba] = useState('inicio')
  const [alunaPag, setAlunaPag] = useState(null)   // { aluna, aba }: página da aluna aberta
  const [bibAba, setBibAba] = useState('exercicios')
  const [pendQuest, setPendQuest] = useState(0)    // questionários abertos sem resposta (número no menu)
  const [avisoPlanos, setAvisoPlanos] = useState(0) // planos vencendo em até 7 dias ou vencidos (número em Planos)
  const [recargaMenu, setRecargaMenu] = useState(0)
  const [senhaAberta, setSenhaAberta] = useState(false)
  const [deInicio, setDeInicio] = useState(false)   // aluna/ficha aberta a partir de uma notificação: "Voltar" retorna ao Início
  const [aviso, setAviso] = useState('')
  const [erroPerfil, setErroPerfil] = useState('')
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      // Sem internet, o login vencido não consegue ser renovado e a biblioteca devolve "sem sessão". Nesse caso
      // (só por falta de conexão) o app segue com a sessão guardada no aparelho e mostra os dados salvos; quando
      // a conexão volta, o login é renovado sozinho.
      if (!data.session && (error || estaOffline() || navigator.onLine === false)) {
        const guardada = sessaoGuardada()
        if (guardada && (navigator.onLine === false || /fetch|network|rede|Failed|Load failed/i.test(String(error?.message || error?.name || '')))) return setSession(guardada)
      }
      setSession(data.session)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      if (evento === 'INITIAL_SESSION' && !s) return   // tratado acima (sessão guardada sem internet)
      if (evento === 'TOKEN_REFRESHED' || evento === 'SIGNED_IN') esvaziar()   // login renovado: envia o que estava esperando
      if (evento === 'SIGNED_OUT') { definirCopiaOffline(false); try { localStorage.removeItem('emteam-usuario') } catch { /* nada */ } }
      setSession(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])
  useEffect(() => { if (session?.user?.id) try { localStorage.setItem('emteam-usuario', session.user.id) } catch { /* sem armazenamento */ } }, [session])
  // Faixa "sem internet" / registros aguardando envio (modo offline)
  const [semRede, setSemRede] = useState(false)
  const [fila, setFila] = useState(() => ({ pendentes: filaPendentes().length, falhas: filaFalhas().length }))
  const [tudoSalvo, setTudoSalvo] = useState(false)
  useEffect(() => {
    const f = e => setFila(antes => {
      const agora = e.detail
      if (antes.pendentes > 0 && agora.pendentes === 0) { setTudoSalvo(true); setTimeout(() => setTudoSalvo(false), 3500) }
      return agora
    })
    window.addEventListener('emteam-fila', f)
    return () => window.removeEventListener('emteam-fila', f)
  }, [])
  const { confirmar } = useDialogo()
  // Sair da conta com registros ainda no aparelho: avisa antes (eles se perderiam)
  async function sair() {
    const n = filaPendentes().length
    if (n) {
      if (navigator.onLine !== false) await esvaziar()   // com internet, tenta enviar antes
      const resta = filaPendentes().length
      if (resta && !(await confirmar({ titulo: 'Registros ainda não enviados', texto: `Há ${resta} ${resta === 1 ? 'registro' : 'registros'} do seu treino guardados só neste celular. Se sair agora, eles serão perdidos. Conecte-se à internet e aguarde o envio antes de sair.`, acao: 'Sair mesmo assim', perigo: true }))) return
      descartarFila()
    }
    supabase.auth.signOut()
  }
  useEffect(() => {
    const on = () => setSemRede(false), off = () => setSemRede(true)
    window.addEventListener('emteam-online', on); window.addEventListener('emteam-offline', off)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    if (navigator.onLine === false) setSemRede(true)
    return () => { window.removeEventListener('emteam-online', on); window.removeEventListener('emteam-offline', off); window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  // A sessão do Supabase Auth já fica guardada no aparelho e é renovada sozinha. Aqui só tratamos o caso
  // de a conta não existir mais ou a sessão ser inválida (volta para o login) e o de falha de conexão
  // (mantém a sessão e oferece tentar de novo, sem desconectar a aluna).
  useEffect(() => {
    if (!session) { setPerfil(null); setErroPerfil(''); return }
    let vivo = true
    supabase.from('profiles').select('*').eq('id', session.user.id).single().then(({ data, error }) => {
      if (!vivo) return
      if (error || !data) {
        const invalida = error && (error.code === 'PGRST116' || /jwt|token/i.test(error.message || ''))
        if (invalida) { supabase.auth.signOut(); setAviso('Sua sessão não é mais válida. Entre novamente.') }
        else setErroPerfil('Não foi possível carregar seus dados. Verifique a conexão.')
        return
      }
      setErroPerfil(''); setAviso(''); setPerfil(data)
      // Cópia para usar sem internet: só no app da aluna. Ao ligar, lê o perfil de novo para ele também ficar guardado.
      const copia = data.papel === 'aluna' && !idVisualizacao
      const jaLigada = (() => { try { return localStorage.getItem('emteam-copia-offline') === '1' } catch { return true } })()
      definirCopiaOffline(copia)
      if (copia && !jaLigada) supabase.from('profiles').select('*').eq('id', session.user.id).single().then(() => {})
    })
    return () => { vivo = false }
  }, [session, tentativa])

  // Número de questionários pendentes no menu do admin (abertos ou com correção liberada). Atualiza ao trocar de área.
  useEffect(() => {
    if (!perfil || perfil.papel !== 'admin' || idVisualizacao) return
    let vivo = true
    ;(async () => {
      const [f, fb, p, pl] = await Promise.all([
        supabase.from('fichas').select('id, aluna_id, criado_em, validade_em').eq('ativa', true),
        supabase.from('feedbacks').select('ficha_id, correcao_liberada'),
        supabase.from('profiles').select('id, ativa').eq('papel', 'aluna').eq('ativa', true),
        supabase.from('planos_alunas').select('id, aluna_id, inicio, fim, cancelado'),
      ])
      if (vivo && !p.error && !pl.error) setAvisoPlanos(avisosPlanos(p.data, pl.data).length)
      if (!vivo || f.error || fb.error || p.error) return
      const ativas = new Set((p.data || []).map(x => x.id))
      const n = (f.data || []).filter(ficha => ativas.has(ficha.aluna_id)).filter(ficha => {
        const e = situacaoQuestionario(ficha, (fb.data || []).find(x => x.ficha_id === ficha.id) || null).estado
        return e === 'aberto' || e === 'correcao'
      }).length
      setPendQuest(n)
    })()
    return () => { vivo = false }
  }, [perfil, aba, recargaMenu])

  if (session === undefined) return <p className="center">Carregando…</p>
  if (!session) return <Login aviso={aviso} />
  if (!perfil && erroPerfil) {
    return (
      <div className="login">
        <p className="muted">{erroPerfil}</p>
        <button className="btn" onClick={() => { setErroPerfil(''); setTentativa(t => t + 1) }}>Tentar de novo</button>
        <button className="link-texto" onClick={() => supabase.auth.signOut()}>Sair</button>
      </div>
    )
  }
  if (!perfil) return <p className="center">Carregando…</p>

  const admin = perfil.papel === 'admin'
  if (admin && idVisualizacao) return <VisualizacaoAluna alunaId={idVisualizacao} />
  // Áreas antigas da biblioteca continuam funcionando como atalhos
  const BIB = ['exercicios', 'modelos', 'alongamentos']
  const irPara = a => {
    if (BIB.includes(a)) { setBibAba(a); a = 'biblioteca' }
    setAba(a); setAlunaPag(null); setDeInicio(false)
  }
  // Abre a página da aluna numa aba (tipos antigos: 'fichas' = treino atual, 'evolucao' = cargas)
  const MAPA_ABA = { fichas: 'treino', evolucao: 'cargas' }
  const abrirAluna = (tipo, aluna, deOnde = 'inicio') => {
    setAba(deOnde === 'planos' ? 'planos' : 'alunas'); setDeInicio(deOnde === 'inicio')
    setAlunaPag({ aluna, aba: MAPA_ABA[tipo] || tipo || 'treino' })
  }
  // Trilha das páginas de uma aluna: começa em Alunas (e em Início, quando aberta por uma notificação)
  // (aberta pela página Planos: Planos › aluna)
  const trilhaAluna = aba === 'planos' ? [{ rotulo: 'Planos', onClick: () => irPara('planos') }] : [
    ...(deInicio ? [{ rotulo: 'Início', onClick: () => irPara('inicio') }] : []),
    { rotulo: 'Alunas', onClick: () => irPara('alunas') },
  ]

  let conteudo
  if (senhaAberta && !admin) {
    conteudo = <main><Senha onFechar={() => setSenhaAberta(false)} /></main>
  } else if (admin) {
    // Área do administrador: menu fixo (barra lateral no computador, abas no celular) + conteúdo.
    // As telas e a lógica de qual tela aparece são as mesmas de antes; só a moldura mudou.
    const tela = senhaAberta ? <main className="wide"><Senha onFechar={() => setSenhaAberta(false)} /></main>
      : aba === 'inicio' ? <Inicio perfil={perfil} irPara={irPara} abrirAluna={abrirAluna} /> : (
        <main className="wide">
          {aba === 'questionarios' ? <FeedbacksAdmin />
            : aba === 'biblioteca' ? <Biblioteca aba={bibAba} onAba={setBibAba} />
            : aba === 'configuracoes' ? <Configuracoes />
            : aba === 'planos' && !alunaPag ? <Planos onAbrir={a => abrirAluna('plano', a, 'planos')} />
            : alunaPag ? <AlunaPagina key={alunaPag.aluna.id + alunaPag.aba} aluna={alunaPag.aluna} abaInicial={alunaPag.aba} trilhaBase={trilhaAluna} onAlterada={() => setRecargaMenu(n => n + 1)} />
            : <Alunas onAbrir={(a, ab) => abrirAluna(ab || 'treino', a, 'alunas')} />}
        </main>
      )
    conteudo = (
      <div className="admin-corpo">
        <NavAdmin aba={senhaAberta ? null : aba} irPara={a => { setSenhaAberta(false); irPara(a) }} contagens={{ questionarios: pendQuest, planos: avisoPlanos }} />
        <div className="admin-conteudo">{tela}</div>
      </div>
    )
  } else if (perfil.ativa === false) {
    conteudo = <main><p>Seu acesso está desativado. Fale com o seu treinador.</p></main>
  } else {
    conteudo = <Aluna perfil={perfil} />
  }

  return (
    <div className={'app' + (admin ? ' app-admin' : '')}>
      <CabecalhoApp itensConta={[
        { rotulo: 'Trocar senha', onClick: () => setSenhaAberta(true) },
        { rotulo: 'Sair do app', onClick: sair, perigo: true },
      ]} />
      {(semRede || fila.pendentes > 0 || fila.falhas > 0 || tudoSalvo) && (
        <div className={'faixa-offline' + (tudoSalvo && !semRede && !fila.pendentes ? ' ok' : '')} role="status">
          {fila.falhas > 0 ? 'Alguns registros não puderam ser enviados. Fale com o seu treinador.'
            : semRede && fila.pendentes > 0 ? 'Sem internet: seu treino está salvo no celular e será enviado quando a conexão voltar'
            : semRede ? 'Sem internet: mostrando o treino guardado no celular'
            : fila.pendentes > 0 ? 'Enviando seu treino…'
            : 'Tudo salvo ✓'}
        </div>
      )}
      {conteudo}
    </div>
  )
}

// Sessão do Supabase guardada no aparelho (usada só quando não há internet para renovar o login)
function sessaoGuardada() {
  try {
    const k = Object.keys(localStorage).find(x => /^sb-.+-auth-token$/.test(x))
    const v = k ? JSON.parse(localStorage.getItem(k)) : null
    const sess = v && (v.currentSession || v)
    return sess && sess.user && sess.user.id ? sess : null
  } catch { return null }
}
