export type Payment = {
  id: string
  lot_id: string
  paid_on: string
  amount: number
  reference: string
  status: 'pending' | 'confirmed' | 'void'
}

export const INITIAL = 2_500_000
export const INSTALLMENT = 700_000
export const COUNT = 14
export const TOTAL = INITIAL + COUNT * INSTALLMENT

const money = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

export function pesos(n: number): string {
  return money.format(n)
}

const calendar = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

export function dateLabel(iso: string): string {
  // Una fecha civil sin hora conserva su día en Colombia.
  const day = iso.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '—'
  const midnight = new Date(day + 'T00:00:00-05:00')
  if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== day) {
    return '—'
  }
  const date = iso === day ? midnight : new Date(iso)
  return Number.isFinite(date.getTime()) ? calendar.format(date) : '—'
}

type Installment = {
  number: number
  amount: number
  paid: number
  remaining: number
  state: 'paid' | 'partial' | 'due'
}

// Un ID anulado nunca se reactiva por el orden de las filas. Una confirmación
// sustituye al pendiente del mismo ID. Los importes contradictorios se excluyen.
function uniquePayments(payments: Payment[]) {
  const byId = new Map<string, Payment | null>()
  for (const payment of payments) {
    const id = payment.id.trim()
    if (!id) continue
    const previous = byId.get(id)
    if (previous === null) continue
    if (
      payment.status === 'void' ||
      (previous && (previous.lot_id !== payment.lot_id || previous.amount !== payment.amount))
    ) {
      byId.set(id, null)
    } else if (!previous || payment.status === 'confirmed') {
      byId.set(id, payment)
    }
  }
  return byId.values()
}

/**
 * Recibe los movimientos de un único lote, previamente filtrados por el llamador.
 * La distribución es una estimación. Se cubre primero la inicial y después las
 * cuotas ordinarias en orden. No establece fechas de vencimiento ni mora.
 */
export function summarize(payments: Payment[]) {
  let paid = 0
  let pending = 0
  for (const payment of uniquePayments(payments)) {
    if (!payment || !Number.isSafeInteger(payment.amount) || payment.amount <= 0) continue
    if (payment.status === 'confirmed') paid += payment.amount
    if (payment.status === 'pending') pending += payment.amount
  }
  if (!Number.isSafeInteger(paid) || !Number.isSafeInteger(pending)) {
    throw new RangeError('La suma de los pagos supera el límite de precisión en pesos.')
  }

  let available = paid
  const installments: Installment[] = []
  let completed = 0
  for (let number = 0; number <= COUNT; number++) {
    const amount = number === 0 ? INITIAL : INSTALLMENT
    const applied = Math.min(available, amount)
    available -= applied
    if (number > 0 && applied === amount) completed++
    installments.push({
      number,
      amount,
      paid: applied,
      remaining: amount - applied,
      state: applied === amount ? 'paid' : applied > 0 ? 'partial' : 'due',
    })
  }

  const balance = Math.max(0, TOTAL - paid)
  const percent = balance === 0 ? 100 : Math.floor((paid * 10_000) / TOTAL) / 100
  return {
    paid,
    pending,
    balance,
    credit: available,
    percent,
    initialPaid: paid >= INITIAL,
    completed,
    installments,
  }
}
