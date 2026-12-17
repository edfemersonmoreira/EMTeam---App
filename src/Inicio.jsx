import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Icone from './Icone'
import { situacaoFicha, fmtDia } from './feedbackUtil'
import { avisosPlanos, nomePlano, resumoPagamento, fmtDataPlano, AVISO_DIAS } from './planoUtil'
import './painel.css'
import {
  agruparConcluidos, ehNovo, marcarVistos, lembretesFichas, resumoAlunas, rotuloQuando, primeiroNome, plural, fmtData, fichasSemValidade,
  JANELA_CONCLUIDOS_DIAS,
} from './painelUtil'

const CHAVE_VISTOS = 'emteam-admin-vistos'
const lerVistos = () => { try { return JSON.parse(localStorage.getItem(CHAVE_VISTOS) || '{}') || {} } catch { return {} } }
const gravarVistos = v => { try { localStorage.setItem(CHAVE_VISTOS, JSON.stringify(v)) } catch { /* sem armazenamento: vale só nesta sessão */ } }
const iniciais = n => (n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase()
const LIMITE = 6

// Antes de a coluna validade_em existir no banco, a consulta cai para o formato antigo (as fichas usam o prazo padrão de 5 semanas).
export async function buscarFichasAtivas() {
  const r = await supabase.from('fichas').select('id, aluna_id, nome, criado_em, validade_em, questionario_liberado_em').eq('ativa', true)
  if (!r.error) return r
  return supabase.from('fichas').select('id, aluna_id, nome, criado_em').eq('ativa', true)
}

function Foto({ nome, url }) {
  return (
    <span className="mini-avatar" aria-hidden="true">
      {url ? <img src={url} alt="" /> : iniciais(nome)}
    </span>
  )
}

// Tela inicial do administrador: notificações e pendências reais + acesso rápido às áreas.
// Busca rápida: digite o nome e abra a página da aluna (Enter abre a primeira). Atalho: "/".
function BuscaAluna({ alunas, onAbrir, onNova }) {
  const [t, setT] = useState('')
  const campo = useRef(null)
  useEffect(() => {
    const f = e => { if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName || '')) { e.preventDefault(); campo.current?.focus() } }
    document.addEventListener('keydown', f)
    return () => document.removeEventListener('keydown', f)
  }, [])
  const termo = t.trim().toLowerCase()
  const achadas = termo ? alunas.filter(a => a.nome.toLowerCase().includes(termo)).slice(0, 6) : []
  return (
    <div className="painel-busca">
      <label className="busca">
        <Icone nome="busca" tam={18} />
        <input ref={campo} type="search" placeholder="Buscar aluna ( / )" aria-label="Buscar aluna" value={t} onChange={e => setT(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && achadas[0]) onAbrir(achadas[0]); if (e.key === 'Escape') setT('') }} />
      </label>
      <button className="btn sm" onClick={onNova}><Icone nome="users" tam={18} />Todas as alunas</button>
      {termo && (
        <div className="painel-busca-res" role="listbox" aria-label="Alunas encontradas">
          {achadas.length === 0 && <div className="muted">Nenhuma aluna com esse nome.</div>}
          {achadas.map(a => (
            <button key={a.id} type="button" role="option" aria-selected="false" onClick={() => onAbrir(a)}>
              <Foto nome={a.nome} url={a.avatar_url} /><span className="grow">{a.nome}</span>{!a.ativa && <em className="muted">inativa</em>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function Inicio({ perfil, irPara, abrirAluna }) {
  const [dados, setDados] = useState(null)
  const [erros, setErros] = useState([])
  const [vistos, setVistos] = useState(lerVistos)
  const [todas, setTodas] = useState(false)

  const carregar = useCallback(async () => {
    const desde = new Date(Date.now() - JANELA_CONCLUIDOS_DIAS * 86400000).toISOString()
    const [p, s, a, f, ex, m, al] = await Promise.all([
      supabase.from('profiles').select('id, nome, ativa, avatar_url').eq('papel', 'aluna').order('nome'),
      supabase.from('sessoes').select('id, aluna_id, treino_nome, finalizada_em, cansaco, observacao, retroativo')
        .not('finalizada_em', 'is', null).gte('finalizada_em', desde).order('finalizada_em', { ascending: false }).limit(200),
      supabase.from('aerobico_registros').select('id, aluna_id, modalidade, finalizada_em, duracao_seg, pse')
        .eq('status', 'finalizada').not('finalizada_em', 'is', null).gte('finalizada_em', desde).order('finalizada_em', { ascending: false }).limit(200),
      buscarFichasAtivas(),
      supabase.from('exercicios').select('id, ativo'),
      supabase.from('modelos').select('id', { count: 'exact', head: true }),
      supabase.from('alongamentos').select('id, ativo'),
    ])
    // Questionários: o que está aberto sem resposta (ou com correção liberada) e o que chegou nos últimos 7 dias
    const fb = await supabase.from('feedbacks').select('id, aluna_id, ficha_id, enviado_em, corrigido_em, correcao_liberada, liberacao_em')
    // Planos das alunas (somente admin): vencendo em até 7 dias ou vencidos sem renovação
    const pl = await supabase.from('planos_alunas').select('*')
    const falhas = []
    const ok = (r, rotulo) => { if (r.error) { falhas.push(`${rotulo}: ${mensagemErro(r.error)}`); return [] } return r.data || [] }
    const alunas = ok(p, 'alunas')
    const nomes = Object.fromEntries(alunas.map(x => [x.id, x]))
    const exercicios = ok(ex, 'exercícios')
    const along = ok(al, 'alongamentos')
    setErros(falhas)
    const fichasAtivas = f.error ? [] : (f.data || [])
    const quest = []
    if (!fb.error) {
      const ativas = alunas.filter(x => x.ativa)
      ativas.forEach(al => {
        const ficha = fichasAtivas.find(x => x.aluna_id === al.id) || null
        // resposta mais recente da ficha (há uma por rodada) e situação considerando todas
        const resp = ficha ? (fb.data || []).filter(x => x.ficha_id === ficha.id).sort((a, b) => new Date(b.corrigido_em || b.enviado_em) - new Date(a.corrigido_em || a.enviado_em))[0] || null : null
        const st = situacaoFicha(ficha, fb.data || [])
        const recente = resp && new Date(resp.corrigido_em || resp.enviado_em) > new Date(Date.now() - 7 * 864e5)
        if (st.estado === 'aberto' || st.estado === 'correcao') quest.push({ aluna: al, tipo: 'pendente', st })
        else if (st.estado === 'enviado' && recente) quest.push({ aluna: al, tipo: 'respondido', quando: resp.corrigido_em || resp.enviado_em })
      })
    }
    setDados({
      quest, questOk: !fb.error,
      planos: pl.error ? [] : avisosPlanos(alunas, pl.data), planosOk: !pl.error && !p.error, temPlanos: !pl.error && (pl.data || []).length > 0,
      alunas,
      concluidos: agruparConcluidos(ok(s, 'treinos concluídos'), ok(a, 'aeróbicos concluídos'), nomes),
      lembretes: lembretesFichas(alunas, ok(f, 'fichas')),
      lembretesOk: !p.error && !f.error,
      semValidade: fichasSemValidade(alunas, ok(f, 'fichas')),
      concluidosOk: !p.error && !s.error,
      exercicios: ex.error ? null : { ativos: exercicios.filter(x => x.ativo).length, total: exercicios.length },
      modelos: m.error ? null : (m.count ?? 0),
      along: al.error ? null : { ativos: along.filter(x => x.ativo).length, total: along.length },
    })
  }, [])

  useEffect(() => {
    carregar()
    // Ao voltar para o app (ou para a aba), atualiza, para as notificações refletirem o que as alunas acabaram de fazer.
    const f = () => { if (document.visibilityState === 'visible') carregar() }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [carregar])

  const marcar = chaves => { const n = marcarVistos(dados.concluidos, vistos, chaves); setVistos(n); gravarVistos(n) }
  const abrir = item => { marcar([item.chave]); const al = (dados.alunas || []).find(x => x.id === item.alunaId) || { id: item.alunaId, nome: item.nome }; abrirAluna(item.tipo === 'aerobico' ? 'aerobico' : 'cargas', al) }

  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
  const novas = dados ? dados.concluidos.filter(i => ehNovo(i, vistos)).length : 0
  const pend = dados ? dados.lembretes.length : 0
  const res = dados ? resumoAlunas(dados.alunas) : null
  const lista = dados ? (todas ? dados.concluidos : dados.concluidos.slice(0, LIMITE)) : []

  return (
    <main className="painel">
      <div className="perfil">
        <span className="avatar sem-acao">{iniciais(perfil.nome)}</span>
        <div className="grow">
          <h2>Olá, {primeiroNome(perfil.nome)}</h2>
          <div className="muted">
            {hoje}{dados ? ` · ${plural(novas, 'notificação nova', 'notificações novas')}${pend ? ` · ${plural(pend, 'pendência', 'pendências')}` : ''}` : ''}
          </div>
        </div>
      </div>

      {erros.length > 0 && <p className="erro">Não foi possível carregar tudo: {erros.join(' · ')}</p>}

      {/* Busca rápida de aluna ( / ) */}
      {dados && <BuscaAluna alunas={dados.alunas} onAbrir={a => abrirAluna('treino', a)} onNova={() => irPara('alunas')} />}

      <div className="painel-colunas">
        <section className="painel-card" aria-labelledby="t-fichas">
          <div className="painel-cab">
            <h3 id="t-fichas"><Icone nome="modelos" tam={18} /> Fichas e pendências</h3>
          </div>
          <div className="muted pequeno">Fichas que vencem em até 7 dias e alunas sem ficha ativa</div>
          {!dados && <p className="painel-vazio">Carregando…</p>}
          {dados && !dados.lembretesOk && <p className="painel-vazio">Não foi possível carregar as fichas.</p>}
          {dados && dados.lembretesOk && dados.lembretes.length === 0 && (
            <div className="bloco calmo painel-ok"><h3>Tudo em dia</h3><p>Nenhuma ficha precisa de atualização agora.</p></div>
          )}
          {dados && dados.lembretes.map(l => (
            <button key={l.chave} className={'notif lembrete ' + l.nivel} onClick={() => abrirAluna('fichas', { id: l.alunaId, nome: l.nome })}>
              <Foto nome={l.nome} url={l.avatar} />
              <span className="notif-txt">
                <span className="notif-t"><strong>{l.nome}</strong></span>
                <span className="notif-d">
                  {l.nivel === 'sem-ficha' ? 'Sem ficha ativa'
                    : `${l.ficha} · ${l.restam < 0 ? 'venceu em' : 'vence em'} ${fmtData(l.vence)}`}
                </span>
              </span>
              <span className="notif-q">
                <em className={'pilula ' + l.nivel}>
                  {l.nivel === 'sem-ficha' ? 'Criar ficha' : l.nivel === 'vencida' ? 'Vencida' : l.restam === 0 ? 'Vence hoje' : l.restam === 1 ? 'Vence amanhã' : `Vence em ${l.restam} dias`}
                </em>
              </span>
            </button>
          ))}
          {dados && dados.lembretesOk && dados.semValidade > 0 && (
            <p className="muted pequeno painel-nota">
              {plural(dados.semValidade, 'ficha ativa está sem validade definida e não gera lembrete', 'fichas ativas estão sem validade definida e não geram lembrete')}. Defina na página da aluna › Fichas › Alterar validade.
            </p>
          )}
        </section>

        {dados && (dados.planos.length > 0 || !dados.planosOk) && (
          <section className="painel-card painel-planos" aria-labelledby="t-planos">
            <div className="painel-cab">
              <h3 id="t-planos"><Icone nome="calendario" tam={18} /> Planos perto do vencimento</h3>
            </div>
            <div className="muted pequeno">Planos que terminam em até {AVISO_DIAS} dias ou já venceram sem renovação</div>
            {!dados.planosOk && <p className="painel-vazio">Não foi possível carregar os planos.</p>}
            {dados.planos.map(({ aluna: a, plano: pl, situacao: st }) => (
              <button key={a.id} className="notif lembrete" onClick={() => abrirAluna('plano', a)}>
                <Foto nome={a.nome} url={a.avatar_url} />
                <span className="notif-txt">
                  <span className="notif-t"><strong>{a.nome}</strong></span>
                  <span className="notif-d">{nomePlano(pl)} · {st.estado === 'encerrado' ? 'venceu' : 'termina'} em {fmtDataPlano(pl.fim)} · {resumoPagamento(pl)}</span>
                </span>
                <span className="notif-q"><em className="pilula vence">{st.estado === 'encerrado' ? 'Vencido' : st.texto}</em></span>
              </button>
            ))}
          </section>
        )}

        <section className="painel-card" aria-labelledby="t-quest">
          <div className="painel-cab">
            <h3 id="t-quest"><Icone nome="questionario" tam={18} /> Questionários</h3>
            <button className="painel-link" onClick={() => irPara('questionarios')}>Ver todos</button>
          </div>
          <div className="muted pequeno">Pendentes e respondidos nos últimos 7 dias</div>
          {!dados && <p className="painel-vazio">Carregando…</p>}
          {dados && !dados.questOk && <p className="painel-vazio">Não foi possível carregar os questionários.</p>}
          {dados && dados.questOk && dados.quest.length === 0 && <p className="painel-vazio">Nenhum questionário pendente ou recente.</p>}
          {dados && dados.quest.map(q => (
            <button key={q.aluna.id} className="notif lembrete" onClick={() => abrirAluna('questionarios', q.aluna)}>
              <Foto nome={q.aluna.nome} url={q.aluna.avatar_url} />
              <span className="notif-txt">
                <span className="notif-t"><strong>{q.aluna.nome}</strong></span>
                <span className="notif-d">{q.tipo === 'respondido' ? `Respondeu em ${new Date(q.quando).toLocaleDateString('pt-BR')}` : q.st.estado === 'correcao' ? 'Correção liberada' : q.st.manual ? `Enviado por você em ${new Date(q.st.liberadoEm).toLocaleDateString('pt-BR')}` : q.st.atrasado ? `Período terminou em ${fmtDia(q.st.periodo.fim)}` : `Aberto até ${fmtDia(q.st.periodo.fim)}`}</span>
              </span>
              <span className="notif-q"><em className={'pilula ' + (q.tipo === 'respondido' ? '' : 'vence')}>{q.tipo === 'respondido' ? 'Respondido' : 'Pendente'}</em></span>
            </button>
          ))}
        </section>

        <section className="bloco painel-notif" aria-labelledby="t-concl">
          <div className="painel-cab">
            <h3 id="t-concl"><Icone nome="sino" tam={18} /> Treinos concluídos</h3>
            {novas > 0 && <button className="painel-link" onClick={() => marcar(null)}>Marcar como vistas</button>}
          </div>
          <div className="data">Últimos {JANELA_CONCLUIDOS_DIAS} dias{novas > 0 ? ` · ${plural(novas, 'nova', 'novas')}` : ''}</div>
          {!dados && <p className="painel-vazio">Carregando…</p>}
          {dados && !dados.concluidosOk && <p className="painel-vazio">Não foi possível carregar as notificações.</p>}
          {dados && dados.concluidosOk && dados.concluidos.length === 0 && <p className="painel-vazio">Nenhum treino concluído nos últimos {JANELA_CONCLUIDOS_DIAS} dias.</p>}
          {lista.map(i => {
            const novo = ehNovo(i, vistos)
            return (
              <button key={i.chave} className={'notif' + (novo ? ' nova' : '')} onClick={() => abrir(i)}>
                <Foto nome={i.nome} url={i.avatar} />
                <span className="notif-txt">
                  <span className="notif-t"><strong>{primeiroNome(i.nome)}</strong>{' '}
                    {i.tipo === 'aerobico' ? 'concluiu o aeróbico' : i.n > 1 ? `concluiu ${i.n} treinos` : 'concluiu o treino'}</span>
                  <span className="notif-d">{i.detalhes.join(' · ')}{i.cansaco ? ` · cansaço ${i.cansaco}/5` : ''}</span>
                  {i.observacoes && i.observacoes.map((o, k) => <span key={k} className="notif-obs"><Icone nome="conversa" tam={14} />"{o}"</span>)}
                </span>
                <span className="notif-q">{novo && <em className="pilula">Novo</em>}{rotuloQuando(i.quando)}</span>
              </button>
            )
          })}
          {dados && dados.concluidos.length > LIMITE && (
            <button className="painel-link mais" onClick={() => setTodas(!todas)}>{todas ? 'Mostrar menos' : `Mostrar todas (${dados.concluidos.length})`}</button>
          )}
        </section>
      </div>
    </main>
  )
}
