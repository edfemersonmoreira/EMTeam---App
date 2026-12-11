// Próximo treino da aluna a partir da programação semanal (treinos.dias = dias da semana, 0 = domingo).
// Usa a mesma regra da tela inicial: em cada dia vale o primeiro treino da ficha marcado para aquele dia da semana.
//  - Procura a partir de amanhã, dia a dia (até 14 dias), sem presumir que será no dia seguinte.
//  - Pula um treino que a aluna já fez antecipadamente: se ele foi concluído depois da última vez em que estava
//    programado (e até hoje) NA MESMA SEMANA, aquela ocorrência já foi feita e não aparece como próxima.
//  - Semanas não se misturam: a semana vai de segunda a domingo e termina no fim do domingo. O que foi feito numa
//    semana nunca conta para a seguinte, e treino que ficou por fazer não é oferecido depois (segue o planejado).
//  - Sem treino programado em nenhum dia, devolve null (a tela mostra só o descanso, sem inventar nada).

const zerar = d => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const somar = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const treinoDoDia = (treinos, d) => treinos.find(t => (t.dias || []).includes(d.getDay())) || null
// Segunda-feira da semana de d (semana de segunda a domingo, como o calendário da tela inicial)
export const inicioDaSemana = d => somar(zerar(d), -((d.getDay() + 6) % 7))

// feitos: { [treino_id]: [datas de conclusão (Date ou ISO)] }
export function proximoTreino(treinos, hoje = new Date(), feitos = {}) {
  const lista = treinos || []
  if (!lista.some(t => (t.dias || []).length)) return null
  const h = zerar(hoje)
  for (let k = 1; k <= 14; k++) {
    const dia = somar(h, k)
    const t = treinoDoDia(lista, dia)
    if (!t) continue
    // última vez em que este treino estava programado antes deste dia
    let anterior = null
    for (let j = 1; j <= 7; j++) { const d = somar(dia, -j); if (treinoDoDia(lista, d) === t) { anterior = d; break } }
    const semana = inicioDaSemana(dia)
    const feitoAntes = (feitos[t.id] || []).some(x => {
      const d = zerar(new Date(x))
      return d <= h && d >= semana && (!anterior || d > anterior)
    })
    if (feitoAntes) continue
    return { treino: t, data: dia, emDias: k }
  }
  return null
}

// "amanhã", "quinta-feira (04/12)" ou "quinta-feira, 11/12" quando passa de uma semana
export function quandoTexto(data, emDias) {
  if (emDias === 1) return 'amanhã'
  const semana = data.toLocaleDateString('pt-BR', { weekday: 'long' })
  const dia = data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  return emDias < 7 ? `${semana} (${dia})` : `${semana}, ${dia}`
}

// Treino de hoje já feito antes (adiantado): mesma regra da prévia do dia de descanso. Ele conta como feito se foi
// concluído antes de hoje, na mesma semana (segunda a domingo) e depois da última vez em que estava programado.
// Devolve a data da conclusão adiantada (a mais recente) ou null. Conclusões de hoje não entram (são "concluído hoje").
export function feitoAdiantado(treinos, treino, hoje = new Date(), feitos = {}) {
  if (!treino) return null
  const lista = treinos || []
  const h = zerar(hoje)
  let anterior = null
  for (let j = 1; j <= 7; j++) { const d = somar(h, -j); if (treinoDoDia(lista, d) === treino) { anterior = d; break } }
  const semana = inicioDaSemana(h)
  const datas = (feitos[treino.id] || []).map(x => new Date(x)).filter(x => {
    const d = zerar(x)
    return d < h && d >= semana && (!anterior || d > anterior)
  })
  if (!datas.length) return null
  return datas.reduce((a, b) => (b > a ? b : a))
}

// "ontem" ou "quinta-feira (10/12)"
export function quandoFoi(data, hoje = new Date()) {
  const dias = Math.round((zerar(hoje) - zerar(data)) / 864e5)
  if (dias === 1) return 'ontem'
  return `${data.toLocaleDateString('pt-BR', { weekday: 'long' })} (${data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })})`
}
