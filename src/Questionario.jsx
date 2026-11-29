import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Voltar from './Voltar'
import Icone from './Icone'
import { WHATSAPP } from './config'
import { TITULO, APRESENTACAO, PERGUNTAS, faltando, situacao, fmtDia, mensagemWhatsApp, linkWhatsApp } from './feedbackUtil'
import './questionario.css'

// Questionário de atualização (área da aluna). Ao enviar, a resposta fica salva no app e o WhatsApp do treinador
// abre com tudo escrito; a aluna só toca em Enviar. O rascunho fica guardado neste aparelho até o envio.
const chaveRascunho = (alunaId, fichaId) => `emteam-questionario:${alunaId}:${fichaId}`
function lerRascunho(k) { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return null } }
function gravarRascunho(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* sem armazenamento: segue sem rascunho */ } }
function apagarRascunho(k) { try { localStorage.removeItem(k) } catch { /* idem */ } }

export default function Questionario({ perfil, ficha, feedback, onVoltar }) {
  const sit = situacao(ficha, feedback)
  const correcao = sit.estado === 'correcao'
  const k = chaveRascunho(perfil.id, ficha.id)
  const [respostas, setRespostas] = useState(() => lerRascunho(k) || (correcao ? { ...feedback.respostas } : {}))
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(null)   // texto da mensagem, depois de salvo
  const topo = useRef(null)

  useEffect(() => { if (!enviado) gravarRascunho(k, respostas) }, [respostas, enviado, k])
  const set = (campo, v) => setRespostas(r => ({ ...r, [campo]: v }))

  async function enviar(e) {
    e.preventDefault()
    const falta = faltando(respostas)
    if (falta.length) {
      setErro(`Responda ${falta.length === 1 ? 'a pergunta' : 'as perguntas'} ${falta.map(p => p.n).join(', ')} para enviar.`)
      return
    }
    setEnviando(true); setErro('')
    const dados = { respostas, periodo_inicio: sit.periodo.inicio, periodo_fim: sit.periodo.fim }
    const r = correcao
      ? await supabase.from('feedbacks').update({ ...dados, corrigido_em: new Date().toISOString(), correcao_liberada: false }).eq('id', feedback.id)
      : await supabase.from('feedbacks').insert({ ...dados, aluna_id: perfil.id, ficha_id: ficha.id })
    setEnviando(false)
    if (r.error) {
      setErro(r.error.code === '23505' ? 'Este questionário já foi enviado para este período.' : mensagemErro(r.error))
      return
    }
    apagarRascunho(k)
    setEnviado(mensagemWhatsApp({ nome: perfil.nome, periodo: sit.periodo, respostas, correcao }))
    if (topo.current) topo.current.scrollIntoView({ block: 'start' })
  }

  if (enviado) {
    return (
      <section className="quest" ref={topo}>
        <div className="quest-ok card">
          <span className="quest-ok-ico" aria-hidden="true"><Icone nome="check" tam={28} /></span>
          <h2>Questionário {correcao ? 'corrigido' : 'enviado'}!</h2>
          <p className="muted">Suas respostas ficaram salvas no app. Agora envie para o seu treinador no WhatsApp: a mensagem já está pronta, é só tocar em Enviar.</p>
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
        <Voltar soIcone onClick={onVoltar} />
        <div className="grow">
          <h2 style={{ margin: 0 }}>{TITULO}</h2>
          <div className="muted">Período: {fmtDia(sit.periodo.inicio)} a {fmtDia(sit.periodo.fim)}</div>
        </div>
      </div>
      {correcao && <p className="quest-aviso">Seu treinador liberou a correção. Ajuste o que precisar e envie de novo.</p>}
      <p className="quest-intro">{APRESENTACAO}</p>

      <form onSubmit={enviar} className="quest-form" noValidate>
        {PERGUNTAS.map(p => (
          <fieldset key={p.n} className="quest-perg card">
            <legend><span className="quest-n">{p.n}</span>{p.texto}</legend>
            {p.exemplo && <p className="muted pequeno quest-ex">{p.exemplo}</p>}

            {p.tipo === 'escala' && (
              <>
                <div className="quest-escala" role="radiogroup" aria-label={p.texto}>
                  {[1, 2, 3, 4, 5].map(n => (
                    <button key={n} type="button" role="radio" aria-checked={respostas[p.campo] === n}
                      className={respostas[p.campo] === n ? 'on' : ''} onClick={() => set(p.campo, n)}>{n}</button>
                  ))}
                </div>
                <div className="quest-extremos"><span>{p.min}</span><span>{p.max}</span></div>
              </>
            )}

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

            {p.tipo === 'grupo' && p.campos.map(([campo, rotulo]) => (
              <label key={campo} className="quest-campo">
                <span className="rot">{rotulo}</span>
                <textarea rows={3} value={respostas[campo] || ''} onChange={e => set(campo, e.target.value)} />
              </label>
            ))}

            {p.tipo === 'texto' && (
              <textarea rows={4} aria-label={p.texto} value={respostas[p.campo] || ''} onChange={e => set(p.campo, e.target.value)} />
            )}
          </fieldset>
        ))}
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="btn quest-enviar" disabled={enviando} aria-busy={enviando}>
          {enviando ? 'Enviando…' : correcao ? 'Enviar correção' : 'Enviar questionário'}
        </button>
        <p className="muted pequeno quest-rodape">Suas respostas ficam salvas neste aparelho enquanto você preenche. Depois do envio, o WhatsApp abre com a mensagem pronta para o seu treinador.</p>
      </form>
    </section>
  )
}
