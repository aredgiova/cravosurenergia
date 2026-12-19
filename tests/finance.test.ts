import assert from 'node:assert/strict'
import test from 'node:test'
import { dateLabel, pesos, planTotal, summarize, type Payment, type Terms } from '../lib/finance.ts'

// Plan ficticio para comprobar la distribución sin utilizar información del proyecto.
const terms: Terms = { initial: 48_000, installment: 8_000, installments: 6 }
const total = planTotal(terms)

function payment(amount: number, status: Payment['status'] = 'confirmed', id = 'p1'): Payment {
  return { id, lot_id: 'LOTE-PRUEBA', paid_on: '2026-02-07', amount, reference: id, status }
}

test('el plan usa los importes y la cantidad de cuotas recibidos', () => {
  assert.equal(total, 96_000)
  const result = summarize([], terms)
  assert.equal(result.paid, 0)
  assert.equal(result.pending, 0)
  assert.equal(result.credit, 0)
  assert.equal(result.balance, total)
  assert.equal(result.percent, 0)
  assert.equal(result.initialPaid, false)
  assert.equal(result.completed, 0)
  assert.equal(result.installments.length, terms.installments + 1)
  result.installments.forEach((item, i) => {
    assert.equal(item.number, i)
    assert.equal(item.amount, i ? terms.installment : terms.initial)
    assert.equal(item.state, 'due')
  })
  const other = summarize([payment(3_000)], { initial: 2_000, installment: 500, installments: 3 })
  assert.equal(other.balance, 500)
  assert.equal(other.completed, 2)
  assert.equal(other.installments.length, 4)
})

test('un plan incompleto, fuera de rango o con cuotas no enteras se rechaza', () => {
  for (const invalid of [
    { initial: 0 },
    { installment: -1 },
    { installments: 0 },
    { installments: 1.5 },
    { initial: Number.MAX_SAFE_INTEGER },
    { installment: NaN },
  ]) {
    assert.throws(() => summarize([], { ...terms, ...invalid }), RangeError)
  }
})

test('un abono parcial se aplica a la inicial antes de las cuotas ordinarias', () => {
  const result = summarize([payment(13_000)], terms)
  assert.deepEqual(result.installments[0], {
    number: 0,
    amount: terms.initial,
    paid: 13_000,
    remaining: 35_000,
    state: 'partial',
  })
  assert.equal(result.initialPaid, false)
  assert.equal(result.completed, 0)
  assert.equal(result.installments[1]?.state, 'due')
  const exact = summarize([payment(terms.initial)], terms)
  assert.equal(exact.initialPaid, true)
  assert.equal(exact.completed, 0)
})

test('dos abonos completan la inicial, dos cuotas y una fracción de la tercera', () => {
  const result = summarize([payment(50_000), payment(15_500, 'confirmed', 'p2')], terms)
  assert.equal(result.paid, 65_500)
  assert.equal(result.balance, 30_500)
  assert.equal(result.initialPaid, true)
  assert.equal(result.completed, 2)
  assert.deepEqual(result.installments[3], {
    number: 3,
    amount: terms.installment,
    paid: 1_500,
    remaining: 6_500,
    state: 'partial',
  })
  assert.equal(result.installments[4]?.state, 'due')
})

test('pendientes y anulados no reducen el saldo ni completan cuotas', () => {
  const result = summarize([payment(terms.initial, 'pending'), payment(total, 'void', 'p2')], terms)
  assert.equal(result.paid, 0)
  assert.equal(result.balance, total)
  assert.equal(result.pending, terms.initial)
  assert.equal(result.completed, 0)
})

test('cada ID se suma una vez, la confirmación reemplaza al pendiente y la anulación prevalece', () => {
  const rows = [
    payment(terms.initial, 'pending'),
    payment(terms.initial),
    payment(terms.initial),
    payment(terms.installment, 'confirmed', 'p2'),
    payment(terms.installment, 'void', 'p2'),
    payment(900, 'pending', 'p3'),
    payment(900, 'pending', 'p3'),
  ]
  const result = summarize(rows, terms)
  assert.equal(result.paid, terms.initial)
  assert.equal(result.pending, 900)
  assert.deepEqual(summarize([...rows].reverse(), terms), result)
})

test('se excluyen ID vacíos, montos contradictorios y valores que no son pesos enteros positivos', () => {
  const bad = [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]
  const rows = bad.map((amount, i) => payment(amount, 'confirmed', 'bad-' + i))
  rows.push(payment(450, 'confirmed', '  '), payment(1_000), payment(2_000))
  assert.deepEqual(summarize(rows, terms), summarize([], terms))
  assert.throws(
    () => summarize([payment(Number.MAX_SAFE_INTEGER), payment(1, 'confirmed', 'p2')], terms),
    RangeError,
  )
})

test('el porcentaje llega al 100 únicamente al cubrir el total y el excedente se separa', () => {
  assert.equal(summarize([payment(total / 2)], terms).percent, 50)
  assert.ok(summarize([payment(total - 1)], terms).percent < 100)
  for (const extra of [0, 1, 17_500]) {
    const result = summarize([payment(total + extra)], terms)
    assert.equal(result.paid, total + extra)
    assert.equal(result.balance, 0)
    assert.equal(result.credit, extra)
    assert.equal(result.percent, 100)
    assert.equal(result.completed, terms.installments)
    assert.ok(result.installments.every((item) => item.state === 'paid'))
  }
})

test('la suma aplicada, el excedente y el saldo cuadran en cada límite de cuota', () => {
  for (let i = 0; i <= terms.installments; i++) {
    for (const delta of [-1, 0, 1]) {
      const paid = terms.initial + terms.installment * i + delta
      const result = summarize([payment(paid)], terms)
      const applied = result.installments.reduce((sum, item) => sum + item.paid, 0)
      const due = result.installments.reduce((sum, item) => sum + item.remaining, 0)
      assert.equal(applied + result.credit, paid)
      assert.equal(due, result.balance)
      assert.equal(applied + due, total)
    }
  }
})

test('los importes y las fechas se leen en Colombia sin cambiar un día civil por el huso horario', () => {
  assert.match(pesos(total), /^\$\s*96\.000$/)
  assert.equal(dateLabel('2026-02-07'), '7 de febrero de 2026')
  assert.equal(dateLabel('2026-02-07T03:00:00Z'), '6 de febrero de 2026')
  assert.equal(dateLabel('2026-02-30'), '—')
  assert.equal(dateLabel(''), '—')
})
