'use client'
import { useState } from 'react'
import {
  Calculator,
  Printer,
  Wallet,
  ReceiptText,
  LockKeyhole,
  CircleCheck,
  CalendarDays,
} from 'lucide-react'
import { planTotal, pesos, dateLabel, summarize, type Payment, type Terms } from '../lib/finance'
import type { Lot } from '../lib/portal'
export function Plan({
  terms,
  onAccess,
  waiting = false,
}: {
  terms: Terms
  onAccess: () => void
  waiting?: boolean
}) {
  return (
    <section className="panel plan-card">
      <div className="card-title">
        <span className="ic">
          <Wallet />
        </span>
        <h2>Inversión por lote</h2>
      </div>
      <div className="amount">
        {pesos(planTotal(terms))} <small>COP</small>
      </div>
      <p className="small">Valor total por punto eléctrico</p>
      <div className="plan-breakdown">
        <div>
          <p>Cuota inicial</p>
          <b>{pesos(terms.initial)}</b>
        </div>
        <div>
          <p>
            {terms.installments} {terms.installments === 1 ? 'cuota' : 'cuotas'} de
          </p>
          <b>{pesos(terms.installment)}</b>
        </div>
      </div>
      {waiting ? (
        <p className="soft">Su cuenta está pendiente de vinculación a un lote.</p>
      ) : (
        <button className="btn wide" onClick={onAccess}>
          <LockKeyhole /> Consultar mis pagos
        </button>
      )}
    </section>
  )
}

