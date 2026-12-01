import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Icone from './Icone'
import Etiqueta from './Etiqueta'
import { CabecalhoPagina } from './Cabecalho'
import { planoVigente, situacaoPlano, nomePlano, resumoPagamento, fmtDataPlano, AVISO_DIAS } from './planoUtil'
import './planos.css'

// Planos de todas as alunas (somente admin): situação do plano vigente de cada uma, com busca e filtros.
// Tocar numa aluna abre a aba Plano dela (cadastro, renovação, histórico).
const iniciais = n => (n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase()
const TIPO_SIT = { ativo: 'sucesso', vence: 'destaque', encerrado: 'destaque', futuro: 'neutra', cancelado: 'neutra', sem: 'neutra' }
const ORDEM = { vence: 0, encerrado: 1, ativo: 2, futuro: 3, sem: 4 }

export default function Planos({ onAbrir }) {
  const [dados, setDados] = useState(null)
  const [msg, setMsg] = useState('')
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState('todas')

  useEffect(() => {
    ;(async () => {
      const [a, p] = await Promise.all([
        supabase.from('profiles').select('id, nome, ativa, avatar_url').eq('papel', 'aluna').order('nome'),
        supabase.from('planos_alunas').select('*'),
      ])
      if (a.error || p.error) return setMsg(mensagemErro(a.error || p.error))
      setDados({ alunas: a.data || [], planos: p.data || [] })
    })()
  }, [])

  if (msg) return <p className="erro">{msg}</p>
  if (!dados) return <p className="muted">Carregando…</p>

  const linhas = dados.alunas.map(al => {
    const plano = planoVigente(dados.planos.filter(x => x.aluna_id === al.id))
    const sit = plano ? situacaoPlano(plano) : { estado: 'sem', texto: 'Sem plano cadastrado' }
    return { al, plano, sit, total: dados.planos.filter(x => x.aluna_id === al.id).length }
  }).sort((x, y) => (ORDEM[x.sit.estado] - ORDEM[y.sit.estado]) || ((x.sit.dias ?? 0) - (y.sit.dias ?? 0)) || x.al.nome.localeCompare(y.al.nome))

  const ativas = linhas.filter(l => l.al.ativa)
  const FILTROS = [
    ['todas', 'Todas', l => l.al.ativa],
    ['vence', 'Vencendo', l => l.al.ativa && l.sit.estado === 'vence'],
    ['encerrado', 'Vencidos', l => l.al.ativa && l.sit.estado === 'encerrado'],
    ['ativo', 'Em dia', l => l.al.ativa && (l.sit.estado === 'ativo' || l.sit.estado === 'futuro')],
    ['sem', 'Sem plano', l => l.al.ativa && l.sit.estado === 'sem'],
    ['inativas', 'Inativas', l => !l.al.ativa],
  ]
  const regra = (FILTROS.find(f => f[0] === filtro) || FILTROS[0])[2]
  const termo = busca.trim().toLowerCase()
  const visiveis = linhas.filter(regra).filter(l => !termo || l.al.nome.toLowerCase().includes(termo))
  const nAviso = ativas.filter(l => l.sit.estado === 'vence' || l.sit.estado === 'encerrado').length

  return (
    <>
      <CabecalhoPagina trilha={[{ rotulo: 'Planos' }]} titulo="Planos das alunas"
        subtitulo={nAviso ? `${nAviso} ${nAviso === 1 ? 'plano precisa' : 'planos precisam'} de atenção (vencendo em até ${AVISO_DIAS} dias ou vencido)` : 'Nenhum plano vencendo nos próximos dias.'} />
      <div className="ferramentas">
        <label className="busca">
          <Icone nome="busca" tam={18} />
          <input type="search" placeholder="Buscar aluna" aria-label="Buscar aluna nos planos" value={busca} onChange={e => setBusca(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && visiveis.length === 1) onAbrir(visiveis[0].al) }} />
        </label>
        <div className="faixa-chips" role="group" aria-label="Filtrar planos">
          {FILTROS.map(([id, rot, f]) => (
            <button key={id} type="button" className={'chip' + (filtro === id ? ' on' : '')} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{rot} <em>{linhas.filter(f).length}</em></button>
          ))}
        </div>
      </div>
      {visiveis.length === 0 && <p className="lista-vazia">Nenhuma aluna nesta lista.</p>}
      <div className="pl-geral">
        {visiveis.map(({ al, plano, sit, total }) => (
          <button key={al.id} type="button" className={'pl-linha ' + sit.estado} onClick={() => onAbrir(al)} aria-label={`Plano de ${al.nome}`}>
            {al.avatar_url ? <img className="pl-foto" src={al.avatar_url} alt="" /> : <span className="pl-foto">{iniciais(al.nome)}</span>}
            <span className="pl-txt">
              <strong>{al.nome}</strong>
              <span className="muted pequeno">
                {plano ? `${nomePlano(plano)} · ${fmtDataPlano(plano.inicio)} a ${fmtDataPlano(plano.fim)}` : 'Toque para cadastrar o plano'}
                {total > 1 ? ` · ${total} registros` : ''}
              </span>
              {plano && <span className="muted pequeno pl-pag">{resumoPagamento(plano)}</span>}
            </span>
            <span className="pl-sit"><Etiqueta tipo={TIPO_SIT[sit.estado]}>{sit.estado === 'encerrado' ? 'Vencido' : sit.texto}</Etiqueta></span>
            <Icone nome="chevron" tam={16} />
          </button>
        ))}
      </div>
    </>
  )
}
