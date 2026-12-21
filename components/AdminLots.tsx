'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  ArrowRightLeft,
  Check,
  ChevronRight,
  History,
  LandPlot,
  Plus,
  ReceiptText,
  Search,
  UserPlus,
} from 'lucide-react'
import { getOwnershipHistory } from '../lib/database'
import { pesos, summarize } from '../lib/finance'
import type { AdminAction, Lot, OwnershipChange, PortalData, Profile } from '../lib/portal'
import { Feedback, Review, normalized, type Notice } from './AdminShared'
import styles from './Admin.module.css'

type Props = {
  data: PortalData
  save: (action: AdminAction) => Promise<void>
  selectedCode: string
  selectCode: (code: string) => void
  openPayments: (id: string) => void
  openOwners: () => void
}

const changeTime = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Bogota',
})
const codes = new Intl.Collator('es-CO', { numeric: true })

function Timeline({ lot, people }: { lot: Lot; people: Map<string, Profile> }) {
  const [events, setEvents] = useState<OwnershipChange[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    getOwnershipHistory(lot.id, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setEvents(items)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [lot.id])
  function person(id: string | null) {
    if (!id) return 'Sin titular'
    const p = people.get(id)
    return p ? p.name + ' · ' + p.email : 'Cuenta no disponible'
  }
  if (failed)
    return <p role="alert">No se pudo consultar el historial. Ciérrelo y vuelva a abrirlo.</p>
  if (!events) return <p role="status">Consultando titularidad…</p>
  if (events[0]?.version !== lot.ownership_version)
    return <p role="alert">La titularidad cambió. Actualice la ficha del lote.</p>
  return (
    <ol className={styles.timeline}>
      {events.map((event) => (
        <li key={event.version}>
          <strong>
            {event.version === 0
              ? 'Registro del lote'
              : event.previous_owner_id
                ? 'Cambio de titular'
                : 'Primera asignación'}
          </strong>
          <small>{changeTime.format(new Date(event.changed_at))}</small>
          {event.previous_owner_id && <p>De {person(event.previous_owner_id)}</p>}
          <p>
            {event.version === 0 ? '' : 'A '}
            {person(event.owner_id)}
          </p>
          <small>
            {event.changed_by
              ? 'Registró ' + person(event.changed_by)
              : 'Registro previo del sistema'}
          </small>
        </li>
      ))}
    </ol>
  )
}

function NewLot({
  data,
  save,
  done,
  cancel,
}: Pick<Props, 'data' | 'save'> & { done: (code: string) => void; cancel: () => void }) {
  const [value, setValue] = useState('')
  const [review, setReview] = useState(false)
  const [error, setError] = useState('')
  const code = value.trim().toUpperCase()
  function preview(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!/^[A-Z0-9][A-Z0-9-]{0,31}$/.test(code))
      return setError('Use letras, números y guiones. Empiece con una letra o un número.')
    if (data.lots.some((l) => l.code === code))
      return setError(
        'Ese código ya existe. Abra la ficha del lote para asignar o cambiar su titular.',
      )
    setReview(true)
  }
  async function create() {
    await save({ type: 'lot', code, owner_id: null })
    done(code)
  }
  return (
    <section className={styles.panel} aria-labelledby="create-lot-title">
      <h2 id="create-lot-title">Registrar lote</h2>
      <p>
        Use el código del plano o del documento de titularidad. Si el lote se vende, este código se
        conserva.
      </p>
      <form className={styles.stack} onSubmit={preview}>
        <label>
          Código del lote
          <input
            value={value}
            onChange={(e) => {
              setValue(e.target.value.toUpperCase())
              setError('')
            }}
            maxLength={32}
            autoComplete="off"
            placeholder="Ej. MZ01-L05"
            required
          />
        </label>
        <small>Hasta 32 caracteres. Use la misma nomenclatura para todos los lotes.</small>
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <button type="button" onClick={cancel}>
            Cancelar
          </button>
          <button disabled={!code} className={styles.primary}>
            Revisar código
          </button>
        </div>
      </form>
      {review && (
        <Review
          title={'¿Registrar el lote ' + code + '?'}
          action="Registrar lote"
          cancel={() => setReview(false)}
          confirm={create}
        >
          <p>
            El código será permanente. El lote quedará sin titular hasta que se asigne una cuenta
            verificada.
          </p>
        </Review>
      )}
    </section>
  )
}

