import Icone from './Icone'

// Menu fixo do administrador. No computador (960 px ou mais) é uma barra lateral; em telas menores,
// uma barra fixa na parte de baixo, com todas as áreas a um toque. Leva a qualquer área com um clique.
export const AREAS_ADMIN = [
  ['inicio', 'Início', 'inicio'],
  ['alunas', 'Alunas', 'users'],
  ['biblioteca', 'Biblioteca', 'dumbbell'],
  ['questionarios', 'Questionários', 'questionario'],
  ['planos', 'Planos', 'calendario'],
  ['configuracoes', 'Configurações', 'menu'],
]
const CURTO = { questionarios: 'Questões', configuracoes: 'Ajustes' }

export default function NavAdmin({ aba, irPara, contagens = {} }) {
  return (
    <nav className="nav-admin" aria-label="Áreas do administrador">
      {AREAS_ADMIN.map(([id, rotulo, icone]) => (
        <button key={id} type="button" className={aba === id ? 'on' : ''} aria-current={aba === id ? 'page' : undefined} onClick={() => irPara(id)}
          aria-label={contagens[id] ? `${rotulo}, ${contagens[id]} ${id === 'planos' ? (contagens[id] === 1 ? 'plano vencendo' : 'planos vencendo') : 'pendentes'}` : rotulo}>
          <span className="nav-ico"><Icone nome={icone} tam={20} />{contagens[id] > 0 && <em className="nav-num">{contagens[id]}</em>}</span>
          <span className="nav-rot">{rotulo}</span>
          <span className="nav-rot-curto">{CURTO[id] || rotulo}</span>
        </button>
      ))}
    </nav>
  )
}
