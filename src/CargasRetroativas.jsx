import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Voltar from './Voltar'
import Icone from './Icone'
import { blocosDoExercicio, expandir } from './seriesUtil'

// Check retroativo COM cargas: a aluna treinou num dia que já passou nesta semana e preenche agora as cargas e
// repetições. Grava exatamente como a execução grava (mesma numeração de séries, tipo de série e bloco), só que com
// a data daquele dia; assim o histórico de cargas mostra o treino no dia em que ele foi feito.
//   sessao: check retroativo já existente (completar ou corrigir as cargas) ou null (cria o check ao salvar).
// Só preenche o que ela lembrar: séries sem carga e sem repetições não são gravadas.
const numeroDe = t => { const m = String(t || '').match(/\d+(?:[.,]\d+)?/); return m ? m[0] : '' }

export default function CargasRetroativas({ treino, data, perfil, sessao = null, onVoltar, onSalvo }) {
  const [itens, setItens] = useState(null)
  const [reg, setReg] = useState({})   // { 'exercicio:numero': { carga, reps } }
  const [msg, setMsg] = useState('')
  const [salvando, setSalvando] = useState(false)
  const quando = new Date(data.getFullYear(), data.getMonth(), data.getDate(), 12)
  const nomeDia = data.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })

  useEffect(() => {
    ;(async () => {
      const te = await supabase.from('treino_exercicios')
        .select('*, exercicios(nome), blocos:treino_exercicio_series(*, categorias_serie(nome, cor, principal))')
        .eq('treino_id', treino.id).order('ordem')
      if (te.error) return setMsg(mensagemErro(te.error))
      setItens((te.data || []).map(it => { const blocos = blocosDoExercicio(it); return { ...it, blocos, slots: expandir(blocos) } }))
      if (sessao) {
        const r = await supabase.from('registros_series').select('exercicio_id, numero_serie, carga_kg, repeticoes').eq('sessao_id', sessao.id)
        if (!r.error) setReg(Object.fromEntries((r.data || []).map(x => [`${x.exercicio_id}:${x.numero_serie}`, { carga: x.carga_kg ?? '', reps: x.repeticoes ?? '' }])))
      }
    })()
  }, [treino.id])

  const k = (ex, slot) => `${ex.exercicio_id}:${slot.numero}`
  const mudar = (ex, slot, campo, v) => setReg(r => ({ ...r, [k(ex, slot)]: { ...(r[k(ex, slot)] || {}), [campo]: v } }))
  // Mesma carga para as séries seguintes do mesmo tipo (o mais comum quando ela lembra só "usei 20 kg")
  const repetirCarga = (ex, slot) => {
    const c = (reg[k(ex, slot)] || {}).carga
    setReg(r => {
      const n = { ...r }
      ex.slots.filter(s => s.bloco === slot.bloco && s.numero > slot.numero).forEach(s => { n[k(ex, s)] = { ...(n[k(ex, s)] || {}), carga: c } })
      return n
    })
  }

  async function salvar() {
    setSalvando(true); setMsg('')
    let sess = sessao, criada = false
    if (!sess) {
      const s = await supabase.from('sessoes').insert({
        aluna_id: perfil.id, treino_id: treino.id, treino_nome: treino.nome, iniciada_em: quando.toISOString(), finalizada_em: quando.toISOString(), retroativo: true,
      }).select().single()
      if (s.error) { setSalvando(false); return setMsg(mensagemErro(s.error)) }
      sess = s.data; criada = true
    }
    const linhas = []
    itens.forEach(ex => ex.slots.forEach(slot => {
      const v = reg[k(ex, slot)] || {}
      const c = parseFloat(String(v.carga ?? '').replace(',', '.')), rp = parseInt(v.reps, 10)
      if (Number.isNaN(c) && Number.isNaN(rp)) return
      linhas.push({
        sessao_id: sess.id, aluna_id: perfil.id, exercicio_id: ex.exercicio_id, numero_serie: slot.numero,
        carga_kg: Number.isNaN(c) ? null : c, repeticoes: Number.isNaN(rp) ? null : rp, concluida: true,
        registrado_em: new Date(quando.getTime() + linhas.length * 1000).toISOString(),
        ...(slot.bloco.id ? { categoria_id: slot.bloco.categoria_id, bloco_id: slot.bloco.id } : {}),
      })
    }))
    // Correção de um check existente: troca as séries dele pelas preenchidas agora
    if (!criada) {
      const d = await supabase.from('registros_series').delete().eq('sessao_id', sess.id)
      if (d.error) { setSalvando(false); return setMsg(mensagemErro(d.error)) }
    }
    if (linhas.length) {
      const r = await supabase.from('registros_series').insert(linhas)
      if (r.error) {
        if (criada) await supabase.from('sessoes').delete().eq('id', sess.id).eq('retroativo', true)   // nada pela metade
        setSalvando(false); return setMsg(mensagemErro(r.error))
      }
    }
    setSalvando(false)
    onSalvo(linhas.length)
  }

  const preenchidas = Object.values(reg).filter(v => String(v.carga ?? '') !== '' || String(v.reps ?? '') !== '').length
  return (
    <section className="retro">
      <div className="topo-exec">
        <Voltar soIcone onClick={onVoltar} />
        <div className="grow">
          <h2 style={{ margin: 0 }}>{treino.nome}</h2>
          <div className="muted">Treino de {nomeDia}</div>
        </div>
      </div>
      <p className="alt-aviso"><Icone nome="lapiz" tam={18} /><span>Preencha as cargas e repetições que você lembrar. Séries em branco ficam sem registro; o treino conta como feito neste dia.</span></p>
      {!itens && !msg && <p className="muted">Carregando…</p>}
      {(itens || []).map(ex => (
        <div key={ex.id} className="retro-ex card">
          <strong className="retro-nome">{ex.exercicios ? ex.exercicios.nome : 'Exercício'}</strong>
          {ex.blocos.map((b, bi) => (
            <div key={b.id || bi} className="retro-bloco">
              {(ex.blocos.length > 1 || (b.categorias_serie && !b.categorias_serie.principal)) && <span className="muted pequeno">{b.categorias_serie?.nome || 'Principal'} · {b.series}×{b.repeticoes || '–'}</span>}
              {ex.slots.filter(s => s.bloco === b).map(slot => {
                const v = reg[k(ex, slot)] || {}
                const ultimo = !ex.slots.some(s => s.bloco === b && s.numero > slot.numero)
                return (
                  <div key={slot.numero} className="retro-serie">
                    <span className="retro-n">{slot.k}</span>
                    <label><input inputMode="decimal" placeholder={numeroDe(b.carga) || '0'} value={v.carga ?? ''} aria-label={`Carga de ${ex.exercicios?.nome}, série ${slot.numero}`}
                      onChange={e => mudar(ex, slot, 'carga', e.target.value)} /><span>kg</span></label>
                    <label><input inputMode="numeric" placeholder={numeroDe(b.repeticoes) || '0'} value={v.reps ?? ''} aria-label={`Repetições de ${ex.exercicios?.nome}, série ${slot.numero}`}
                      onChange={e => mudar(ex, slot, 'reps', e.target.value)} /><span>reps</span></label>
                    {!ultimo && slot.k === 1 && String(v.carga ?? '') !== '' && <button type="button" className="retro-rep" onClick={() => repetirCarga(ex, slot)} title="Usar esta carga nas próximas séries">Repetir ↓</button>}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      ))}
      {msg && <p className="erro">{msg}</p>}
      {itens && (
        <button className="btn ck-largo" onClick={salvar} disabled={salvando} aria-busy={salvando}>
          <Icone nome="check" tam={18} />{salvando ? 'Salvando…' : preenchidas ? `Salvar treino com ${preenchidas} ${preenchidas === 1 ? 'série' : 'séries'}` : 'Salvar treino sem cargas'}
        </button>
      )}
    </section>
  )
}
