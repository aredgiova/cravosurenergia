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
import {
  COUNT,
  INITIAL,
  INSTALLMENT,
  TOTAL,
  pesos,
  dateLabel,
  summarize,
  type Payment,
} from '../lib/finance'
import type { Lot } from '../lib/portal'
export function Plan({ onAccess, waiting = false }: { onAccess: () => void; waiting?: boolean }) {
  return (
    <section className="panel plan-card">
      <div className="card-title">
        <span className="ic">
          <Wallet />
        </span>
        <h2>Inversión por lote</h2>
      </div>
      <div className="amount">
        {pesos(TOTAL)} <small>COP</small>
      </div>
      <p className="small">Valor total por punto eléctrico</p>
      <div className="plan-breakdown">
        <div>
          <p>Cuota inicial</p>
          <b>{pesos(INITIAL)}</b>
        </div>
        <div>
          <p>{COUNT} cuotas de</p>
          <b>{pesos(INSTALLMENT)}</b>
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

export function Estimate() {
  const [first, setFirst] = useState(false)
  const [count, setCount] = useState(0)
  const paid = count * INSTALLMENT + (first ? INITIAL : 0)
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
          {count} de {COUNT}
        </b>
        <input
          className="slider"
          type="range"
          min="0"
          max={COUNT}
          value={count}
          onChange={(e) => setCount(+e.target.value)}
        />
      </label>
      <div className="soft row" aria-live="polite">
        Saldo estimado <b>{pesos(TOTAL - paid)}</b>
      </div>
      <p className="small">Esta simulación no modifica sus abonos.</p>
    </section>
  )
}
type SummaryProps = { payments: Payment[]; lot: Lot }
export function Balance({
  payments,
  lot,
  onDetails,
}: {
  payments: Payment[]
  lot: Lot
  onDetails?: () => void
}) {
  const totals = summarize(payments)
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
      {onDetails ? (
        <button className="btn wide" onClick={onDetails}>
          <ReceiptText />
          Ver mis pagos
        </button>
      ) : (
        <p className="small">Inversión total de {pesos(TOTAL)} por punto.</p>
      )}
    </section>
  )
}
const statuses = { pending: 'En revisión', confirmed: 'Confirmado', void: 'Anulado' }
export function History({
  payments,
  lot,
  name,
  demo,
}: { name: string; demo: boolean } & SummaryProps) {
  const [state, setState] = useState('all')
  const [detail, setDetail] = useState(false)
  const visible = payments.filter((p) => state === 'all' || state === p.status)
  const totals = summarize(payments)
  return (
    <div className="stack">
      <div className="print-title">
        <h2>Cravo Sur Energía · La Castellana</h2>
        <p>
          {name} · Lote {lot.code} ·{' '}
          {new Date().toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}
        </p>
        {demo && <b>Ejemplo ficticio, sin validez</b>}
      </div>
      <div className="split">
        <Balance lot={lot} payments={payments} />
        <section className="panel plan-card">
          <div className="card-title">
            <span className="ic">
              <CalendarDays />
            </span>
            <h2>Plan de pagos</h2>
          </div>
          <p className="small space-top">Cuota inicial de {pesos(INITIAL)}</p>
          <h3 className="status-line">
            {totals.initialPaid && <CircleCheck />}
            {totals.initialPaid
              ? 'Inicial cubierta'
              : 'Faltan ' + pesos(totals.installments[0].remaining)}
          </h3>
          <p className="small space-top">
            {COUNT} cuotas de {pesos(INSTALLMENT)}
          </p>
          <h3 className="status-line">
            {totals.completed} de {COUNT} cuotas cubiertas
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
                  <th>Fecha</th>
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
                    <td>{p.reference}</td>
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
