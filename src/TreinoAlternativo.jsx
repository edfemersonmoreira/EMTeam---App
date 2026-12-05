import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Voltar from './Voltar'
import Icone from './Icone'

// Treino alternativo (área da aluna): a ficha opcional que o treinador disponibiliza para viagens, férias ou semanas
// fora da rotina. Mostra os dias e os exercícios; "Iniciar" usa a mesma execução do treino principal (Executar),
// então cargas, vídeos, séries, intervalos e conclusão funcionam igual, cada sessão ligada ao treino que foi feito.
// A rotina continua sendo o treino principal da tela inicial; nada aqui muda a programação dele.
const ordenados = t => [...(t.treino_exercicios || [])].sort((a, b) => a.ordem - b.ordem)

export default function TreinoAlternativo({ ficha, onIniciar, onVoltar }) {
  const [treinos, setTreinos] = useState(null)
  const [msg, setMsg] = useState('')
  const [aberto, setAberto] = useState(null)

  useEffect(() => {
    ;(async () => {
      const t = await supabase.from('treinos')
        .select('*, treino_exercicios(id, ordem, series, repeticoes, exercicios(nome, grupo_muscular))')
        .eq('ficha_id', ficha.id).order('ordem')
      if (t.error) return setMsg(mensagemErro(t.error))
      const ct = await supabase.from('categorias_treino').select('*')
      const mapa = Object.fromEntries((ct.error ? [] : ct.data || []).map(c => [c.id, c]))
      const lista = (t.data || []).map(x => ({ ...x, categoria: x.categoria_id ? (mapa[x.categoria_id] || null) : null }))
      setTreinos(lista)
      if (lista.length === 1) setAberto(lista[0].id)
    })()
  }, [ficha.id])

  return (
    <section className="alt">
      <div className="topo-exec">
        <Voltar soIcone onClick={onVoltar} />
        <div className="grow">
          <h2 style={{ margin: 0 }}>Treino alternativo</h2>
          <div className="muted">{ficha.nome}</div>
        </div>
      </div>
      <p className="alt-aviso">
        <Icone nome="modelos" tam={18} />
        <span>Esta é uma <strong>ficha alternativa</strong>, para quando você não conseguir seguir a rotina (viagem, férias, outra academia). Sua rotina continua sendo o treino principal da tela inicial.</span>
      </p>
      {msg && <p className="erro">{msg}</p>}
      {!treinos && !msg && <p className="muted">Carregando…</p>}
      {treinos && treinos.length === 0 && <div className="bloco calmo"><h3>A ficha alternativa ainda não tem treinos</h3><p className="muted">Assim que o seu treinador montar, eles aparecem aqui.</p></div>}
      <div className="alt-lista">
        {(treinos || []).map(t => {
          const ex = ordenados(t)
          const estaAberto = aberto === t.id
          return (
            <div key={t.id} className={'alt-dia' + (estaAberto ? ' aberto' : '')}>
              <button type="button" className="linha-ex" aria-expanded={estaAberto} onClick={() => setAberto(estaAberto ? null : t.id)}>
                {t.categoria && <span className="num cat-ico"><Icone nome={t.categoria.icone} tam={16} /></span>}
                <span className="grow"><strong>{t.nome}</strong><span className="muted bl">{t.categoria ? `${t.categoria.nome}, ` : ''}{ex.length} {ex.length === 1 ? 'exercício' : 'exercícios'}</span></span>
                <Icone nome="chevron" tam={16} className="chev" />
              </button>
              {estaAberto && (
                <div className="alt-corpo">
                  <div className="previa">
                    {ex.map(x => (
                      <div key={x.id} className="linha-prev"><span>{x.exercicios ? x.exercicios.nome : ''}</span><strong>{x.series}×{x.repeticoes}</strong></div>
                    ))}
                  </div>
                  {ex.length > 0 && (
                    <button className="btn" onClick={() => onIniciar(t)}><Icone nome="play" tam={18} />Iniciar {t.nome}</button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <button type="button" className="btn sec alt-voltar" onClick={onVoltar}>Voltar ao treino principal</button>
    </section>
  )
}
