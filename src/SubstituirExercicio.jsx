import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Icone from './Icone'
import { lerGrupos } from './grupos'
import { principalAutomatico } from './prescricao'

// "Substituir exercício" no editor da ficha (admin). Troca o exercício de UMA linha da ficha (treino_exercicios)
// por outro da biblioteca, na mesma posição, dia e bi-set.
//  - Mantém: séries, repetições, intervalos e tipos de série (com as instruções da técnica).
//  - O que depende do movimento só passa se você marcar: carga sugerida, observação e orientações personalizadas.
//    Sem marcar, as orientações passam a ser as do novo exercício, e a carga e a observação saem.
//  - Grupamentos: recalculados pelo novo exercício.
// Histórico de cargas: os registros de treino guardam o exercício da biblioteca que foi feito; nada aqui toca neles.
// O exercício antigo mantém todo o histórico, e o novo começa o dele (ou mostra o que a aluna já fez com ele).
// A biblioteca e as outras fichas não mudam.
export default function SubstituirExercicio({ it, biblioteca, cats = [], onFechar, onFeito }) {
  const [busca, setBusca] = useState('')
  const [novo, setNovo] = useState(null)
  const [manter, setManter] = useState({ carga: false, observacao: false, orientacoes: false })
  const [salvando, setSalvando] = useState(false)
  const [msg, setMsg] = useState('')
  const campo = useRef(null)
  useEffect(() => { campo.current?.focus() }, [])
  useEffect(() => {
    const f = e => { if (e.key === 'Escape') onFechar() }
    document.addEventListener('keydown', f)
    return () => document.removeEventListener('keydown', f)
  }, [onFechar])

  const nomeAntigo = it.exercicios?.nome || 'exercício'
  const blocos = it.blocos || []
  const cargas = blocos.filter(b => b.carga)
  const orientDaBib = (it.exercicios?.orientacoes || '').trim()
  const orientPropria = (it.orientacoes || '').trim()
  const orientPersonalizada = !!orientPropria && orientPropria !== orientDaBib
  const obs = (it.observacao || '').trim()

  const norm = t => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const achados = biblioteca.filter(e => e.id !== it.exercicio_id && (!busca.trim() || norm(`${e.nome} ${e.grupo_muscular || ''}`).includes(norm(busca.trim())))).slice(0, 60)

  async function aplicar() {
    setSalvando(true); setMsg('')
    const campos = {
      exercicio_id: novo.id,
      orientacoes: manter.orientacoes && orientPersonalizada ? it.orientacoes : (novo.orientacoes || ''),
      observacao: manter.observacao && obs ? it.observacao : null,
      grupo_principal: principalAutomatico(lerGrupos(novo.grupo_muscular)),
      grupos_secundarios: null,
    }
    const r = await supabase.from('treino_exercicios').update(campos).eq('id', it.id)
    if (r.error) { setSalvando(false); return setMsg(mensagemErro(r.error)) }
    if (cargas.length && !manter.carga) {
      const r2 = await supabase.from('treino_exercicio_series').update({ carga: null }).eq('treino_exercicio_id', it.id)
      if (r2.error) { setSalvando(false); return setMsg(`O exercício foi trocado, mas a carga sugerida não foi removida: ${mensagemErro(r2.error)}`) }
    }
    setSalvando(false)
    onFeito(`${nomeAntigo} foi substituído por ${novo.nome}. O histórico de cargas de ${nomeAntigo} continua guardado; ${novo.nome} tem histórico próprio.`)
  }

  return (
    <div className="subst-fundo" onClick={e => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="subst card" role="dialog" aria-modal="true" aria-labelledby="t-subst">
        <div className="subst-cab">
          <h3 id="t-subst">Substituir {nomeAntigo}</h3>
          <button type="button" className="mini icone" onClick={onFechar} aria-label="Fechar"><Icone nome="x" tam={16} /></button>
        </div>
        {!novo ? (
          <>
            <p className="muted pequeno">Escolha o exercício que entra no lugar. Ele fica na mesma posição, só nesta ficha.</p>
            <label className="busca subst-busca">
              <Icone nome="busca" tam={18} />
              <input ref={campo} type="search" placeholder="Buscar na biblioteca" aria-label="Buscar exercício substituto" value={busca} onChange={e => setBusca(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && achados[0]) setNovo(achados[0]) }} />
            </label>
            <div className="subst-lista" role="listbox" aria-label="Exercícios da biblioteca">
              {achados.map(e => (
                <button key={e.id} type="button" role="option" aria-selected="false" onClick={() => setNovo(e)}>
                  <strong>{e.nome}</strong>{e.grupo_muscular && <span className="muted pequeno">{e.grupo_muscular}</span>}
                </button>
              ))}
              {achados.length === 0 && <p className="muted">Nada encontrado. Cadastre o exercício em Biblioteca › Exercícios.</p>}
            </div>
          </>
        ) : (
          <>
            <div className="subst-troca">
              <span className="antigo">{nomeAntigo}</span><Icone nome="voltar" tam={18} className="seta" /><strong>{novo.nome}</strong>
            </div>
            <div className="subst-resumo">
              <h4>Mantido</h4>
              <p>{blocos.length ? [...blocos].sort((a, b) => a.ordem - b.ordem).map(b => `${(cats.find(c => c.id === b.categoria_id) || {}).nome || 'Principal'} ${b.series}×${b.repeticoes || '–'}`).join(', ') : `${it.series}×${it.repeticoes}`}, intervalos e tipos de série (com as instruções da técnica)</p>
              <p>Posição na ficha{it.biset_grupo ? ' e o bi-set' : ''}</p>
              <h4>Passa a ser do novo exercício</h4>
              <p>Orientações de execução{novo.orientacoes ? '' : ' (o novo exercício não tem orientações na biblioteca: ficam em branco)'} e grupamentos</p>
              {(cargas.length > 0 || obs || orientPersonalizada) && (
                <>
                  <h4>Dependem do movimento: marque só o que ainda vale</h4>
                  {cargas.length > 0 && (
                    <label className="chk-linha"><input type="checkbox" checked={manter.carga} onChange={e => setManter({ ...manter, carga: e.target.checked })} />
                      Manter a carga sugerida ({cargas.map(b => b.carga).join(', ')})</label>
                  )}
                  {obs && (
                    <label className="chk-linha"><input type="checkbox" checked={manter.observacao} onChange={e => setManter({ ...manter, observacao: e.target.checked })} />
                      Manter a observação: “{obs}”</label>
                  )}
                  {orientPersonalizada && (
                    <label className="chk-linha"><input type="checkbox" checked={manter.orientacoes} onChange={e => setManter({ ...manter, orientacoes: e.target.checked })} />
                      Manter as orientações personalizadas: “{orientPropria.length > 120 ? orientPropria.slice(0, 120) + '…' : orientPropria}”</label>
                  )}
                </>
              )}
              <p className="muted pequeno subst-hist"><Icone nome="grafico" tam={16} /> O histórico de cargas de {nomeAntigo} não é transferido: continua guardado como está. {novo.nome} começa um histórico próprio.</p>
            </div>
            {msg && <p className="erro">{msg}</p>}
            <div className="row wrap">
              <button type="button" className="btn" onClick={aplicar} disabled={salvando} aria-busy={salvando}>{salvando ? 'Substituindo…' : 'Substituir'}</button>
              <button type="button" className="btn sec" onClick={() => setNovo(null)} disabled={salvando}>Escolher outro</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
