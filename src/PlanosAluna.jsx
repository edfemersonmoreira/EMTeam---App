import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Icone from './Icone'
import Etiqueta from './Etiqueta'
import { useDialogo } from './Dialogo'
import {
  PLANOS, PLATAFORMAS, FORMAS, MODALIDADES, AVISO_DIAS, nomePlano, nomePlataforma, nomeForma, nomeModalidade,
  situacaoPlano, planoVigente, sugerirFim, fmtDataPlano, hojeISO,
} from './planoUtil'
import './planos.css'

// Aba "Plano" da página da aluna (somente admin; a tabela só é legível pelo administrador).
// Plano vigente, forma de pagamento, renovação e histórico. Nada é apagado: um registro errado é cancelado.
const TIPO_SIT = { ativo: 'sucesso', vence: 'destaque', encerrado: 'destaque', futuro: 'neutra', cancelado: 'neutra' }

export default function PlanosAluna({ aluna, onAlterado }) {
  const [planos, setPlanos] = useState(null)
  const [msg, setMsg] = useState('')
  const [form, setForm] = useState(null)   // { modo: 'novo' | 'renovar' | 'editar', plano? }
  const [ok, setOk] = useState('')
  const { confirmar } = useDialogo()

  async function carregar() {
    const { data, error } = await supabase.from('planos_alunas').select('*').eq('aluna_id', aluna.id).order('inicio', { ascending: false })
    if (error) return setMsg(mensagemErro(error))
    setMsg(''); setPlanos(data || [])
  }
  useEffect(() => { carregar() }, [aluna.id])

  async function cancelar(p) {
    if (!(await confirmar({ titulo: 'Cancelar este plano?', texto: `O plano ${nomePlano(p).toLowerCase()} (${fmtDataPlano(p.inicio)} a ${fmtDataPlano(p.fim)}) fica no histórico como cancelado e deixa de gerar aviso de vencimento.`, acao: 'Cancelar plano' }))) return
    const { error } = await supabase.from('planos_alunas').update({ cancelado: true, cancelado_em: hojeISO() }).eq('id', p.id)
    if (error) return setMsg(mensagemErro(error))
    setOk('Plano cancelado.'); carregar(); onAlterado && onAlterado()
  }
  async function reativar(p) {
    const { error } = await supabase.from('planos_alunas').update({ cancelado: false, cancelado_em: null }).eq('id', p.id)
    if (error) return setMsg(mensagemErro(error))
    setOk('Plano reativado.'); carregar(); onAlterado && onAlterado()
  }

  if (msg && !planos) return <p className="erro">{msg}</p>
  if (!planos) return <p className="muted">Carregando…</p>

  if (form) {
    return <FormPlano aluna={aluna} modo={form.modo} base={form.plano} anterior={form.modo === 'renovar' ? form.plano : null}
      onCancelar={() => setForm(null)}
      onSalvo={texto => { setForm(null); setOk(texto); carregar(); onAlterado && onAlterado() }} />
  }

  const vigente = planoVigente(planos)
  const sit = vigente ? situacaoPlano(vigente) : null
  const primeiro = aluna.nome.split(' ')[0]

  return (
    <div className="planos">
      {msg && <p className="erro">{msg}</p>}
      {ok && <p className="ok">{ok}</p>}
      {!vigente ? (
        <div className="vazio-acao">
          <h3>{planos.length ? `${primeiro} não tem plano em andamento` : `Nenhum plano cadastrado para ${primeiro}`}</h3>
          <p className="muted">Registre o plano contratado (pode ser um plano que já está em andamento) para acompanhar o vencimento e a forma de pagamento.</p>
          <div className="row"><button className="btn" onClick={() => setForm({ modo: 'novo' })}><Icone nome="mais" tam={18} />Cadastrar plano</button></div>
        </div>
      ) : (
        <section className={'card plano-atual ' + sit.estado} aria-label="Plano atual">
          <div className="pl-topo">
            <div>
              <span className="muted pequeno">{sit.estado === 'futuro' ? 'Próximo plano' : sit.estado === 'encerrado' ? 'Último plano' : 'Plano atual'}</span>
              <h3>{nomePlano(vigente)}</h3>
            </div>
            <Etiqueta tipo={TIPO_SIT[sit.estado]}>{sit.texto}</Etiqueta>
          </div>
          <dl className="pl-dados">
            <div><dt>Período</dt><dd>{fmtDataPlano(vigente.inicio)} a {fmtDataPlano(vigente.fim)}</dd></div>
            <div><dt>Forma de pagamento</dt><dd>{nomeForma(vigente)}</dd></div>
            <div><dt>Modalidade</dt><dd>{nomeModalidade(vigente)}</dd></div>
            <div><dt>Plataforma</dt><dd>{nomePlataforma(vigente)}</dd></div>
          </dl>
          {vigente.observacoes && <p className="pl-obs">{vigente.observacoes}</p>}
          <div className="row wrap">
            <button className="btn" onClick={() => setForm({ modo: 'renovar', plano: vigente })}><Icone nome="mais" tam={18} />Renovar</button>
            <button className="btn sec" onClick={() => setForm({ modo: 'editar', plano: vigente })}>Editar</button>
            <button className="btn sec" onClick={() => cancelar(vigente)}>Cancelar plano</button>
          </div>
        </section>
      )}

      <section className="pl-hist" aria-labelledby="t-hist-planos">
        <div className="pl-hist-cab">
          <h3 id="t-hist-planos">Histórico de planos</h3>
          {vigente && <button className="btn sec sm" onClick={() => setForm({ modo: 'novo' })}><Icone nome="mais" tam={16} />Cadastrar outro plano</button>}
        </div>
        {planos.length === 0 && <p className="muted">Nenhum plano registrado.</p>}
        <ul className="pl-lista">
          {planos.map(p => {
            const s = situacaoPlano(p)
            return (
              <li key={p.id} className={p.cancelado ? 'off' : ''}>
                <div className="grow">
                  <strong>{nomePlano(p)}</strong> <span className="muted">· {fmtDataPlano(p.inicio)} a {fmtDataPlano(p.fim)}</span>
                  <span className="muted bl pequeno">{nomeForma(p)} · {nomeModalidade(p).toLowerCase()} · {nomePlataforma(p)}{p.renovacao_de ? ' · renovação' : ''}</span>
                  {p.observacoes && <span className="muted bl pequeno pl-obs-l">{p.observacoes}</span>}
                </div>
                <Etiqueta tipo={TIPO_SIT[s.estado]}>{s.texto}</Etiqueta>
                {p.cancelado
                  ? <button className="mini" onClick={() => reativar(p)}>Reativar</button>
                  : p.id !== vigente?.id && <button className="mini" onClick={() => setForm({ modo: 'editar', plano: p })}>Editar</button>}
              </li>
            )
          })}
        </ul>
        <p className="muted pequeno">O aviso aparece no Início quando faltam {AVISO_DIAS} dias ou menos para o término. Registros não são apagados: um plano lançado por engano pode ser cancelado.</p>
      </section>
    </div>
  )
}

