// Barra deslizante de 1 a 5, padrão único das avaliações (desafio, recuperação e exercícios).
// valor null = ainda não avaliado: a barra fica apagada com "Arraste para avaliar" até o primeiro toque.
// A nota escolhida aparece grande ao lado e acompanha o arraste; os extremos ficam descritos embaixo.
export default function EscalaDeslizante({ valor, onChange, min, max, rotulo, compacta = false }) {
  const vazio = valor == null
  const v = vazio ? 3 : valor
  const definir = e => { const n = Number(e.target.value); if (n !== valor) onChange(n) }
  return (
    <div className={'escala-d' + (vazio ? ' vazia' : '') + (compacta ? ' compacta' : '')} style={{ '--f': (v - 1) / 4 }}>
      <div className="ed-linha">
        <input type="range" min="1" max="5" step="1" value={v} aria-label={rotulo}
          aria-valuetext={vazio ? 'Ainda não avaliado' : `${v} de 5`}
          onChange={definir} onPointerUp={definir} onKeyUp={definir} onTouchEnd={definir} />
        <output className="ed-nota" aria-hidden="true">{vazio ? '–' : v}</output>
      </div>
      <div className="ed-marcas" aria-hidden="true">{[1, 2, 3, 4, 5].map(n => <span key={n} className={!vazio && n === v ? 'on' : ''}>{n}</span>)}</div>
      <div className="ed-extremos"><span>1 · {min}</span><span>5 · {max}</span></div>
      {vazio && <p className="ed-dica">Arraste para avaliar</p>}
    </div>
  )
}
