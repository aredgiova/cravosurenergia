import assert from 'node:assert/strict'
import test from 'node:test'
import { COUNT, INITIAL, INSTALLMENT, TOTAL, dateLabel, pesos, summarize } from '../lib/finance.ts'
import type { Payment } from '../lib/finance.ts'

function payment(amount: number, status: Payment['status'] = 'confirmed', id = 'p1'): Payment {
  return { id, lot_id: 'M01-L03', paid_on: '2026-02-07', amount, reference: id, status }
}

test('el plan contiene la inicial y catorce cuotas ordinarias en pesos', () => {
  assert.deepEqual([TOTAL, INITIAL, COUNT, INSTALLMENT], [12_300_000, 2_500_000, 14, 700_000])
  const result = summarize([])
  assert.equal(result.paid, 0)
  assert.equal(result.pending, 0)
  assert.equal(result.credit, 0)
  assert.equal(result.balance, TOTAL)
  assert.equal(result.percent, 0)
  assert.equal(result.initialPaid, false)
  assert.equal(result.completed, 0)
  assert.equal(result.installments.length, 15)
  result.installments.forEach((item, i) => {
    assert.equal(item.number, i)
    assert.equal(item.amount, i ? INSTALLMENT : INITIAL)
    assert.equal(item.state, 'due')
  })
})

test('un abono parcial se aplica a la inicial antes de las cuotas ordinarias', () => {
  const result = summarize([payment(600_000)])
  assert.deepEqual(result.installments[0], {
    number: 0,
    amount: INITIAL,
    paid: 600_000,
    remaining: 1_900_000,
    state: 'partial',
  })
  assert.equal(result.initialPaid, false)
  assert.equal(result.completed, 0)
  assert.equal(result.installments[1]?.state, 'due')
  const exact = summarize([payment(INITIAL)])
  assert.equal(exact.initialPaid, true)
  assert.equal(exact.completed, 0)
})

test('dos abonos completan la inicial, dos cuotas y una fracción de la tercera', () => {
  const result = summarize([payment(3_000_000), payment(950_000, 'confirmed', 'p2')])
  assert.equal(result.paid, 3_950_000)
  assert.equal(result.balance, 8_350_000)
  assert.equal(result.initialPaid, true)
  assert.equal(result.completed, 2)
  assert.deepEqual(result.installments[3], {
    number: 3,
    amount: INSTALLMENT,
    paid: 50_000,
    remaining: 650_000,
    state: 'partial',
  })
  assert.equal(result.installments[4]?.state, 'due')
})

test('pendientes y anulados no reducen el saldo ni completan cuotas', () => {
  const result = summarize([payment(INITIAL, 'pending'), payment(TOTAL, 'void', 'p2')])
  assert.equal(result.paid, 0)
  assert.equal(result.balance, TOTAL)
  assert.equal(result.pending, INITIAL)
  assert.equal(result.completed, 0)
})

test('cada ID se suma una vez, la confirmación reemplaza al pendiente y la anulación prevalece', () => {
  const rows = [
    payment(INITIAL, 'pending'),
    payment(INITIAL),
    payment(INITIAL),
    payment(INSTALLMENT, 'confirmed', 'p2'),
    payment(INSTALLMENT, 'void', 'p2'),
    payment(80_000, 'pending', 'p3'),
    payment(80_000, 'pending', 'p3'),
  ]
  const result = summarize(rows)
  assert.equal(result.paid, INITIAL)
  assert.equal(result.pending, 80_000)
  assert.deepEqual(summarize([...rows].reverse()), result)
})

test('se excluyen ID vacíos, montos contradictorios y valores que no son pesos enteros positivos', () => {
  const bad = [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]
  const rows = bad.map((amount, i) => payment(amount, 'confirmed', 'bad-' + i))
  rows.push(payment(700, 'confirmed', '  '), payment(1_000), payment(2_000))
  assert.deepEqual(summarize(rows), summarize([]))
  assert.throws(
    () => summarize([payment(Number.MAX_SAFE_INTEGER), payment(1, 'confirmed', 'p2')]),
    RangeError,
  )
})

test('el porcentaje llega al 100 únicamente al cubrir el total y el excedente se separa', () => {
  assert.equal(summarize([payment(TOTAL / 2)]).percent, 50)
  assert.ok(summarize([payment(TOTAL - 1)]).percent < 100)
  for (const extra of [0, 1, 250_000]) {
    const result = summarize([payment(TOTAL + extra)])
    assert.equal(result.paid, TOTAL + extra)
    assert.equal(result.balance, 0)
    assert.equal(result.credit, extra)
    assert.equal(result.percent, 100)
    assert.equal(result.completed, COUNT)
    assert.ok(result.installments.every((item) => item.state === 'paid'))
  }
})

test('la suma aplicada, el excedente y el saldo cuadran en cada límite de cuota', () => {
  for (let i = 0; i <= COUNT; i++) {
    for (const delta of [-1, 0, 1]) {
      const paid = INITIAL + INSTALLMENT * i + delta
      const result = summarize([payment(paid)])
      const applied = result.installments.reduce((sum, item) => sum + item.paid, 0)
      const due = result.installments.reduce((sum, item) => sum + item.remaining, 0)
      assert.equal(applied + result.credit, paid)
      assert.equal(due, result.balance)
      assert.equal(applied + due, TOTAL)
    }
  }
})

test('los importes y las fechas se leen en Colombia sin cambiar un día civil por el huso horario', () => {
  assert.match(pesos(TOTAL), /^\$\s*12\.300\.000$/)
  assert.equal(dateLabel('2026-02-07'), '7 de febrero de 2026')
  assert.equal(dateLabel('2026-02-07T03:00:00Z'), '6 de febrero de 2026')
  assert.equal(dateLabel('2026-02-30'), '—')
  assert.equal(dateLabel(''), '—')
})