type CardProps = Pick<Props, 'data' | 'save' | 'openOwners' | 'openPayments'> & {
  lot: Lot
  people: Map<string, Profile>
  done: (code: string, text: string) => void
}
function LotCard({ lot, people, data, save, openOwners, openPayments, done }: CardProps) {
  const [editing, setEditing] = useState(false)
  const [filter, setFilter] = useState('')
  const [nextId, setNext] = useState('')
  const [verified, setVerified] = useState(false)
  const [review, setReview] = useState(false)
  const [timeline, setTimeline] = useState(false)
  const current = lot.owner_id ? people.get(lot.owner_id) : null
  const chosen = people.get(nextId)
  const target = chosen && !chosen.is_admin && chosen.id !== lot.owner_id ? chosen : null
  const query = normalized(filter)
  const candidates = data.profiles.filter(
    (p) =>
      !p.is_admin &&
      p.id !== lot.owner_id &&
      (!query || normalized(p.name).includes(query) || normalized(p.email).includes(query)),
  )
  const totals =
    data.terms &&
    summarize(
      data.payments.filter((p) => p.lot_id === lot.id),
      data.terms,
    )
  function choose(id: string) {
    setNext(id)
    setVerified(false)
    setReview(false)
  }
  async function assign() {
    if (!target || !verified) throw new Error('Revise el destinatario antes de continuar.')
    await save({
      type: 'assign',
      lot_id: lot.id,
      owner_id: target.id,
      expected_version: lot.ownership_version,
    })
    setReview(false)
    setEditing(false)
    done(lot.code, 'Lote ' + lot.code + ' asignado a ' + target.name + '.')
  }
  return (
    <section className={styles.panel} aria-labelledby="lot-card-title">
      <div className={styles.bar}>
        <h2 id="lot-card-title" className={styles.cardCode}>
          <LandPlot size={23} />
          Lote {lot.code}
        </h2>
        <button type="button" onClick={() => openPayments(lot.id)}>
          <ReceiptText size={17} /> Ver pagos
        </button>
      </div>
      <div className={styles.detail}>
        <small>Titular actual</small>
        <strong>{current?.name ?? (lot.owner_id ? 'Cuenta no disponible' : 'Sin titular')}</strong>
        {current && <p>{current.email}</p>}
      </div>
      {totals && (
        <div className={styles.lotTotals}>
          <div>
            <small>Abonos confirmados</small>
            <strong>{pesos(totals.paid)}</strong>
          </div>
          <div>
            <small>Saldo del lote</small>
            <strong>{pesos(totals.balance)}</strong>
          </div>
          {totals.pending > 0 && <p>En revisión · {pesos(totals.pending)}</p>}
          {totals.credit > 0 && <p>Excedente · {pesos(totals.credit)}</p>}
        </div>
      )}
      {!editing ? (
        <button type="button" className={styles.primary} onClick={() => setEditing(true)}>
          {lot.owner_id ? <ArrowRightLeft size={17} /> : <UserPlus size={17} />}
          {lot.owner_id ? 'Cambiar titular' : 'Asignar titular'}
        </button>
      ) : (
        <div className={styles.stack}>
          <h3>{lot.owner_id ? 'Nuevo titular' : 'Asignar titular'}</h3>
          <label>
            Buscar cuenta por nombre o correo
            <input
              type="search"
              value={filter}
              placeholder="Nombre o correo electrónico"
              autoComplete="off"
              onChange={(e) => {
                setFilter(e.target.value)
                choose('')
              }}
            />
          </label>
          <div className={styles.directory + ' ' + styles.candidates}>
            {candidates.map((p) => (
              <button
                type="button"
                key={p.id}
                aria-label={p.name + ', ' + p.email}
                aria-pressed={nextId === p.id}
                onClick={() => choose(p.id)}
                className={styles.person}
              >
                <span>
                  <strong>{p.name}</strong>
                  <small>{p.email}</small>
                </span>
                {nextId === p.id && <Check size={18} />}
              </button>
            ))}
            {!candidates.length && (
              <p className={styles.empty}>
                No hay otras cuentas que coincidan. Si el propietario es nuevo, invítelo y espere a
                que confirme su correo y cree su contraseña personal.
              </p>
            )}
          </div>
          {target && (
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={verified}
                onChange={(e) => setVerified(e.target.checked)}
              />
              Verifiqué los documentos de titularidad del lote {lot.code} y el correo {target.email}
              .
            </label>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              onClick={() => {
                setEditing(false)
                choose('')
                setFilter('')
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!target || !verified}
              className={styles.primary}
              onClick={() => setReview(true)}
            >
              Revisar asignación
            </button>
          </div>
          <button type="button" onClick={openOwners}>
            Invitar a un propietario <ArrowRight size={16} />
          </button>
        </div>
      )}
      <button
        type="button"
        className={styles.historyToggle}
        onClick={() => setTimeline(!timeline)}
        aria-expanded={timeline}
      >
        <History size={16} /> Historial de titulares <ChevronRight size={16} />
      </button>
      {timeline && <Timeline lot={lot} people={people} />}
      {review && target && (
        <Review
          title={
            (lot.owner_id ? 'Cambiar titular del lote ' : 'Asignar titular al lote ') + lot.code
          }
          action={lot.owner_id ? 'Confirmar cambio' : 'Confirmar asignación'}
          cancel={() => setReview(false)}
          confirm={assign}
        >
          {lot.owner_id && (
            <div>
              <small>Titular saliente</small>
              <strong>{current?.name ?? 'Cuenta no disponible'}</strong>
              <p>{current?.email}</p>
            </div>
          )}
          <div className={styles.detail}>
            <small>Nuevo titular</small>
            <strong>{target.name}</strong>
            <p>{target.email}</p>
          </div>
          <p>
            El lote conserva su código, sus abonos y su saldo. El nuevo titular verá las fechas y
            los valores anteriores.
          </p>
          {lot.owner_id && (
            <p className={styles.caution}>
              El titular saliente perderá el acceso a este lote. Su cuenta y sus demás lotes se
              conservarán.
            </p>
          )}
        </Review>
      )}
    </section>
  )
}

export function AdminLots(props: Props) {
  const { data, selectedCode, selectCode } = props
  const [search, setSearch] = useState('')
  const [vacant, setVacant] = useState(false)
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const detail = useRef<HTMLDivElement>(null)
  const people = new Map(data.profiles.map((p) => [p.id, p]))
  const selected = data.lots.find((l) => l.code === selectedCode)
  const query = normalized(search)
  const matches = data.lots
    .filter((lot) => {
      if (vacant && lot.owner_id) return false
      const p = lot.owner_id && people.get(lot.owner_id)
      return (
        normalized(lot.code).includes(query) ||
        (p && [p.email, p.name].some((v) => normalized(v).includes(query)))
      )
    })
    .sort(
      (a, b) =>
        Number(b.code.toLowerCase() === query) - Number(a.code.toLowerCase() === query) ||
        codes.compare(a.code, b.code),
    )
  function show(code: string) {
    selectCode(code)
    setCreating(!code)
    setNotice(null)
    requestAnimationFrame(() => detail.current?.focus())
  }
  function finish(code: string, text: string) {
    setVacant(false)
    setSearch(code)
    show(code)
    setNotice({ error: false, text })
  }
  return (
    <div className={styles.columns + ' ' + styles.lotColumns}>
      <section className={styles.panel} aria-labelledby="directory-title">
        <div className={styles.bar}>
          <h2 id="directory-title">Directorio de lotes</h2>
          <button type="button" className={styles.primary} onClick={() => show('')}>
            <Plus size={17} /> Nuevo lote
          </button>
        </div>
        <div className={styles.search}>
          <Search size={18} aria-hidden />
          <input
            type="search"
            aria-label="Buscar por lote, nombre o correo"
            placeholder="Código, nombre o correo"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setCreating(false)
              setNotice(null)
              selectCode('')
            }}
          />
        </div>
        <div className={styles.bar}>
          <small>
            {matches.length} de {data.lots.length} {data.lots.length === 1 ? 'lote' : 'lotes'}
          </small>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={vacant}
              onChange={(e) => {
                setVacant(e.target.checked)
                setNotice(null)
                setCreating(false)
                selectCode('')
              }}
            />{' '}
            Solo sin titular
          </label>
        </div>
        <div className={styles.directory}>
          {matches.map((lot) => {
            const owner = lot.owner_id ? people.get(lot.owner_id) : null
            const holder = owner?.name ?? (lot.owner_id ? 'Cuenta no disponible' : 'Sin titular')
            return (
              <button
                type="button"
                key={lot.id}
                aria-label={['Lote ' + lot.code, holder, owner?.email].filter(Boolean).join(', ')}
                aria-pressed={lot.code === selectedCode}
                className={styles.person + ' ' + styles.lotButton}
                onClick={() => show(lot.code)}
              >
                <span>
                  <strong>Lote {lot.code}</strong>
                  <span>{holder}</span>
                  {owner && <small>{owner.email}</small>}
                </span>
                <ChevronRight size={18} />
              </button>
            )
          })}
          {!matches.length && (
            <p className={styles.empty}>
              {data.lots.length
                ? 'No hay lotes que coincidan con la búsqueda.'
                : 'Aún no hay lotes. Registre el primero con su código permanente.'}
            </p>
          )}
        </div>
      </section>
      <div className={styles.stack + ' ' + styles.lotDetail} ref={detail} tabIndex={-1}>
        <Feedback notice={notice} />
        {creating ? (
          <NewLot
            data={data}
            save={props.save}
            cancel={() => setCreating(false)}
            done={(code) =>
              finish(code, 'Lote ' + code + ' registrado. Ya puede asignar su titular.')
            }
          />
        ) : selected ? (
          <LotCard
            key={selected.id + ':' + selected.ownership_version}
            {...props}
            lot={selected}
            people={people}
            done={finish}
          />
        ) : (
          <section className={styles.panel}>
            <h2 className={styles.cardCode}>
              <LandPlot size={23} /> Ficha del lote
            </h2>
            <p>
              Seleccione un lote para consultar su titular, verificar los abonos o registrar un
              cambio de propietario.
            </p>
            <p className={styles.detail}>
              Si el nuevo titular aún no tiene cuenta, invítelo en Propietarios. Cuando active su
              cuenta, actualice la información y asígnelo al lote.
            </p>
          </section>
        )}
      </div>
    </div>
  )
}