export function Estimate({ terms }: { terms: Terms }) {
  const [first, setFirst] = useState(false)
  const [selected, setCount] = useState(0)
  const count = Math.min(selected, terms.installments)
  const paid = count * terms.installment + (first ? terms.initial : 0)
  return (
    <section className="panel stack">
      <div className="card-title">
        <span className="ic">
          <Calculator />
        </span>
        <h2>Simular mi saldo</h2>
      </div>
      <label className="check">
        <input type="checkbox" checked={first} onChange={(e) => setFirst(e.target.checked)} />
        Incluir la cuota inicial
      </label>
      <label className="row">
        Cuotas pagadas{' '}
        <b>
          {count} de {terms.installments}
        </b>
        <input
          className="slider"
          type="range"
          min="0"
          max={terms.installments}
          value={count}
          onChange={(e) => setCount(+e.target.value)}
        />
      </label>
      <div className="soft row" aria-live="polite">
        Saldo estimado <b>{pesos(planTotal(terms) - paid)}</b>
      </div>
      <p className="small">Esta simulación no modifica sus abonos.</p>
    </section>
  )
}
type SummaryProps = { payments: Payment[]; lot: Lot; terms: Terms }
export function Balance({
  payments,
  lot,
  terms,
  onDetails,
}: SummaryProps & { onDetails?: () => void }) {
  const totals = summarize(payments, terms)
  return (
    <section className="panel plan-card">
      <div className="row">
        <div className="card-title">
          <span className="ic">
            <Wallet />
          </span>
          <h2>Mi inversión</h2>
        </div>
        <span className="tag">Lote {lot.code}</span>
      </div>
      <p className="small space-top">Saldo por pagar</p>
      <div className="amount compact">
        {pesos(totals.balance)} <small>COP</small>
      </div>
      <div className="row meter-label">
        <span>Pagado</span>
        <strong>{totals.percent.toLocaleString('es-CO')} %</strong>
      </div>
      <progress value={totals.percent} max={100} aria-label="Avance de pagos" />
      <div className="plan-breakdown">
        <div>
          <p>Confirmado</p>
          <b>{pesos(totals.paid)}</b>
        </div>
        <div>
          <p>En revisión</p>
          <b>{pesos(totals.pending)}</b>
        </div>
      </div>
      {totals.credit > 0 && <p className="soft">Excedente por revisar {pesos(totals.credit)}</p>}
      {onDetails && (
        <p className="small">
          Los abonos se actualizan manualmente al revisar el extracto bancario.
        </p>
      )}
      {onDetails ? (
        <button className="btn wide" onClick={onDetails}>
          <ReceiptText />
          Ver mis pagos
        </button>
      ) : (
        <p className="small">Inversión total de {pesos(planTotal(terms))} por punto.</p>
      )}
    </section>
  )
}
const statuses = { pending: 'En revisión', confirmed: 'Confirmado', void: 'Anulado' }
export function History({ payments, lot, name, terms }: { name: string } & SummaryProps) {
  const [state, setState] = useState('all')
  const [detail, setDetail] = useState(false)
  const visible = payments.filter((p) => state === 'all' || state === p.status)
  const totals = summarize(payments, terms)
  return (
    <div className="stack">
      <div className="print-title">
        <h2>Cravo Sur Energía · La Castellana</h2>
        <p>
          Lote {lot.code} · Titular actual {name} ·{' '}
          {new Date().toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}
        </p>
      </div>
      <div className="split">
        <Balance lot={lot} payments={payments} terms={terms} />
        <section className="panel plan-card">
          <div className="card-title">
            <span className="ic">
              <CalendarDays />
            </span>
            <h2>Plan de pagos</h2>
          </div>
          <p className="small space-top">Cuota inicial de {pesos(terms.initial)}</p>
          <h3 className="status-line">
            {totals.initialPaid && <CircleCheck />}
            {totals.initialPaid
              ? 'Inicial cubierta'
              : 'Faltan ' + pesos(totals.installments[0].remaining)}
          </h3>
          <p className="small space-top">
            {terms.installments} {terms.installments === 1 ? 'cuota' : 'cuotas'} de{' '}
            {pesos(terms.installment)}
          </p>
          <h3 className="status-line">
            {totals.completed} de {terms.installments}{' '}
            {terms.installments === 1 ? 'cuota cubierta' : 'cuotas cubiertas'}
          </h3>
          <div className="segments">
            {totals.installments.slice(1).map((i) => (
              <span key={i.number} className={i.state} />
            ))}
          </div>
          <button className="link left" aria-expanded={detail} onClick={() => setDetail(!detail)}>
            {detail ? 'Ocultar detalle' : 'Ver detalle de cuotas'}
          </button>
        </section>
      </div>
      {detail && (
        <section className="panel stack">
          <h2>Distribución estimada</h2>
          <p className="small">
            Aplicamos los abonos confirmados primero a la inicial y luego a cada cuota en orden.
            Consulte las fechas en su acuerdo individual.
          </p>
          <div className="data-scroll">
            <table>
              <thead>
                <tr>
                  <th>Concepto</th>
                  <th>Aplicado</th>
                  <th>Por cubrir</th>
                </tr>
              </thead>
              <tbody>
                {totals.installments.map((i) => (
                  <tr key={i.number}>
                    <td>{i.number ? 'Cuota ' + i.number : 'Inicial'}</td>
                    <td>{pesos(i.paid)}</td>
                    <td>{pesos(i.remaining)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="panel stack">
        <div className="row">
          <h2>Historial de pagos</h2>
          <button className="btn outline" onClick={() => window.print()}>
            <Printer />
            Imprimir estado de cuenta
          </button>
        </div>
        <p className="small">
          La administración carga los abonos manualmente. La fecha corresponde al pago en el banco y
          puede ser anterior a su publicación en el portal.
        </p>
        {payments.some((p) => p.reference === null) && (
          <p className="soft">
            Este lote conserva los abonos previos al cambio de titular. Las referencias bancarias de
            esos movimientos y de los pagos del día del traspaso se mantienen en privado.
          </p>
        )}
        <div className="filters">
          {[
            ['all', 'Todos'],
            ['confirmed', 'Confirmados'],
            ['pending', 'En revisión'],
            ['void', 'Anulados'],
          ].map(([id, label]) => (
            <button
              className={state === id ? 'active' : ''}
              aria-pressed={state === id}
              key={id}
              onClick={() => setState(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {visible.length === 0 && (
          <p className="soft screen-only">
            {payments.length
              ? 'No hay pagos con este estado.'
              : 'Aún no hay pagos registrados para este lote.'}
          </p>
        )}
        {!!payments.length && (
          <div className={'data-scroll ' + (!visible.length ? 'print-only-table' : '')}>
            <table className="history">
              <thead>
                <tr>
                  <th>Fecha del abono</th>
                  <th>Referencia</th>
                  <th>Valor</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr
                    key={p.id}
                    className={state !== 'all' && state !== p.status ? 'filtered' : ''}
                  >
                    <td>{dateLabel(p.paid_on)}</td>
                    <td>{p.reference ?? 'Referencia reservada'}</td>
                    <td>{pesos(p.amount)}</td>
                    <td>
                      <span className={'chip ' + p.status}>{statuses[p.status]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="small">
          Solo los abonos confirmados reducen su saldo. El consumo de energía se factura por
          separado.
        </p>
      </section>
    </div>
  )
}
