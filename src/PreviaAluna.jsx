import { useEffect, useState } from 'react'
import { CabecalhoPagina } from './Cabecalho'
import Voltar from './Voltar'
import './previa.css'

// "Visualizar como aluna" (admin): abre o próprio app, no modo da aluna, dentro de uma moldura.
// É a mesma interface que a aluna usa (não uma cópia): a moldura carrega o app com ?visualizar=<id>,
// e lá dentro toda gravação é bloqueada (ver supabase.js). Como a moldura tem a largura escolhida,
// o layout responde como num celular, tablet ou computador de verdade.
const TAMANHOS = [
  ['celular', 'Celular', 390, 780],
  ['tablet', 'Tablet', 768, 900],
  ['computador', 'Computador', null, 820],
]

export default function PreviaAluna({ aluna, trilha, onFechar, aviso }) {
  const [tam, setTam] = useState('celular')
  const [, larg, alt] = TAMANHOS.find(t => t[0] === tam).slice(1)
  const src = `${window.location.pathname}?visualizar=${encodeURIComponent(aluna.id)}`

  // O botão "Sair" de dentro da moldura avisa esta tela
  useEffect(() => {
    const ouvir = e => { if (e.origin === window.location.origin && e.data && e.data.tipo === 'emteam-sair-visualizacao') onFechar() }
    window.addEventListener('message', ouvir)
    return () => window.removeEventListener('message', ouvir)
  }, [onFechar])

  return (
    <>
      {trilha
        ? <CabecalhoPagina trilha={[...trilha, { rotulo: 'Visualizar como aluna' }]} titulo={`Visualizar como ${aluna.nome}`}
            subtitulo="É a tela real da aluna, com os dados dela. Nada do que você tocar aqui é salvo." />
        : <Voltar onClick={onFechar} />}
      <div className="previa-barra">
        <div className="chips" role="tablist" aria-label="Tamanho da tela">
          {TAMANHOS.map(([id, rot]) => (
            <button key={id} role="tab" aria-selected={tam === id} className={tam === id ? 'on' : ''} onClick={() => setTam(id)}>{rot}</button>
          ))}
        </div>
        <button className="btn sec sm" onClick={onFechar}>Sair da visualização</button>
      </div>
      {aviso && <p className="muted pequeno previa-aviso">{aviso}</p>}
      <div className={'previa-palco ' + tam}>
        <iframe title={`App de ${aluna.nome}`} src={src} className="previa-moldura"
          style={{ width: larg ? `${larg}px` : '100%', height: `${alt}px` }} />
      </div>
    </>
  )
}
