import { useRef, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Icone from './Icone'
import { CabecalhoPagina } from './Cabecalho'
import { mensagemAcesso, copiarTexto } from './acessoUtil'

// "Enviar acesso": monta a mensagem com o link do app, o e-mail, a senha e como instalar, para copiar.
// Aluna recém-cadastrada: usa a senha que acabou de ser digitada (acesso já vem preenchido).
// Aluna existente: a senha atual não pode ser lida, então uma senha provisória nova é gerada no servidor
// (função redefinir-acesso, só para o admin) e a anterior deixa de valer.
export default function EnviarAcesso({ aluna, acesso: acessoInicial = null, trilha, onVoltar }) {
  const [acesso, setAcesso] = useState(acessoInicial)   // { email, senha }
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState('')
  const [copiado, setCopiado] = useState(false)
  const campo = useRef(null)

  async function gerar() {
    setGerando(true); setErro('')
    const { data, error } = await supabase.functions.invoke('redefinir-acesso', { body: { aluna_id: aluna.id } })
    setGerando(false)
    if (error) {
      let m = mensagemErro(error)
      try { const j = await error.context.json(); if (j.erro) m = j.erro } catch (_) { /* mantém a mensagem padrão */ }
      return setErro(m)
    }
    setAcesso({ email: data.email, senha: data.senha })
  }

  const texto = acesso ? mensagemAcesso({ nome: aluna.nome, ...acesso }) : ''
  async function copiar() {
    const ok = await copiarTexto(texto, campo.current)
    setCopiado(ok)
    if (ok) setTimeout(() => setCopiado(false), 2500)
  }

  return (
    <>
      <CabecalhoPagina trilha={[...trilha, { rotulo: 'Enviar acesso' }]} titulo={`Enviar acesso para ${aluna.nome}`}
        subtitulo="Mensagem com o link do app, o e-mail, a senha e como instalar no celular. Copie e envie por onde preferir." />
      {!acesso ? (
        <section className="card form-estreito acesso-gerar">
          <h3>Gerar uma senha provisória</h3>
          <p className="muted">Por segurança, a senha atual de {aluna.nome.split(' ')[0]} não pode ser vista. Para enviar o acesso, o app gera uma senha nova.</p>
          <p className="acesso-alerta"><strong>A senha anterior deixa de funcionar.</strong> Se ela estiver usando o app agora, vai precisar entrar de novo com a senha nova.</p>
          {erro && <p className="erro">{erro}</p>}
          <div className="row">
            <button className="btn" onClick={gerar} disabled={gerando} aria-busy={gerando}>{gerando ? 'Gerando…' : 'Gerar senha e montar a mensagem'}</button>
            <button className="btn sec" onClick={onVoltar}>Cancelar</button>
          </div>
        </section>
      ) : (
        <section className="card form-estreito acesso-pronto">
          <div className="acesso-dados">
            <div><span>E-mail</span><strong>{acesso.email}</strong></div>
            <div><span>Senha</span><strong className="acesso-senha">{acesso.senha}</strong></div>
          </div>
          <label className="campo-rotulo">Mensagem
            <textarea ref={campo} readOnly rows={12} value={texto} onFocus={e => e.target.select()} />
          </label>
          <div className="row">
            <button className="btn" onClick={copiar}><Icone nome={copiado ? 'check' : 'copiar'} tam={18} />{copiado ? 'Copiado!' : 'Copiar texto'}</button>
            <button className="btn sec" onClick={onVoltar}>Voltar para alunas</button>
          </div>
          <p className="muted pequeno">Guarde ou envie agora: depois de sair desta tela, a senha não aparece mais (dá para gerar outra quando quiser).</p>
        </section>
      )}
    </>
  )
}
