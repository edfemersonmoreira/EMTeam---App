// Próximo treino da aluna a partir da programação semanal (treinos.dias = dias da semana, 0 = domingo).
// Usa a mesma regra da tela inicial: em cada dia vale o primeiro treino da ficha marcado para aquele dia da semana.
//  - Procura a partir de amanhã, dia a dia (até 14 dias), sem presumir que será no dia seguinte.
//  - Pula um treino que a aluna já fez antecipadamente: se ele foi concluído depois da última vez em que estava
//    programado (e até hoje), aquela ocorrência já foi feita e não aparece como próxima.
//  - Sem treino programado em nenhum dia, devolve null (a tela mostra só o descanso, sem inventar nada).

const zerar = d => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const somar = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const treinoDoDia = (treinos, d) => treinos.find(t => (t.dias || []).includes(d.getDay())) || null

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
    const feitoAntes = (feitos[t.id] || []).some(x => {
      const d = zerar(new Date(x))
      return d <= h && (!anterior || d > anterior)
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
