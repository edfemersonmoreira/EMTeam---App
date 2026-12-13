import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { mensagemErro } from './erros'
import Categorias from './Categorias'
import Icone from './Icone'
import Menu from './Menu'
import Voltar from './Voltar'
import { CabecalhoPagina } from './Cabecalho'
import CampoOrientacoes from './Orientacoes'
import { GruposPrescricao, PainelVolume, resumoVolume } from './VolumeGrupos'
import Etiqueta from './Etiqueta'
import { unidades, moverUnidade, podeFazerBiset, novoGrupo } from './bisetUtil'
import { useDialogo } from './Dialogo'
import { useSalvamento, StatusSalvo } from './Salvamento'
import { inserirExercicios, linhasDoModelo } from './prescricao'
import { aquecimentoPrimeiro, descreverBlocos } from './seriesUtil'
import { lerGrupos } from './grupos'
import PreviaAluna from './PreviaAluna'
import SubstituirExercicio from './SubstituirExercicio'
import './editor.css'
import './treinoBloco.css'

const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

const DIAS = [['Seg', 1, 'Segunda'], ['Ter', 2, 'Terça'], ['Qua', 3, 'Quarta'], ['Qui', 4, 'Quinta'], ['Sex', 5, 'Sexta'], ['Sáb', 6, 'Sábado'], ['Dom', 0, 'Domingo']]

// Lê linhas como: "Agachamento livre 3x10-12 60s com pausa no fundo"
export function parseLinhas(texto, biblioteca) {
  return texto.split('\n').map(l => l.trim()).filter(Boolean).map(linha => {
    const m = linha.match(/(\d+)\s*[xX×]\s*(\S+)/)
    if (!m) return { linha, erro: 'não achei séries x repetições (ex.: 3x12)' }
    const nomeTxt = linha.slice(0, m.index)
      .replace(/^\s*(?:[-–—•]|\d+[.)])\s*/, '')
      .replace(/[\s\-–—:;|,.]+$/, '')
    if (!nomeTxt) return { linha, erro: 'faltou o nome do exercício' }
    const resto = linha.slice(m.index + m[0].length)
    const d = resto.match(/(\d+)\s*(min|seg|s|m)\b/i)
    const descanso = d ? parseInt(d[1], 10) * (/^m/i.test(d[2]) ? 60 : 1) : null
    const obs = (d ? resto.replace(d[0], '') : resto).replace(/^[\s\-–—:;|,.]+|[\s\-–—:;|,.]+$/g, '')
    const alvo = norm(nomeTxt)
    let ex = biblioteca.find(e => norm(e.nome) === alvo)
    if (!ex && alvo.length >= 3) {
      const c = biblioteca.filter(e => norm(e.nome).includes(alvo))
      if (c.length === 1) ex = c[0]
    }
    if (!ex) return { linha, erro: `"${nomeTxt}" não está na biblioteca` }
    return {
      linha, ex,
      item: {
        exercicio_id: ex.id,
        series: parseInt(m[1], 10),
        repeticoes: m[2].replace(/[,;.]+$/, ''),
        descanso_seg: descanso,
        observacao: obs || null,
      },
    }
  })
}

const blocosOrdenados = it => [...(it.blocos || [])].sort((a, b) => a.ordem - b.ordem)

