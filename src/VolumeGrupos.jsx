import { useState } from 'react'
import { juntarGrupos, lerGrupos } from './grupos'
import { volumePorGrupo, volumeDaFicha, opcoesDeGrupo, tocarGrupo } from './volumeUtil'

// Classificação muscular de UM exercício dentro de um treino ou modelo, por botões (um por grupamento da biblioteca).
// 1º toque = principal, toques seguintes = secundários. Tocar num secundário o torna principal; tocar no principal o tira.
//   doLivro       exercicios.grupo_muscular (biblioteca; nunca é alterado aqui)
//   principal     grupo_principal desta prescrição (ou nulo)
//   secundarios   grupos_secundarios desta prescrição (texto separado por vírgula, ou nulo)
//   salvar({ grupo_principal, grupos_secundarios }) grava na prescrição e devolve a mensagem de erro ('' se deu certo)
export function GruposPrescricao({ doLivro, principal, secundarios, nome, salvar }) {
  const [p, setP] = useState(principal || '')
  const [sec, setSec] = useState(lerGrupos(secundarios))
  const opcoes = opcoesDeGrupo(doLivro, p, sec.join(', '))

  async function tocar(g) {
    const antes = { p, sec }
    const novo = tocarGrupo({ principal: p, secundarios: sec }, g)
    setP(novo.principal); setSec(novo.secundarios)
    const erro = await salvar({ grupo_principal: novo.principal || null, grupos_secundarios: juntarGrupos(novo.secundarios) })
    if (erro) { setP(antes.p); setSec(antes.sec) }   // volta ao que estava salvo
  }

  if (opcoes.length === 0) {
    return <p className="gp-vazio muted pequeno">Sem grupamentos cadastrados na biblioteca para este exercício.</p>
  }
  const estado = g => (g === p ? 'principal' : sec.includes(g) ? 'secundario' : '')
  return (
    <div className="gp" role="group" aria-label={`Grupamentos de ${nome} neste treino`}>
      <span className="rot">Grupamentos{opcoes.length > 1 && <span className="gp-dica"> · 1º toque: principal · 2º: secundário</span>}</span>
      <div className="gp-chips">
        {opcoes.map(g => {
          const e = estado(g)
          return (
            <button key={g} type="button" className={'gp-chip' + (e ? ' ' + e : '')} aria-pressed={!!e}
              aria-label={`${g}${e === 'principal' ? ', principal' : e === 'secundario' ? ', secundário' : ''}`}
              title={e === 'principal' ? 'Principal. Toque para tirar.' : e === 'secundario' ? 'Secundário. Toque para tornar principal.' : 'Toque para selecionar'}
              onClick={() => tocar(g)}>
              {e && <span className="gp-marca" aria-hidden="true">{e === 'principal' ? 'P' : 'S'}</span>}
              {g}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// Painel compacto com o volume do dia: séries principais por grupamento principal, secundários à parte.
// Frase curta para a faixa recolhida do celular: "Quadríceps 7 · Glúteos 3" (os três maiores)
export function resumoVolume(itens, cats) {
  const principalIds = new Set((cats || []).filter(c => c.principal).map(c => c.id))
  const V = volumePorGrupo(itens, principalIds)
  if (!V.grupos.length) return V.total ? `${V.total} séries sem grupamento principal` : 'Sem séries principais'
  return V.grupos.slice(0, 3).map(g => `${g.grupo} ${g.series}`).join(' · ') + (V.grupos.length > 3 ? ' · …' : '')
}

// estatico: fica no lugar (coluna lateral do editor), sem flutuar por cima dos exercícios
export function PainelVolume({ itens, cats, titulo = 'Séries principais por grupamento', ficha = false, treinos, estatico = false }) {
  const principalIds = new Set((cats || []).filter(c => c.principal).map(c => c.id))
  const V = ficha ? volumeDaFicha(treinos, principalIds) : volumePorGrupo(itens, principalIds)
  const maior = Math.max(1, ...V.grupos.map(g => g.series))
  if (!ficha && (!itens || itens.length === 0)) return null
  if (ficha && V.total === 0 && !estatico) return null
  return (
    <section className={'painel-volume' + (ficha ? ' pv-ficha' : '') + (estatico ? ' pv-estatico' : '')} aria-label={ficha ? 'Volume por grupamento da ficha completa' : 'Volume por grupamento neste treino'}>
      <div className="pv-cab">
        <strong>{titulo}</strong>
        <span className="muted pequeno">{V.total} no total</span>
      </div>
      {V.grupos.length > 0 ? (
        <ul className="pv-lista">
          {V.grupos.map(g => (
            <li key={g.grupo}><span className="pv-nome">{g.grupo}</span>
              {estatico && <span className="pv-barra" aria-hidden="true"><span style={{ width: `${Math.round(100 * g.series / maior)}%` }} /></span>}
              <span className="pv-num">{g.series}</span></li>
          ))}
        </ul>
      ) : <p className="muted pequeno pv-nada">Defina o grupamento principal de cada exercício para ver a distribuição.</p>}
      {V.semPrincipal.series > 0 && (
        <p className="pv-aviso pequeno">
          {V.semPrincipal.series} {V.semPrincipal.series === 1 ? 'série' : 'séries'} sem grupamento principal definido
          ({V.semPrincipal.exercicios} {V.semPrincipal.exercicios === 1 ? 'exercício' : 'exercícios'})
        </p>
      )}
      {V.secundarios.length > 0 && (
        <p className="pv-sec pequeno">
          <span className="muted">Secundários: </span>
          {V.secundarios.map((s, i) => (
            <span key={s.grupo} className="sem-quebra">{s.grupo} <span className="muted">({s.exercicios} {s.exercicios === 1 ? 'exercício' : 'exercícios'})</span>{i < V.secundarios.length - 1 ? ', ' : ''}</span>
          ))}
        </p>
      )}
    </section>
  )
}
