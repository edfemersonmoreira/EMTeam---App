import { useState } from 'react'
import { PaginaAlunaCtx } from './Cabecalho'
import Exercicios from './Exercicios'
import Modelos from './Modelos'
import Alongamentos from './Alongamentos'
import './alunaPagina.css'

// Biblioteca: exercícios, modelos de treino e alongamentos num só lugar do menu, em abas.
// As telas são as mesmas de antes; o cabeçalho delas fica compacto aqui dentro.
export const ABAS_BIBLIOTECA = [['exercicios', 'Exercícios'], ['modelos', 'Modelos de treino'], ['alongamentos', 'Alongamentos']]

export default function Biblioteca({ aba = 'exercicios', onAba }) {
  const [atual, setAtual] = useState(aba)
  const ir = a => { setAtual(a); onAba && onAba(a) }
  return (
    <div className="pag-aluna">
      <div>
        <h2 className="pag-titulo">Biblioteca</h2>
        <p className="muted pag-sub">Exercícios, modelos de treino e alongamentos usados nas fichas.</p>
      </div>
      <nav className="pa-abas" role="tablist" aria-label="Áreas da biblioteca">
        {ABAS_BIBLIOTECA.map(([id, rot]) => (
          <button key={id} role="tab" aria-selected={atual === id} className={atual === id ? 'on' : ''} onClick={() => ir(id)}>{rot}</button>
        ))}
      </nav>
      <PaginaAlunaCtx.Provider value={{ nome: '' }}>
        <div className="pa-conteudo" key={atual}>
          {atual === 'exercicios' && <Exercicios />}
          {atual === 'modelos' && <Modelos />}
          {atual === 'alongamentos' && <Alongamentos />}
        </div>
      </PaginaAlunaCtx.Provider>
    </div>
  )
}