// Um tipo de série (bloco) dentro de um exercício: categoria, séries, repetições, carga, descanso e instruções
// Serve para fichas e para modelos: quem usa decide onde salvar, pela função onSalvar (devolve mensagem de erro ou '').
export function Bloco({ b, i, total, cats, onSalvar, onMove, onRemove, onErro, onGerenciar }) {
  const [v, setV] = useState({
    categoria_id: b.categoria_id, series: b.series, repeticoes: b.repeticoes ?? '',
    carga: b.carga ?? '', descanso_seg: b.descanso_seg ?? '', observacao: b.observacao ?? '',
  })
  const cat = cats.find(c => c.id === v.categoria_id)
  const opcoes = cats.filter(c => c.ativa || c.id === v.categoria_id)

  const dados = x => ({
    categoria_id: x.categoria_id,
    series: parseInt(x.series, 10) || 1,
    repeticoes: x.repeticoes || null,
    carga: x.carga || null,
    descanso_seg: x.descanso_seg === '' ? null : parseInt(x.descanso_seg, 10),
    observacao: x.observacao || null,
  })
  const salvoJson = useRef(JSON.stringify(dados(v)))   // só grava quando algum valor mudou
  async function salvar(novo = {}) {
    const x = { ...v, ...novo }
    setV(x)
    const d = dados(x), json = JSON.stringify(d)
    if (json === salvoJson.current) return
    const erro = await onSalvar(d)
    if (!erro) salvoJson.current = json
    onErro(erro || '')
  }
  const set = c => e => setV({ ...v, [c]: e.target.value })
  const { confirmar } = useDialogo()
  // Ao escolher uma técnica com texto padrão (Dropset, Cluster Set, Rest Pause...), a instrução da série é preenchida.
  // Se a série já tiver instruções escritas, pergunta antes de substituir. Só esta série muda; o padrão continua igual.
  async function trocar(e) {
    const id = e.target.value
    if (id === '__gerenciar') return onGerenciar()
    const nova = cats.find(c => c.id === id)
    const padrao = nova && nova.orientacao_padrao ? nova.orientacao_padrao.trim() : ''
    const atual = (v.observacao || '').trim()
    let extra = {}
    if (padrao && atual !== padrao) {
      if (!atual) extra = { observacao: padrao }
      else if (await confirmar({ titulo: `Usar as instruções padrão de ${nova.nome}?`, texto: `Esta série já tem instruções escritas. O texto padrão substitui o atual só nesta série: "${padrao}"`, acao: 'Substituir', cancelar: 'Manter as minhas' })) extra = { observacao: padrao }
      if (extra.observacao) setComObs(true)
    }
    salvar({ categoria_id: id, ...extra })
  }

  // No computador, tudo numa linha: tipo · séries · reps · carga · descanso · ações. A instrução da série
  // aparece quando já tem texto ou quando a pessoa pede ("+ Instrução").
  const [comObs, setComObs] = useState(!!(b.observacao))
  const nomeCat = cat ? cat.nome : 'série'
  return (
    <div className="bloco-ed" style={{ '--cat': cat ? cat.cor : '#20B2AA' }}>
      <div className="bloco-linha">
        <label className="cat-sel">
          <span className="rot">Tipo de série</span>
          <span className="cat-sel-campo">
            <i className="cat-dot" />
            <select value={v.categoria_id} onChange={trocar}>
              {opcoes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              <option value="__gerenciar">Gerenciar categorias…</option>
            </select>
          </span>
        </label>
        <label className="campo-bloco"><span className="rot">Séries</span><input type="number" min="1" value={v.series} onChange={set('series')} onBlur={() => salvar()} /></label>
        <label className="campo-bloco"><span className="rot">Reps</span><input value={v.repeticoes} onChange={set('repeticoes')} onBlur={() => salvar()} /></label>
        <label className="campo-bloco"><span className="rot">Carga</span><input placeholder="opcional" value={v.carga} onChange={set('carga')} onBlur={() => salvar()} /></label>
        <label className="campo-bloco"><span className="rot">Descanso (s)</span><input type="number" min="0" value={v.descanso_seg} onChange={set('descanso_seg')} onBlur={() => salvar()} /></label>
        <div className="bloco-acoes">
          {!comObs && <button type="button" className="mini mais-obs" onClick={() => setComObs(true)}>+ Instrução</button>}
          <button className="mini icone" disabled={i === 0} onClick={() => onMove(i, -1)} aria-label={`Subir ${nomeCat}`} title="Subir"><Icone nome="cima" tam={16} /></button>
          <button className="mini icone" disabled={i === total - 1} onClick={() => onMove(i, 1)} aria-label={`Descer ${nomeCat}`} title="Descer"><Icone nome="baixo" tam={16} /></button>
          <button className="mini icone perigo" disabled={total <= 1} onClick={() => onRemove(b)} aria-label={`Remover ${nomeCat}`} title="Remover"><Icone nome="x" tam={16} /></button>
        </div>
      </div>
      {comObs && <input className="bloco-obs" placeholder="Instruções desta série (opcional)" aria-label={`Instruções da série ${nomeCat}`} value={v.observacao} onChange={set('observacao')} onBlur={() => salvar()} autoFocus={!b.observacao} />}
    </div>
  )
}

// Exercício dentro do treino: vários tipos de série (blocos) + observação geral
function Item({ it, i, rotulo, cats, onMove, onRemove, onDuplicar, onSubstituir, onChange, onErro, onGerenciar, podeSubir, podeDescer, biset, podeBiset, onBiset, onDesfazerBiset, onTrocarBiset, tom = 0, comando, novo = false, alca = null }) {
  // Recolher/expandir: o conteúdo só fica escondido (não sai da tela), então nada do que foi digitado se perde.
  // Começa recolhido; um exercício que acabou de ser incluído já abre, pronto para editar.
  const [aberto, setAberto] = useState(novo)
  useEffect(() => { if (comando) setAberto(comando.aberto) }, [comando])
  const blocos = blocosOrdenados(it)
  const legado = !it.blocos
  const [obs, setObs] = useState(it.observacao ?? '')
  const [v, setV] = useState({
    series: it.series, repeticoes: it.repeticoes,
    descanso_seg: it.descanso_seg ?? '',
  })
  const salvo = useSalvamento()
  const { confirmar } = useDialogo()
  const nome = it.exercicios?.nome || 'exercício'
  const [comObs, setComObs] = useState(!!it.observacao)

  // Os campos salvam ao sair, como antes; o indicador ao lado do nome mostra o resultado.
  const erroDe = ({ error }) => (error ? mensagemErro(error) : '')
  const obsSalva = useRef(it.observacao ?? null)   // evita gravar (e piscar "Salvo") quando nada mudou
  async function salvarObs() {
    const novo = obs || null
    if (novo === obsSalva.current) return
    const erro = await salvo.rodar(async () => erroDe(await supabase.from('treino_exercicios').update({ observacao: novo }).eq('id', it.id)))
    if (!erro) obsSalva.current = novo
  }
  async function salvarLegado() {
    salvo.rodar(async () => erroDe(await supabase.from('treino_exercicios').update({
      series: parseInt(v.series, 10) || 1, repeticoes: v.repeticoes || '10',
      descanso_seg: v.descanso_seg === '' ? null : parseInt(v.descanso_seg, 10),
    }).eq('id', it.id)))
  }

  // Aquecimento sempre antes das demais séries: grava a nova posição só dos tipos de série que mudaram de lugar
  async function ordenarAquecimento(lista) {
    const ordenada = aquecimentoPrimeiro(lista, cats)
    const mudou = ordenada.filter((b, idx) => b.ordem !== idx)
    if (!mudou.length) return null
    const r = await Promise.all(ordenada.map((b, idx) => (b.ordem !== idx ? supabase.from('treino_exercicio_series').update({ ordem: idx }).eq('id', b.id) : null)))
    const falha = r.find(x => x && x.error)
    return falha ? falha.error : null
  }

  async function addBloco() {
    const principal = cats.find(c => c.principal)
    const temPrincipal = blocos.some(b => principal && b.categoria_id === principal.id)
    const alvo = !temPrincipal ? principal : (cats.find(c => c.ativa && !c.principal) || principal)
    if (!alvo) return onErro('Cadastre uma categoria de série primeiro.')
    const { data, error } = await supabase.from('treino_exercicio_series').insert({
      treino_exercicio_id: it.id, categoria_id: alvo.id, ordem: blocos.length, series: 1, repeticoes: '10', descanso_seg: 60,
    }).select('id, categoria_id, ordem').single()
    if (error) return onErro(mensagemErro(error))
    const e2 = await ordenarAquecimento([...blocos, data])
    onErro(e2 ? mensagemErro(e2) : ''); onChange()
  }
  async function salvarBloco(b, campos) {
    const erro = await salvo.rodar(async () => {
      const { error } = await supabase.from('treino_exercicio_series').update(campos).eq('id', b.id)
      return error ? mensagemErro(error) : ''
    })
    if (!erro && campos.categoria_id && campos.categoria_id !== b.categoria_id) {
      const e2 = await ordenarAquecimento(blocos.map(x => (x.id === b.id ? { ...x, categoria_id: campos.categoria_id } : x)))
      if (e2) onErro(mensagemErro(e2))
    }
    if (!erro) onChange()   // atualiza o volume por grupamento do treino
    return erro
  }
  async function moverBloco(j, d) {
    const k = j + d
    if (k < 0 || k >= blocos.length) return
    const arr = aquecimentoPrimeiro((() => { const a = [...blocos]; [a[j], a[k]] = [a[k], a[j]]; return a })(), cats)
    await Promise.all(arr.map((b, idx) => supabase.from('treino_exercicio_series').update({ ordem: idx }).eq('id', b.id)))
    onChange()
  }
  async function removerBloco(b) {
    if (blocos.length <= 1) return onErro('O exercício precisa ter pelo menos um tipo de série.')
    const cat = cats.find(c => c.id === b.categoria_id)
    if (!(await confirmar({ titulo: `Remover ${cat ? cat.nome.toLowerCase() : 'este tipo de série'}?`, texto: `Sai de ${nome}. O histórico de cargas da aluna é mantido.`, acao: 'Remover', perigo: true }))) return
    const { error } = await supabase.from('treino_exercicio_series').delete().eq('id', b.id)
    if (error) return onErro(mensagemErro(error))
    onChange()
  }

  return (
    <div className={'item item-ex' + (tom ? ' tom-b' : '') + (aberto ? '' : ' recolhido')}>
      <div className="item-cab">
        <button type="button" className="item-toggle" onClick={() => setAberto(!aberto)} aria-expanded={aberto}
          aria-label={aberto ? `Recolher ${nome}` : `Expandir ${nome}`} title={aberto ? 'Recolher' : 'Expandir'}>
          <Icone nome="chevron" tam={16} />
        </button>
        {alca}
        <span className="ex-rotulo" title={`Exercício ${i + 1} deste treino`}>{rotulo}</span>
        <strong className="item-nome">{it.exercicios?.nome}</strong>
        <div className="item-acoes">
          <StatusSalvo s={salvo} />
          <button className="mini icone" disabled={!podeSubir} onClick={() => onMove(i, -1)} aria-label={biset ? `Subir o bi-set com ${nome}` : `Subir ${nome}`} title="Subir"><Icone nome="cima" tam={16} /></button>
          <button className="mini icone" disabled={!podeDescer} onClick={() => onMove(i, 1)} aria-label={biset ? `Descer o bi-set com ${nome}` : `Descer ${nome}`} title="Descer"><Icone nome="baixo" tam={16} /></button>
          <Menu rotulo={`Mais ações para ${nome}`} itens={[
            { rotulo: 'Fazer bi-set com o próximo exercício', onClick: () => onBiset(i), oculto: !podeBiset },
            { rotulo: 'Trocar a ordem do bi-set', onClick: () => onTrocarBiset(it), oculto: !biset },
            { rotulo: 'Desfazer bi-set', onClick: () => onDesfazerBiset(it), oculto: !biset },
            { rotulo: 'Substituir exercício', onClick: () => onSubstituir(it) },
            { rotulo: 'Duplicar exercício', onClick: () => onDuplicar(it, i) },
            { rotulo: 'Remover exercício', onClick: () => onRemove(it), perigo: true },
          ]} />
        </div>
      </div>

      {!aberto && (
        <button type="button" className="item-resumo" onClick={() => setAberto(true)} aria-label={`Expandir ${nome}`}>
          {it.grupo_principal && <span className="ir-grupo principal">{it.grupo_principal}</span>}
          {lerGrupos(it.grupos_secundarios).filter(g => g !== it.grupo_principal).map(g => <span key={g} className="ir-grupo">{g}</span>)}
          {!it.grupo_principal && <span className="ir-grupo vazio">Sem grupamento principal</span>}
          <span className="ir-series muted">{legado ? `${it.series}×${it.repeticoes}` : descreverBlocos(blocos, cats)}</span>
        </button>
      )}
      <div className="item-corpo" hidden={!aberto}>
      {biset === 'primeiro' && <p className="biset-nota">Sem intervalo depois deste: a aluna segue direto para o próximo exercício.</p>}
      {biset === 'segundo' && <p className="biset-nota">O descanso deste exercício vale para o bi-set inteiro.</p>}
      {legado ? (
        <div className="grid3">
          <label>Séries<input type="number" min="1" value={v.series} onChange={e => setV({ ...v, series: e.target.value })} onBlur={salvarLegado} /></label>
          <label>Reps<input value={v.repeticoes} onChange={e => setV({ ...v, repeticoes: e.target.value })} onBlur={salvarLegado} /></label>
          <label>Desc. (s)<input type="number" min="0" value={v.descanso_seg} onChange={e => setV({ ...v, descanso_seg: e.target.value })} onBlur={salvarLegado} /></label>
        </div>
      ) : (
        <>
          {blocos.map((b, j) => (
            <Bloco key={b.id} b={b} i={j} total={blocos.length} cats={cats} onMove={moverBloco} onRemove={removerBloco} onErro={onErro} onGerenciar={onGerenciar} onSalvar={campos => salvarBloco(b, campos)} />
          ))}
        </>
      )}
      <GruposPrescricao doLivro={it.exercicios?.grupo_muscular} principal={it.grupo_principal} secundarios={it.grupos_secundarios} nome={nome}
        salvar={async campos => { const erro = await salvo.rodar(async () => erroDe(await supabase.from('treino_exercicios').update(campos).eq('id', it.id))); if (!erro) onChange(); return erro }} />
      <CampoOrientacoes valor={it.orientacoes} daBiblioteca={it.exercicios?.orientacoes} nome={nome}
        salvar={async novo => { const erro = await salvo.rodar(async () => erroDe(await supabase.from('treino_exercicios').update({ orientacoes: novo }).eq('id', it.id))); if (!erro) onChange(); return erro }} />
      {comObs && <input className="item-obs" placeholder="Observação geral do exercício (opcional)" aria-label={`Observação geral de ${nome}`} value={obs} onChange={e => setObs(e.target.value)} onBlur={salvarObs} autoFocus={!it.observacao} />}
      <div className="item-rodape">
        {!legado && <button type="button" className="mini" onClick={addBloco}><Icone nome="mais" tam={14} /> Tipo de série</button>}
        {!comObs && <button type="button" className="mini" onClick={() => setComObs(true)}><Icone nome="mais" tam={14} /> Observação do exercício</button>}
      </div>
      </div>
    </div>
  )
}

// Um dia de treino: container próprio, com cabeçalho em destaque, exercícios identificados pela letra do dia e ações dentro do mesmo bloco
function TreinoCard({ treino, letra, proximaOrdem, biblioteca, cats, catsTreino, onChange, onGerenciar, aberto, onAlternar, onMover, onTrocar, primeiro = false, ultimo = false, unico = false }) {
  const items = [...(treino.treino_exercicios || [])].sort((a, b) => a.ordem - b.ordem)
  const [modo, setModo] = useState(null)
  const [comando, setComando] = useState(null)   // { aberto, n }: recolher ou expandir todos os exercícios do dia
  // Exercícios que já existiam quando a ficha foi aberta começam recolhidos; os incluídos depois abrem.
  const iniciais = useRef(null)
  if (iniciais.current === null) iniciais.current = new Set((treino.treino_exercicios || []).map(x => x.id))
  const [busca, setBusca] = useState('')
  const [buscaAberta, setBuscaAberta] = useState(false)
  const [incluindo, setIncluindo] = useState(false)
  const campoBusca = useRef(null)
  const [trocando, setTrocando] = useState(null)       // exercício sendo substituído (janela "Substituir exercício")
  const [arrastando, setArrastando] = useState(null)   // índice da unidade (exercício ou bi-set) sendo arrastada
  const [alvo, setAlvo] = useState(null)
  const [texto, setTexto] = useState('')
  const [previa, setPrevia] = useState(null)
  const [modelos, setModelos] = useState([])
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState('')
  const { confirmar, pedirTexto } = useDialogo()
  const salvoNome = useSalvamento()

  // Insere exercícios no fim do treino, cada um com seus tipos de série (padrão: um bloco Principal). Se algo falhar, desfaz o que foi copiado.
  // Inclusão contínua: a busca fica aberta depois de incluir, para colocar vários exercícios seguidos.
  // Enter inclui o primeiro resultado.
  async function incluir(ex) {
    if (incluindo) return
    setIncluindo(true)
    const erro = await inserirExercicios(treino.id, items.length, [{ exercicio_id: ex.id, series: 3, repeticoes: '10', descanso_seg: 60, observacao: null }], cats)
    setIncluindo(false)
    if (erro) return setMsg(mensagemErro(erro))
    setMsg(''); setOk(`${ex.nome} incluído.`); setBusca(''); onChange()
    if (campoBusca.current) campoBusca.current.focus()
  }

  // Arrastar para reordenar (computador): a unidade inteira se move, então um bi-set nunca se separa.
  async function soltar(de, para) {
    setArrastando(null); setAlvo(null)
    if (de === null || de === para) return
    const us = unidades(items)
    const arr = [...us]
    const [u] = arr.splice(de, 1)
    arr.splice(para, 0, u)
    await salvarOrdem(arr.flatMap(x => x.itens))
    onChange()
  }
  const arrastavel = k => ({
    draggable: arrastando === k,
    onDragStart: e => { e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(k)) } catch (_) { /* navegadores antigos */ } },
    onDragOver: e => { if (arrastando !== null) { e.preventDefault(); if (alvo !== k) setAlvo(k) } },
    onDrop: e => { e.preventDefault(); soltar(arrastando, k) },
    onDragEnd: () => { setArrastando(null); setAlvo(null) },
  })
  const alcaDe = (k, nome) => (
    <span className="alca" aria-hidden="true" title={`Arraste para mudar ${nome} de lugar`}
      onPointerDown={() => setArrastando(k)} onPointerUp={() => setArrastando(a => (a === k ? null : a))}>⠿</span>
  )

  async function inserir(linhas) {
    const erro = await inserirExercicios(treino.id, items.length, linhas, cats)
    if (erro) return setMsg(mensagemErro(erro))
    setMsg(''); setModo(null); setPrevia(null); setTexto(''); onChange()
  }

  // Um bi-set se move inteiro: as setas trocam a unidade (exercício simples ou par) de lugar com a vizinha.
  const salvarOrdem = arr => Promise.all(arr.map((x, idx) => (x.ordem !== idx ? supabase.from('treino_exercicios').update({ ordem: idx }).eq('id', x.id) : null)))
  async function mover(i, d) {
    const arr = moverUnidade(items, i, d)
    if (arr === items) return
    await salvarOrdem(arr)
    onChange()
  }

  const parDe = it => (it.biset_grupo ? items.find(x => x.biset_grupo === it.biset_grupo && x.id !== it.id) : null)

  async function remover(it) {
    const par = parDe(it)
    const texto = `Sai de ${treino.nome}, com todos os tipos de série.${par ? ` O bi-set com ${par.exercicios?.nome || 'o outro exercício'} é desfeito.` : ''} O histórico de cargas da aluna é mantido.`
    if (!(await confirmar({ titulo: `Remover ${it.exercicios?.nome || 'este exercício'}?`, texto, acao: 'Remover', perigo: true }))) return
    await supabase.from('treino_exercicios').delete().eq('id', it.id)
    if (par) await supabase.from('treino_exercicios').update({ biset_grupo: null }).eq('id', par.id)
    onChange()
  }

  // Bi-set: liga o exercício ao próximo (mesmo grupo nos dois), desfaz ou troca a ordem dos dois.
  async function fazerBiset(i) {
    if (!podeFazerBiset(items, i)) return
    const g = novoGrupo()
    const r = await Promise.all([items[i], items[i + 1]].map(x => supabase.from('treino_exercicios').update({ biset_grupo: g }).eq('id', x.id)))
    const falha = r.find(x => x.error)
    if (falha) return setMsg(mensagemErro(falha.error))
    setMsg(''); onChange()
  }
  async function desfazerBiset(it) {
    const { error } = await supabase.from('treino_exercicios').update({ biset_grupo: null }).eq('treino_id', treino.id).eq('biset_grupo', it.biset_grupo)
    if (error) return setMsg(mensagemErro(error))
    setMsg(''); onChange()
  }
  async function trocarBiset(it) {
    const par = parDe(it)
    if (!par) return
    const r = await Promise.all([supabase.from('treino_exercicios').update({ ordem: par.ordem }).eq('id', it.id), supabase.from('treino_exercicios').update({ ordem: it.ordem }).eq('id', par.id)])
    const falha = r.find(x => x.error)
    if (falha) return setMsg(mensagemErro(falha.error))
    setMsg(''); onChange()
  }

  // Linhas (com tipos de série) de um ou mais exercícios do treino, prontas para inserirExercicios
  const linhaDe = x => ({
    exercicio_id: x.exercicio_id, series: x.series, repeticoes: x.repeticoes, descanso_seg: x.descanso_seg, observacao: x.observacao,
    biset_grupo: x.biset_grupo || null, orientacoes: x.orientacoes ?? null,
    grupo_principal: x.grupo_principal || null, grupos_secundarios: x.grupos_secundarios || null,
    blocos: blocosOrdenados(x).map(b => ({ categoria_id: b.categoria_id, series: b.series, repeticoes: b.repeticoes, carga: b.carga, descanso_seg: b.descanso_seg, observacao: b.observacao })),
  })

  // Duplica o exercício logo abaixo dele, com todos os tipos de série. Só cria registros novos: o histórico de cargas não é tocado.
  // Num bi-set, a cópia entra depois do par (e sai como exercício simples), para não separar os dois.
  async function duplicarExercicio(it, i) {
    const u = unidades(items).find(x => i >= x.inicio && i < x.inicio + x.itens.length)
    const pos = u ? u.inicio + u.itens.length - 1 : i
    const depois = items.slice(pos + 1)
    const r = await Promise.all(depois.map((x, k) => supabase.from('treino_exercicios').update({ ordem: pos + 2 + k }).eq('id', x.id)))
    const falha = r.find(x => x.error)
    if (falha) return setMsg(mensagemErro(falha.error))
    const erro = await inserirExercicios(treino.id, pos + 1, [{ ...linhaDe(it), biset_grupo: null }], cats)
    if (erro) return setMsg(mensagemErro(erro))
    setMsg(''); onChange()
  }

  // Duplica o dia inteiro como um treino novo, sem dias da semana marcados (para não competir com o original).
  async function duplicarTreino() {
    const novo = { ficha_id: treino.ficha_id, nome: `${treino.nome} (cópia)`, ordem: proximaOrdem }
    if ('categoria_id' in treino && treino.categoria_id) novo.categoria_id = treino.categoria_id
    const { data, error } = await supabase.from('treinos').insert(novo).select('id').single()
    if (error) return setMsg(mensagemErro(error))
    const erro = await inserirExercicios(data.id, 0, items.map(linhaDe), cats)
    if (erro) {
      await supabase.from('treinos').delete().eq('id', data.id)   // não deixa um treino pela metade
      return setMsg('Não foi possível duplicar o treino e nada foi alterado na ficha. ' + mensagemErro(erro, ''))
    }
    setMsg(''); onChange()
  }

  async function renomear(e) {
    const nome = e.target.value.trim()
    if (nome && nome !== treino.nome) {
      salvoNome.rodar(async () => { const { error } = await supabase.from('treinos').update({ nome }).eq('id', treino.id); return error ? mensagemErro(error) : '' })
    }
  }

  async function excluirTreino() {
    if (!(await confirmar({ titulo: `Excluir ${treino.nome}?`, texto: 'O treino e os exercícios dele saem da ficha. O histórico de cargas da aluna é mantido.', acao: 'Excluir treino', perigo: true }))) return
    await supabase.from('treinos').delete().eq('id', treino.id)
    onChange()
  }

  async function salvarModelo() {
    if (!items.length) return setMsg('Adicione exercícios antes de salvar como modelo.')
    const nome = await pedirTexto({ titulo: 'Salvar como modelo', texto: 'O modelo fica na biblioteca de Modelos de treino, para usar em outras fichas.', rotulo: 'Nome do modelo', valor: treino.nome, acao: 'Salvar modelo' })
    if (!nome) return
    const { data, error } = await supabase.from('modelos').insert({ nome }).select().single()
    if (error) return setMsg(mensagemErro(error))
    const linhas = items.map((x, k) => {
      const l = {
        modelo_id: data.id, exercicio_id: x.exercicio_id, ordem: k, series: x.series,
        repeticoes: x.repeticoes, descanso_seg: x.descanso_seg, observacao: x.observacao,
        biset_grupo: x.biset_grupo || null, orientacoes: x.orientacoes ?? null,
        grupo_principal: x.grupo_principal || null, grupos_secundarios: x.grupos_secundarios || null,
      }
      if (x.blocos) l.blocos = blocosOrdenados(x).map(b => ({
        categoria_id: b.categoria_id, series: b.series, repeticoes: b.repeticoes, carga: b.carga, descanso_seg: b.descanso_seg, observacao: b.observacao,
      }))
      return l
    })
    const { error: e2 } = await supabase.from('modelo_itens').insert(linhas)
    if (e2) setMsg(mensagemErro(e2)); else { setMsg(''); setOk('Modelo salvo.') }
  }

  async function abrirModelos() {
    setModo('modelo'); setOk('')
    const { data } = await supabase.from('modelos').select('*').order('criado_em', { ascending: false })
    setModelos(data || [])
  }

  async function usarModelo(m) {
    const { data, error } = await supabase.from('modelo_itens').select('*').eq('modelo_id', m.id).order('ordem')
    if (error) return setMsg(mensagemErro(error))
    inserir(linhasDoModelo(data))
  }

  async function excluirModelo(m) {
    if (!(await confirmar({ titulo: `Excluir o modelo ${m.nome}?`, texto: 'As fichas que já receberam este modelo não mudam.', acao: 'Excluir', perigo: true }))) return
    await supabase.from('modelos').delete().eq('id', m.id)
    abrirModelos()
  }

  async function definirTipo(id) {
    const { error } = await supabase.from('treinos').update({ categoria_id: id || null }).eq('id', treino.id)
    if (error) setMsg('Não foi possível salvar o tipo do treino. Rode a migração da Etapa 8 no Supabase. ' + error.message)
    else { setMsg(''); onChange() }
  }

  const dias = treino.dias || []
  async function toggleDia(d) {
    const novo = dias.includes(d) ? dias.filter(x => x !== d) : [...dias, d].sort()
    const { error } = await supabase.from('treinos').update({ dias: novo }).eq('id', treino.id)
    if (error) setMsg('Não foi possível salvar os dias. Rode a migração da Etapa 6 no Supabase. ' + error.message)
    else { setMsg(''); onChange() }
  }

  const filtrados = biblioteca.filter(x =>
    `${x.nome} ${x.grupo_muscular || ''}`.toLowerCase().includes(busca.toLowerCase())).slice(0, 30)
  const reconhecidos = previa ? previa.filter(p => p.item) : []

  return (
    <section className={'treino-bloco' + (aberto ? ' aberto' : ' fechado')} id={`treino-${treino.id}`} aria-label={treino.nome}>
      {/* Tocar no cabeçalho do dia (fora do nome e dos botões) também abre ou recolhe o dia */}
      <div className="treino-cab" onClick={e => { if (!e.target.closest('input, button, a, [role="menu"]')) onAlternar() }}>
        <button className="treino-toggle" onClick={onAlternar} aria-expanded={aberto} aria-label={aberto ? `Recolher ${treino.nome}` : `Expandir ${treino.nome}`}>
          <Icone nome="chevron" tam={18} />
        </button>
        <span className="treino-letra" aria-hidden="true">{letra}</span>
        <input className="treino-nome" defaultValue={treino.nome} onBlur={renomear} aria-label="Nome do treino" />
        <StatusSalvo s={salvoNome} />
        <span className="treino-contagem">{items.length} {items.length === 1 ? 'exercício' : 'exercícios'}</span>
        <div className="treino-cab-acoes">
          <Menu rotulo={`Mais ações para ${treino.nome}`} itens={[
            { rotulo: 'Recolher todos os exercícios', onClick: () => setComando(c => ({ aberto: false, n: (c?.n || 0) + 1 })), oculto: !aberto || items.length < 2 },
            { rotulo: 'Expandir todos os exercícios', onClick: () => setComando(c => ({ aberto: true, n: (c?.n || 0) + 1 })), oculto: !aberto || items.length < 2 },
            { rotulo: 'Mover para cima', onClick: () => onMover(-1), oculto: primeiro },
            { rotulo: 'Mover para baixo', onClick: () => onMover(1), oculto: ultimo },
            { rotulo: 'Trocar com outro treino…', onClick: onTrocar, oculto: unico },
            { rotulo: 'Duplicar treino', onClick: duplicarTreino },
            { rotulo: 'Excluir treino', onClick: excluirTreino, perigo: true },
          ]} />
        </div>
      </div>

      {aberto && (
        <div className="treino-corpo">

      {/* Tipo do treino e dias da semana na mesma linha */}
      <div className="dia-config">
        {catsTreino.length > 0 && (
          <label className="dia-tipo">
            <span className="rot">Tipo</span>
            <select value={treino.categoria_id || ''} onChange={e => definirTipo(e.target.value)} aria-label="Tipo do treino">
              <option value="">Sem tipo</option>
              {catsTreino.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
        )}
        <div className="dias" role="group" aria-label="Dias da semana deste treino">
          {DIAS.map(([l, d, nome]) => (
            <button key={d} type="button" title={nome} aria-label={nome} aria-pressed={dias.includes(d)}
              className={'dia' + (dias.includes(d) ? ' on' : '')} onClick={() => toggleDia(d)}>{l}</button>
          ))}
        </div>
      </div>

      {/* Busca sempre à mão: incluir vários exercícios seguidos */}
      <div className="busca-incluir">
        <Icone nome="mais" tam={18} />
        <input ref={campoBusca} placeholder="Buscar e incluir exercício (Enter inclui o primeiro)" aria-label={`Incluir exercício em ${treino.nome}`}
          value={busca} onChange={e => { setBusca(e.target.value); setBuscaAberta(true); setOk('') }} onFocus={() => setBuscaAberta(true)}
          onKeyDown={e => { if (e.key === 'Enter' && busca.trim() && filtrados[0]) { e.preventDefault(); incluir(filtrados[0]) } if (e.key === 'Escape') { setBusca(''); setBuscaAberta(false) } }} />
        {incluindo && <span className="muted pequeno">Incluindo…</span>}
      </div>
      {buscaAberta && busca.trim() && (
        <div className="pick pick-incluir">
          {filtrados.map(ex => (
            <div key={ex.id} onClick={() => incluir(ex)}><strong>{ex.nome}</strong> <span className="muted">{ex.grupo_muscular}</span></div>
          ))}
          {filtrados.length === 0 && <div className="muted">Nada encontrado. Cadastre o exercício em Biblioteca › Exercícios.</div>}
        </div>
      )}
      {ok && <p className="ok">{ok}</p>}
      {trocando && <SubstituirExercicio it={trocando} biblioteca={biblioteca} cats={cats} onFechar={() => setTrocando(null)}
        onFeito={texto => { setTrocando(null); setOk(texto); onChange() }} />}

      {(() => {
        const us = unidades(items)
        const item = (it, i, u, k, pos) => (
          <Item key={it.id + ':' + it.exercicio_id} it={it} i={i} rotulo={`${letra}${i + 1}`} cats={cats} onMove={mover} onRemove={remover} onDuplicar={duplicarExercicio}
            onSubstituir={x => { setMsg(''); setOk(''); setTrocando(x) }}
            tom={i % 2} comando={comando} novo={!iniciais.current.has(it.id)} alca={u.tipo === 'biset' ? null : alcaDe(k, it.exercicios?.nome || 'o exercício')}
            onChange={onChange} onErro={setMsg} onGerenciar={onGerenciar}
            podeSubir={k > 0} podeDescer={k < us.length - 1}
            biset={u.tipo === 'biset' ? (pos === 0 ? 'primeiro' : 'segundo') : null}
            podeBiset={podeFazerBiset(items, i)} onBiset={fazerBiset} onDesfazerBiset={desfazerBiset} onTrocarBiset={trocarBiset} />
        )
        return us.map((u, k) => (
          <div key={u.tipo === 'biset' ? u.grupo : u.itens[0].id} className={'unidade' + (alvo === k && arrastando !== k ? ' alvo' : '') + (arrastando === k ? ' arrastando' : '')} {...arrastavel(k)}>
            {u.tipo === 'biset' ? (
              <div className="biset-grupo" role="group" aria-label={`Bi-set: ${u.itens.map(x => x.exercicios?.nome).join(' e ')}`}>
                <div className="biset-cab">{alcaDe(k, 'o bi-set')}<Etiqueta tipo="destaque">Bi-set</Etiqueta><span className="muted pequeno">Os dois em sequência, sem intervalo entre eles</span></div>
                {u.itens.map((it, pos) => item(it, u.inicio + pos, u, k, pos))}
              </div>
            ) : item(u.itens[0], u.inicio, u, k, 0)}
          </div>
        ))
      })()}
      {items.length === 0 && <p className="muted vazio-dia">Nenhum exercício neste treino ainda. Use a busca acima para incluir.</p>}

      <div className="row wrap treino-acoes">
        <button className="btn" onClick={() => { setMsg(''); setBuscaAberta(true); if (campoBusca.current) { campoBusca.current.focus(); campoBusca.current.scrollIntoView({ block: 'center', behavior: 'smooth' }) } }}>+ Exercício</button>
        <button className="btn sec" onClick={() => { setModo(modo === 'importar' ? null : 'importar'); setPrevia(null); setMsg(''); setOk('') }}>Importar texto</button>
        <button className="btn sec" onClick={abrirModelos}>Usar modelo</button>
        <button className="btn sec" onClick={salvarModelo}>Salvar como modelo</button>
      </div>
      {msg && <p className="erro">{msg}</p>}

      {modo === 'add' && (
        <>
          <input placeholder="Buscar exercício" value={busca} onChange={e => setBusca(e.target.value)} />
          <div className="pick">
            {filtrados.map(ex => (
              <div key={ex.id} onClick={() => inserir([{ exercicio_id: ex.id, series: 3, repeticoes: '10', descanso_seg: 60, observacao: null }])}>
                <strong>{ex.nome}</strong> <span className="muted">{ex.grupo_muscular}</span>
              </div>
            ))}
            {filtrados.length === 0 && <div className="muted">Nada encontrado. Cadastre o exercício na aba Exercícios.</div>}
          </div>
        </>
      )}

      {modo === 'importar' && (
        <>
          <p className="muted">Uma linha por exercício, por exemplo: Agachamento livre 3x10-12 60s pausa embaixo. Os nomes precisam existir na biblioteca. Cada exercício entra com um tipo de série Principal, e você acrescenta os demais depois.</p>
          <textarea rows="6" value={texto} onChange={e => setTexto(e.target.value)} placeholder={'Agachamento livre 3x12 60s\nCadeira extensora 4x10 90s última série até a falha'} />
          <button className="btn sec" onClick={() => setPrevia(parseLinhas(texto, biblioteca))}>Conferir</button>
          {previa && (
            <>
              {previa.map((p, k) => p.item
                ? <p key={k} className="ok">✓ {p.ex.nome}: {p.item.series}x{p.item.repeticoes}{p.item.descanso_seg ? `, ${p.item.descanso_seg}s` : ''}{p.item.observacao ? `, ${p.item.observacao}` : ''}</p>
                : <p key={k} className="erro">✗ {p.linha} → {p.erro}</p>)}
              {reconhecidos.length > 0 && (
                <button className="btn" onClick={() => inserir(reconhecidos.map(p => p.item))}>
                  Adicionar {reconhecidos.length} exercício(s)
                </button>
              )}
            </>
          )}
        </>
      )}

      {modo === 'modelo' && (
        <div className="pick">
          {modelos.length === 0 && <div className="muted">Nenhum modelo salvo ainda.</div>}
          {modelos.map(m => (
            <div key={m.id} className="topo">
              <span onClick={() => usarModelo(m)}><strong>{m.nome}</strong> <span className="muted">(toque para inserir)</span></span>
              <button className="mini icone perigo" onClick={() => excluirModelo(m)} aria-label={`Excluir o modelo ${m.nome}`} title="Excluir modelo"><Icone nome="x" tam={16} /></button>
            </div>
          ))}
        </div>
      )}
        </div>
      )}
    </section>
  )
}