// Cadastro, renovação e edição. Datas sempre informadas por você: na renovação, o início e o término começam vazios.
function FormPlano({ aluna, modo, base, anterior, onCancelar, onSalvo }) {
  const ini = modo === 'editar' ? base : modo === 'renovar' ? { ...base, inicio: '', fim: '', observacoes: '' } : {}
  const [f, setF] = useState({
    plano: ini.plano || 'mensal', plano_outro: ini.plano_outro || '',
    plataforma: ini.plataforma || 'eduzz', plataforma_outro: ini.plataforma_outro || '',
    forma_pagamento: ini.forma_pagamento || 'pix', modalidade: ini.modalidade || 'avista',
    parcelas: ini.parcelas ? String(ini.parcelas) : '', inicio: ini.inicio || '', fim: ini.fim || '', observacoes: ini.observacoes || '',
  })
  const [msg, setMsg] = useState('')
  const [salvando, setSalvando] = useState(false)
  const mudar = (k, v) => setF(x => ({ ...x, [k]: v }))
  const sugestao = sugerirFim(f.plano, f.inicio)

  async function salvar(e) {
    e.preventDefault(); setMsg('')
    if (f.plano === 'outro' && !f.plano_outro.trim()) return setMsg('Descreva o plano.')
    if (f.plataforma === 'outro' && !f.plataforma_outro.trim()) return setMsg('Informe a plataforma.')
    if (!f.inicio || !f.fim) return setMsg('Informe a data de início e a de término.')
    if (f.fim < f.inicio) return setMsg('O término não pode ser antes do início.')
    const parcelas = f.modalidade === 'parcelado' ? Number(f.parcelas) : null
    if (f.modalidade === 'parcelado' && !(parcelas >= 2 && parcelas <= 48)) return setMsg('Informe a quantidade de parcelas (de 2 a 48).')
    const campos = {
      plano: f.plano, plano_outro: f.plano === 'outro' ? f.plano_outro.trim() : null,
      plataforma: f.plataforma, plataforma_outro: f.plataforma === 'outro' ? f.plataforma_outro.trim() : null,
      forma_pagamento: f.forma_pagamento, modalidade: f.modalidade, parcelas,
      inicio: f.inicio, fim: f.fim, observacoes: f.observacoes.trim() || null,
    }
    setSalvando(true)
    const { error } = modo === 'editar'
      ? await supabase.from('planos_alunas').update(campos).eq('id', base.id)
      : await supabase.from('planos_alunas').insert({ ...campos, aluna_id: aluna.id, renovacao_de: anterior ? anterior.id : null })
    setSalvando(false)
    if (error) return setMsg(mensagemErro(error))
    onSalvo(modo === 'editar' ? 'Plano atualizado.' : modo === 'renovar' ? 'Renovação registrada. O plano anterior continua no histórico.' : 'Plano cadastrado.')
  }

  const Opcoes = ({ nome, lista, rotulo }) => (
    <div className="pl-campo" role="radiogroup" aria-label={rotulo}>
      <span className="campo-rotulo">{rotulo}</span>
      <div className="pl-opcoes">
        {lista.map(([v, r]) => (
          <button key={v} type="button" role="radio" aria-checked={f[nome] === v} className={f[nome] === v ? 'on' : ''} onClick={() => mudar(nome, v)}>{r}</button>
        ))}
      </div>
    </div>
  )

  return (
    <form className="card pl-form" onSubmit={salvar}>
      <h3>{modo === 'editar' ? 'Editar plano' : modo === 'renovar' ? `Renovar plano de ${aluna.nome}` : `Cadastrar plano de ${aluna.nome}`}</h3>
      {anterior && <p className="muted pequeno">Plano anterior: {nomePlano(anterior)}, de {fmtDataPlano(anterior.inicio)} a {fmtDataPlano(anterior.fim)}. Ele continua no histórico.</p>}

      <Opcoes nome="plano" lista={PLANOS} rotulo="Plano" />
      {f.plano === 'outro' && <label className="campo-rotulo">Descrição do plano<input value={f.plano_outro} onChange={e => mudar('plano_outro', e.target.value)} placeholder="Por exemplo, Anual" /></label>}

      <div className="pl-datas">
        <label className="campo-rotulo">Início<input type="date" aria-label="Início do plano" value={f.inicio} onChange={e => mudar('inicio', e.target.value)} required /></label>
        <label className="campo-rotulo">Término<input type="date" aria-label="Término do plano" value={f.fim} min={f.inicio || undefined} onChange={e => mudar('fim', e.target.value)} required /></label>
      </div>
      {sugestao && sugestao !== f.fim && (
        <button type="button" className="link-texto pl-sugestao" onClick={() => mudar('fim', sugestao)}>Usar término de {fmtDataPlano(sugestao)} ({PLANOS.find(p => p[0] === f.plano)[1].toLowerCase()} a partir do início)</button>
      )}

      <Opcoes nome="forma_pagamento" lista={FORMAS} rotulo="Forma de pagamento" />
      <Opcoes nome="modalidade" lista={MODALIDADES} rotulo="Modalidade" />
      {f.modalidade === 'parcelado' && (
        <label className="campo-rotulo pl-parcelas">Quantidade de parcelas<input type="number" inputMode="numeric" min="2" max="48" value={f.parcelas} onChange={e => mudar('parcelas', e.target.value)} placeholder="3" /></label>
      )}
      <Opcoes nome="plataforma" lista={PLATAFORMAS} rotulo="Plataforma" />
      {f.plataforma === 'outro' && <label className="campo-rotulo">Qual plataforma<input value={f.plataforma_outro} onChange={e => mudar('plataforma_outro', e.target.value)} /></label>}

      <label className="campo-rotulo">Observações<textarea rows={2} value={f.observacoes} onChange={e => mudar('observacoes', e.target.value)} placeholder="Opcional" /></label>

      {msg && <p className="erro">{msg}</p>}
      <div className="row wrap">
        <button className="btn" disabled={salvando} aria-busy={salvando}>{salvando ? 'Salvando…' : modo === 'renovar' ? 'Registrar renovação' : 'Salvar'}</button>
        <button type="button" className="btn sec" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  )
}