const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const diasTexto = dias => ((dias || []).length ? [...dias].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)).map(d => DIAS_CURTOS[d]).join(', ') : 'sem dia definido')

// Escolha do outro treino para a troca completa, com o resultado descrito antes de confirmar
function TrocarTreino({ treino, treinos, onFechar, onTrocar }) {
  const [outro, setOutro] = useState(null)
  useEffect(() => {
    const f = e => { if (e.key === 'Escape') onFechar() }
    document.addEventListener('keydown', f)
    return () => document.removeEventListener('keydown', f)
  }, [onFechar])
  const idx = treinos.findIndex(t => t.id === treino.id)
  const la = letraDoTreino(treino, idx)
  const io = outro ? treinos.findIndex(t => t.id === outro.id) : -1
  const lo = outro ? letraDoTreino(outro, io) : ''
  return (
    <div className="subst-fundo" onClick={e => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="subst card" role="dialog" aria-modal="true" aria-labelledby="t-troca">
        <div className="subst-cab">
          <h3 id="t-troca">Trocar {treino.nome} com…</h3>
          <button type="button" className="mini icone" onClick={onFechar} aria-label="Fechar"><Icone nome="x" tam={16} /></button>
        </div>
        <p className="muted pequeno">Os dois treinos trocam de lugar na lista, de dias da semana e de letra. Os exercícios continuam em cada treino.</p>
        <div className="subst-lista" role="listbox" aria-label="Treinos da ficha">
          {treinos.map((t, i) => t.id === treino.id ? null : (
            <button key={t.id} type="button" role="option" aria-selected={outro?.id === t.id} className={outro?.id === t.id ? 'on' : ''} onClick={() => setOutro(t)}>
              <strong>{letraDoTreino(t, i)} · {t.nome}</strong><span className="muted pequeno">{diasTexto(t.dias)} · {(t.treino_exercicios || []).length} exercícios</span>
            </button>
          ))}
        </div>
        {outro && (
          <div className="subst-resumo">
            <h4>Depois da troca</h4>
            <p><strong>{diasTexto(treino.dias)}</strong>: Treino {la} com os exercícios do atual {outro.nome}</p>
            <p><strong>{diasTexto(outro.dias)}</strong>: Treino {lo} com os exercícios do atual {treino.nome}</p>
          </div>
        )}
        <div className="row wrap">
          <button type="button" className="btn" disabled={!outro} onClick={() => onTrocar(outro)}>Trocar</button>
          <button type="button" className="btn sec" onClick={onFechar}>Cancelar</button>
        </div>
      </div>
    </div>
  )
}

// Letra do dia: vem do nome ("Treino B") quando existe; senão, da posição na ficha.
const letraDoTreino = (t, idx) => {
  const m = /^\s*treino\s+([a-z])\b/i.exec(t.nome || '')
  return m ? m[1].toUpperCase() : String.fromCharCode(65 + (idx % 26))
}

// Volume em coluna lateral (computador) ou faixa de uma linha presa na base (celular): mostra o dia aberto
// e a ficha completa sem cobrir os exercícios. No celular a faixa abre ao tocar.
function VolumeLateral({ treinos, cats, aberto, letra }) {
  const dia = treinos.find(t => t.id === aberto) || null
  const itensDia = dia ? dia.treino_exercicios || [] : []
  const [largo, setLargo] = useState(() => { try { return window.matchMedia('(min-width: 1100px)').matches } catch (_) { return true } })
  useEffect(() => {
    let m; try { m = window.matchMedia('(min-width: 1100px)') } catch (_) { return }
    const f = e => setLargo(e.matches)
    m.addEventListener ? m.addEventListener('change', f) : m.addListener(f)
    return () => (m.removeEventListener ? m.removeEventListener('change', f) : m.removeListener(f))
  }, [])
  const [abertoCel, setAbertoCel] = useState(false)
  const conteudo = (
    <>
      {dia
        ? <PainelVolume estatico itens={itensDia} cats={cats} titulo={`Volume do treino ${letra(dia.id)}`} />
        : <p className="muted pequeno pv-dica">Abra um dia para ver o volume dele.</p>}
      <PainelVolume estatico ficha treinos={treinos} cats={cats} titulo="Ficha completa" />
    </>
  )
  if (largo) return <aside className="editor-lado" aria-label="Volume por grupamento">{conteudo}</aside>
  return (
    <aside className={'editor-faixa' + (abertoCel ? ' aberta' : '')} aria-label="Volume por grupamento">
      <button type="button" className="ef-linha" aria-expanded={abertoCel} onClick={() => setAbertoCel(!abertoCel)}>
        <span className="ef-rot">Volume{dia ? ` ${letra(dia.id)}` : ''}</span>
        <span className="ef-res">{dia ? resumoVolume(itensDia, cats) : 'abra um dia'}</span>
        <Icone nome="chevron" tam={16} />
      </button>
      {abertoCel && <div className="ef-corpo">{conteudo}</div>}
    </aside>
  )
}

export default function Editor({ ficha, onVoltar, trilha, aluna, topo = null }) {
  const [previa, setPrevia] = useState(false)   // "Visualizar como aluna"
  const [aberto, setAberto] = useState(null)    // dia de treino expandido (só um por vez; null = todos recolhidos)
  const [treinos, setTreinos] = useState([])
  const [biblioteca, setBiblioteca] = useState([])
  const [cats, setCats] = useState([])
  const [catsTreino, setCatsTreino] = useState([])
  const [legado, setLegado] = useState(false)
  const [gerenciar, setGerenciar] = useState(false)
  const [msg, setMsg] = useState('')
  const [trocando, setTrocando] = useState(null)   // treino escolhido para "Trocar com outro treino…"
  const [okTroca, setOkTroca] = useState('')

  async function carregar() {
    let r = await supabase.from('treinos')
      .select('*, treino_exercicios(*, exercicios(nome, grupo_muscular, orientacoes), blocos:treino_exercicio_series(*))')
      .eq('ficha_id', ficha.id).order('ordem')
    if (r.error) {   // banco ainda sem a migração da Etapa 7.1: mantém o editor simples
      r = await supabase.from('treinos').select('*, treino_exercicios(*, exercicios(nome, grupo_muscular, orientacoes))')
        .eq('ficha_id', ficha.id).order('ordem')
      setLegado(true)
    } else setLegado(false)
    if (r.error) setMsg(mensagemErro(r.error)); else setTreinos(r.data)
  }
  async function carregarCats() {
    const { data, error } = await supabase.from('categorias_serie').select('*').order('ordem')
    setCats(error ? [] : data)
  }

  async function carregarCatsTreino() {   // só existe depois da migração da Etapa 8
    const { data, error } = await supabase.from('categorias_treino').select('*').eq('ativa', true).order('ordem')
    setCatsTreino(error ? [] : data)
  }

  useEffect(() => {
    carregar(); carregarCats(); carregarCatsTreino()
    supabase.from('exercicios').select('id, nome, grupo_muscular, orientacoes').eq('ativo', true).order('nome')
      .then(({ data }) => setBiblioteca(data || []))
  }, [])

  async function novoTreino() {
    const nome = 'Treino ' + String.fromCharCode(65 + treinos.length)
    const { data, error } = await supabase.from('treinos').insert({ ficha_id: ficha.id, nome, ordem: treinos.length }).select('id').single()
    if (error) setMsg(mensagemErro(error)); else { setAberto(data.id); carregar() }
  }
  // Troca completa entre dois treinos da ficha: trocam o lugar na lista, os dias da semana e a letra do nome
  // ("Treino C" ⇄ "Treino E"); os exercícios ficam com o treino. Ex.: inverter quarta (C) e sexta (E) faz a quarta
  // continuar sendo o "Treino C", agora com os exercícios do antigo E. O histórico não muda: cada treino feito
  // continua ligado aos exercícios que foram feitos.
  async function trocarTreinos(idA, idB) {
    const lista = [...treinos]
    const ia = lista.findIndex(t => t.id === idA), ib = lista.findIndex(t => t.id === idB)
    if (ia < 0 || ib < 0 || ia === ib) return
    const a = lista[ia], b = lista[ib]
    const la = letraDoTreino(a, ia), lb = letraDoTreino(b, ib)
    const comLetra = (nome, l) => String(nome || '').replace(/^(\s*treino\s+)([a-z])\b/i, (m, p) => p + l)
    ;[lista[ia], lista[ib]] = [b, a]
    const mudancas = new Map()
    lista.forEach((t, i) => { if ((t.ordem ?? -1) !== i) mudancas.set(t.id, { ordem: i }) })
    mudancas.set(a.id, { ...(mudancas.get(a.id) || {}), ordem: ib, dias: b.dias || [], nome: comLetra(a.nome, lb) })
    mudancas.set(b.id, { ...(mudancas.get(b.id) || {}), ordem: ia, dias: a.dias || [], nome: comLetra(b.nome, la) })
    setMsg(''); setOkTroca('')
    for (const [id, campos] of mudancas) {
      const { error } = await supabase.from('treinos').update(campos).eq('id', id)
      if (error) { setMsg('Não foi possível concluir a troca: ' + mensagemErro(error) + ' Confira a ordem e os dias dos treinos.'); return carregar() }
    }
    setOkTroca(`${comLetra(b.nome, la)} e ${comLetra(a.nome, lb)} trocaram de lugar, de dias da semana e de letra. Os exercícios continuam em cada um.`)
    carregar()
  }
  const moverTreino = (id, dir) => {
    const i = treinos.findIndex(t => t.id === id), j = i + dir
    if (i >= 0 && j >= 0 && j < treinos.length) trocarTreinos(id, treinos[j].id)
  }

  // Dias em sanfona: todos começam recolhidos e só um fica aberto por vez
  const alternarDia = id => setAberto(a => (a === id ? null : id))

  if (gerenciar) return <Categorias onVoltar={() => { setGerenciar(false); carregarCats(); carregar() }} />
  if (previa && aluna) {
    return <PreviaAluna aluna={aluna} trilha={trilha} onFechar={() => { setPrevia(false); carregar() }}
      aviso={ficha.ativa ? null : 'Esta ficha não está ativa: a aluna vê a ficha ativa dela, que é a que aparece abaixo.'} />
  }

  return (
    <>
      {/* Dentro da página da aluna (topo), o cabeçalho já mostra a ficha: aqui fica só uma linha de contexto */}
      {topo ? <p className="muted pa-ficha-linha">{treinos.length} {treinos.length === 1 ? 'treino' : 'treinos'}{ficha.objetivo ? ` · ${ficha.objetivo}` : ''} · {topo}</p>
        : trilha ? <CabecalhoPagina trilha={trilha} titulo={ficha.nome} subtitulo={`${treinos.length} ${treinos.length === 1 ? 'treino' : 'treinos'}${ficha.objetivo ? ` · ${ficha.objetivo}` : ''}`} />
        : <><Voltar onClick={onVoltar} rotulo="Fichas" /><h3>{ficha.nome}</h3></>}
      {legado && <p className="erro">Para usar tipos de série (aquecimento, backoff, dropset e outros), rode a migração da Etapa 7.1 no Supabase.</p>}
      {msg && <p className="erro">{msg}</p>}
      {okTroca && <p className="ok">{okTroca}</p>}
      {aluna && <div className="row editor-topo-acoes"><button className="btn sec sm" onClick={() => setPrevia(true)}><Icone nome="olho" tam={16} />Visualizar como aluna</button></div>}
      <div className="editor-grade">
      <div className="editor-principal">
      {treinos.length > 1 && (
        <div className="treino-nav" role="navigation" aria-label="Ir para o treino">
          {treinos.map((t, idx) => (
            <button key={t.id} className={'chip' + (aberto === t.id ? ' on' : '')} onClick={() => { setAberto(t.id); setTimeout(() => { const el = document.getElementById(`treino-${t.id}`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, 0) }}>
              {letraDoTreino(t, idx)} · {t.nome}
            </button>
          ))}
        </div>
      )}
      {treinos.map((t, idx) => (
        <TreinoCard key={t.id} treino={t} letra={letraDoTreino(t, idx)} proximaOrdem={treinos.reduce((m, x) => Math.max(m, (x.ordem ?? 0) + 1), 0)} biblioteca={biblioteca} cats={legado ? [] : cats} catsTreino={catsTreino} onChange={carregar} onGerenciar={() => setGerenciar(true)}
          aberto={aberto === t.id} onAlternar={() => alternarDia(t.id)}
          onMover={dir => moverTreino(t.id, dir)} onTrocar={() => setTrocando(t)} primeiro={idx === 0} ultimo={idx === treinos.length - 1} unico={treinos.length < 2} />
      ))}
      {trocando && <TrocarTreino treino={trocando} treinos={treinos} onFechar={() => setTrocando(null)}
        onTrocar={outro => { setTrocando(null); trocarTreinos(trocando.id, outro.id) }} />}
      <button className="btn sec" onClick={novoTreino}><Icone nome="mais" tam={18} />Novo treino</button>
      </div>
      {!legado && <VolumeLateral treinos={treinos} cats={cats} aberto={aberto} letra={id => { const k = treinos.findIndex(t => t.id === id); return k < 0 ? '' : letraDoTreino(treinos[k], k) }} />}
      </div>
    </>
  )
}
