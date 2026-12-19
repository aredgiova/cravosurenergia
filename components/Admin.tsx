'use client'

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Ban,
  Check,
  CircleCheck,
  CircleAlert,
  ClipboardList,
  Inbox,
  LockKeyhole,
  Link2,
  MailPlus,
  Megaphone,
  ReceiptText,
  Search,
  UsersRound,
} from 'lucide-react'
import { dateLabel, pesos, type Payment } from '../lib/finance'
import { inviteOwner } from '../lib/invitations'
import { STAGES, type AdminAction, type PortalData } from '../lib/portal'
import { AdminInbox } from './AdminInbox'
import styles from './Admin.module.css'

type AdminProps = { data: PortalData; save: (action: AdminAction) => Promise<void> }
type Notice = { error: boolean; text: string }
type StatusChange = { payment: Payment; status: 'void' | 'confirmed' }
const tabs = [
  { label: 'Propietarios', icon: UsersRound },
  { label: 'Pagos', icon: ReceiptText },
  { label: 'Avances', icon: Megaphone },
  { label: 'Consultas', icon: Inbox },
]
const statusLabels = { pending: 'En revisión', confirmed: 'Confirmado', void: 'Anulado' }

function Feedback({ notice }: { notice: Notice | null }) {
  if (!notice) return null
  const Icon = notice.error ? CircleAlert : CircleCheck
  return (
    <p
      className={notice.error ? styles.error : styles.success}
      role={notice.error ? 'alert' : 'status'}
    >
      <Icon size={18} aria-hidden="true" /> {notice.text}
    </p>
  )
}

function Review({
  title,
  action,
  cancel,
  confirm,
  children,
  danger = false,
}: {
  title: string
  action: string
  cancel: () => void
  confirm: () => Promise<void>
  children: ReactNode
  danger?: boolean
}) {
  const modal = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Notice | null>(null)
  useEffect(() => {
    const el = modal.current!
    el.showModal()
    return () => el.close()
  }, [])

  async function handleConfirm() {
    if (busy) return
    setBusy(true)
    try {
      await confirm()
    } catch (err) {
      setError({ error: true, text: message(err) })
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={modal}
      className={styles.modal}
      aria-labelledby="admin-review"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) cancel()
      }}
    >
      <h3 id="admin-review">{title}</h3>
      {children}
      <Feedback notice={error} />
      <div className={styles.actions}>
        <button type="button" disabled={busy} onClick={cancel}>
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy}
          className={danger ? styles.destructive : styles.primary}
          onClick={handleConfirm}
        >
          {busy ? 'Guardando…' : action}
        </button>
      </div>
    </dialog>
  )
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'No se pudo guardar. Intente nuevamente.'
}

function normalized(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function InviteOwner({ profiles }: Pick<PortalData, 'profiles'>) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [verified, setVerified] = useState(false)
  const [review, setReview] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const fullName = name.trim().replace(/\s+/g, ' ')
  const address = email.trim().toLowerCase()
  const known = profiles.some((profile) => profile.email.toLowerCase() === address)

  function edit() {
    setVerified(false)
    setNotice(null)
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (review || !verified) return
    if (fullName.length < 2 || fullName.length > 90 || !/\p{L}/u.test(fullName)) {
      return setNotice({ error: true, text: 'Revise el nombre completo del propietario.' })
    }
    if (address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      return setNotice({ error: true, text: 'Escriba un correo electrónico válido.' })
    }
    if (known) {
      return setNotice({
        error: true,
        text: 'Este correo ya aparece en el directorio. Seleccione la cuenta para vincular el lote.',
      })
    }
    setNotice(null)
    setReview(true)
  }

  async function send() {
    if (!review || !verified || known) throw new Error('Revise la cuenta antes de continuar.')
    await inviteOwner(fullName, address)
    setNotice({
      error: false,
      text:
        'Invitación enviada a ' +
        address +
        '. Cuando confirme su ingreso, actualice el directorio para vincular el lote.',
    })
    setName('')
    setEmail('')
    setVerified(false)
    setReview(false)
  }

  return (
    <section className={styles.panel + ' ' + styles.invitation} aria-labelledby="invite-heading">
      <h2 id="invite-heading">
        <MailPlus size={21} aria-hidden="true" /> Invitar propietario
      </h2>
      <form className={styles.stack} onSubmit={preview}>
        <fieldset className={styles.inviteFields} disabled={review}>
          <label>
            Nombre completo
            <input
              value={name}
              required
              minLength={2}
              maxLength={90}
              autoComplete="off"
              onChange={(e) => {
                setName(e.target.value)
                edit()
              }}
            />
          </label>
          <label>
            Correo electrónico
            <input
              type="email"
              value={email}
              required
              maxLength={254}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => {
                setEmail(e.target.value)
                edit()
              }}
            />
          </label>
        </fieldset>
        <div className={styles.bar}>
          <label className={styles.check}>
            <input
              type="checkbox"
              required
              disabled={review || !fullName || !address}
              checked={verified}
              onChange={(e) => setVerified(e.target.checked)}
            />
            Verifiqué la identidad, el correo y la titularidad del propietario.
          </label>
          <button type="submit" disabled={review || !verified} className={styles.primary}>
            Revisar invitación
          </button>
        </div>
        <Feedback notice={notice} />
      </form>
      {review && (
        <Review
          title="¿Enviar la invitación a esta persona?"
          action="Enviar invitación"
          cancel={() => setReview(false)}
          confirm={send}
        >
          <div className={styles.detail}>
            <strong>{fullName}</strong>
            <p>{address}</p>
          </div>
          <p>
            Compruebe el correo. Quien reciba la invitación podrá activar la cuenta de propietario.
          </p>
        </Review>
      )}
    </section>
  )
}

function Owners({ data, save }: AdminProps) {
  const [search, setSearch] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [code, setCode] = useState('')
  const [verified, setVerified] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const query = normalized(search)
  const byOwner = new Map<string, string[]>()
  for (const lot of data.lots) {
    const codes = byOwner.get(lot.owner_id) ?? []
    codes.push(lot.code)
    byOwner.set(lot.owner_id, codes)
  }
  const profiles = data.profiles.filter((profile) =>
    [profile.name, profile.email, ...(byOwner.get(profile.id) ?? [])].some((value) =>
      normalized(value).includes(query),
    ),
  )
  const owner = profiles.find((profile) => profile.id === ownerId)
  const existing = byOwner.get(ownerId) ?? []

  function select(id: string) {
    setOwnerId(id)
    setCode('')
    setVerified(false)
    setNotice(null)
  }

  async function link(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!owner || !verified || busy) return
    if (!/^[A-Z0-9][A-Z0-9-]{0,31}$/.test(code)) {
      return setNotice({
        error: true,
        text: 'Use letras de la A a la Z, números y guiones. Empiece con una letra o un número.',
      })
    }
    if (data.lots.some((lot) => lot.code.toUpperCase() === code)) {
      return setNotice({
        error: true,
        text: 'Este lote ya está vinculado. Revise el código y la titularidad.',
      })
    }
    setBusy(true)
    setNotice(null)
    try {
      await save({ type: 'lot', owner_id: owner.id, code })
      setNotice({
        error: false,
        text: 'Lote ' + code + ' vinculado. Puede vincular otro a esta cuenta.',
      })
      setCode('')
      setVerified(false)
    } catch (err) {
      setNotice({ error: true, text: message(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.columns}>
      <InviteOwner profiles={data.profiles} />
      <section className={styles.panel}>
        <h2>Directorio de cuentas</h2>
        <div className={styles.search}>
          <Search aria-hidden="true" size={18} />
          <input
            type="search"
            placeholder="Nombre, correo o lote"
            aria-label="Buscar por nombre, correo o lote"
            value={search}
            disabled={busy}
            onChange={(e) => {
              setSearch(e.target.value)
              select('')
            }}
          />
        </div>
        <div className={styles.directory}>
          {profiles.map((profile) => (
            <button
              key={profile.id}
              className={styles.person}
              type="button"
              disabled={busy}
              onClick={() => select(profile.id)}
              aria-pressed={ownerId === profile.id}
            >
              <span>
                <strong>{profile.name || profile.email}</strong>
                {profile.name && <small>{profile.email}</small>}
                <small>{byOwner.get(profile.id)?.join(' · ') || 'Sin lotes vinculados'}</small>
              </span>
              {ownerId === profile.id && <CircleCheck size={20} aria-hidden="true" />}
            </button>
          ))}
          {!profiles.length && (
            <p className={styles.empty}>
              {query ? 'No hay coincidencias.' : 'Aún no hay cuentas registradas.'}
            </p>
          )}
        </div>
      </section>
      <section className={styles.panel}>
        <h2>Vincular lote</h2>
        {!owner ? (
          <p className={styles.empty}>
            Seleccione una cuenta del directorio. Si es un nuevo propietario, invítelo primero.
            Aparecerá en el directorio cuando confirme su ingreso.
          </p>
        ) : (
          <form onSubmit={link} className={styles.stack}>
            <div className={styles.detail}>
              <strong>{owner.name || owner.email}</strong>
              {owner.name && <small>{owner.email}</small>}
              <p>
                {existing.length
                  ? 'Lotes vinculados · ' + existing.join(' · ')
                  : 'Sin lotes vinculados'}
              </p>
            </div>
            <label>
              Código de lote
              <input
                value={code}
                autoComplete="off"
                required
                maxLength={32}
                disabled={busy}
                placeholder="Código según el documento"
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase())
                  setVerified(false)
                  setNotice(null)
                }}
              />
            </label>
            <label className={styles.check}>
              <input
                type="checkbox"
                required
                disabled={busy || !code}
                checked={verified}
                onChange={(e) => setVerified(e.target.checked)}
              />
              Verifiqué la identidad, el correo y la titularidad de este lote con los documentos del
              propietario.
            </label>
            <button className={styles.primary} disabled={busy || !verified || !code} type="submit">
              <Link2 size={17} aria-hidden="true" /> {busy ? 'Vinculando…' : 'Vincular lote'}
            </button>
            <Feedback notice={notice} />
          </form>
        )}
      </section>
    </div>
  )
}

function Payments({ data, save }: AdminProps) {
  const [lot, setLot] = useState('')
  const [filterLot, setFilterLot] = useState('')
  const [status, setStatus] = useState('')
  const [change, setChange] = useState<StatusChange | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [result, setResult] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const lots = new Map(data.lots.map((item) => [item.id, item.code]))
  const holder = data.lots.find((item) => item.id === lot)?.owner_id
  const owner = data.profiles.find((profile) => profile.id === holder)
  const filtered = data.payments
    .filter(
      (item) => (!filterLot || item.lot_id === filterLot) && (!status || item.status === status),
    )
    .sort((a, b) => b.paid_on.localeCompare(a.paid_on))
  const options = data.lots.map((item) => (
    <option key={item.id} value={item.id}>
      {item.code}
    </option>
  ))
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format(new Date())

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !lots.has(lot)) return
    const form = event.currentTarget
    const values = new FormData(form)
    const reference = String(values.get('reference') ?? '').trim()
    const amount = Number(values.get('amount'))
    const paid_on = String(values.get('date') ?? '')
    if (
      !reference ||
      reference.length > 60 ||
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > 2_147_483_647 ||
      !paid_on ||
      paid_on > today
    ) {
      return setNotice({
        error: true,
        text: 'Revise la referencia, la fecha y el valor en pesos enteros positivos.',
      })
    }
    setBusy(true)
    setNotice(null)
    setResult(null)
    try {
      await save({ type: 'payment', lot_id: lot, reference, amount, paid_on })
      setNotice({
        error: false,
        text: 'Pago de ' + pesos(amount) + ' en revisión para el lote ' + lots.get(lot) + '.',
      })
      setFilterLot(lot)
      setStatus('pending')
      form.reset()
      setLot('')
    } catch (err) {
      setNotice({ error: true, text: message(err) })
    } finally {
      setBusy(false)
    }
  }

  async function updateStatus() {
    if (!change) return
    await save({ type: 'status', id: change.payment.id, status: change.status })
    setResult({
      error: false,
      text:
        'Movimiento ' +
        change.payment.reference +
        (change.status === 'confirmed' ? ' confirmado.' : ' anulado.'),
    })
    setChange(null)
  }
  const confirming = change?.status === 'confirmed'
  return (
    <div className={styles.stack}>
      <section className={styles.panel}>
        <h2>Registrar pago</h2>
        {!data.lots.length ? (
          <p className={styles.empty}>
            Vincule un lote en Propietarios para registrar el primer pago.
          </p>
        ) : (
          <form className={styles.stack} onSubmit={register} onChange={() => setNotice(null)}>
            <fieldset disabled={busy} className={styles.fields}>
              <label>
                Lote
                <select value={lot} onChange={(e) => setLot(e.target.value)} required>
                  <option value="">Elija un lote</option>
                  {options}
                </select>
              </label>
              <label>
                Fecha de pago
                <input name="date" required type="date" max={today} />
              </label>
              <label>
                Valor en pesos
                <input
                  name="amount"
                  required
                  inputMode="numeric"
                  pattern="[0-9]+"
                  placeholder="Sin puntos ni comas"
                />
              </label>
              <label>
                Referencia bancaria
                <input name="reference" required maxLength={60} autoComplete="off" />
              </label>
            </fieldset>
            {owner && (
              <p className={styles.detail}>
                Titular del lote {lots.get(lot)} · {owner.name} · {owner.email}
              </p>
            )}
            <div className={styles.bar}>
              <p>El pago quedará en revisión hasta que lo concilie con el extracto.</p>
              <button type="submit" disabled={busy} className={styles.primary}>
                <ClipboardList size={18} aria-hidden="true" />
                {busy ? 'Registrando…' : 'Registrar pago'}
              </button>
            </div>
            <Feedback notice={notice} />
          </form>
        )}
      </section>
      <section className={styles.panel}>
        <div className={styles.bar}>
          <h2>Movimientos</h2>
          <div className={styles.filters}>
            <select
              aria-label="Filtrar movimientos por lote"
              value={filterLot}
              disabled={busy}
              onChange={(e) => {
                setFilterLot(e.target.value)
                setResult(null)
              }}
            >
              <option value="">Todos los lotes</option>
              {options}
            </select>
            <select
              aria-label="Filtrar movimientos por estado"
              value={status}
              disabled={busy}
              onChange={(e) => {
                setStatus(e.target.value)
                setResult(null)
              }}
            >
              <option value="">Todos los estados</option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Feedback notice={result} />
        <div className={styles.history}>
          {filtered.map((payment) => (
            <article key={payment.id} className={styles.row}>
              <div>
                <strong>Lote {lots.get(payment.lot_id) ?? 'sin identificar'}</strong>
                <small>{dateLabel(payment.paid_on)}</small>
                <small>Ref. {payment.reference}</small>
              </div>
              <div className={styles.amount}>
                <strong>{pesos(payment.amount)}</strong>
                <span className={styles[payment.status]}>{statusLabels[payment.status]}</span>
              </div>
              {payment.status !== 'void' && (
                <div className={styles.actions}>
                  {payment.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busy || !lots.has(payment.lot_id)}
                      onClick={() => setChange({ payment, status: 'confirmed' })}
                    >
                      <Check size={16} aria-hidden="true" /> Confirmar
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.cancel}
                    disabled={busy}
                    onClick={() => setChange({ payment, status: 'void' })}
                  >
                    <Ban size={15} aria-hidden="true" /> Anular
                  </button>
                </div>
              )}
            </article>
          ))}
          {!filtered.length && (
            <p className={styles.empty}>
              {data.payments.length
                ? 'No hay movimientos con estos filtros.'
                : 'Aún no hay pagos registrados.'}
            </p>
          )}
        </div>
      </section>
      {change && (
        <Review
          title={confirming ? '¿Ya concilió este pago?' : '¿Anular este movimiento?'}
          danger={!confirming}
          action={confirming ? 'Sí, concilié el pago' : 'Anular definitivamente'}
          confirm={updateStatus}
          cancel={() => setChange(null)}
        >
          <div className={styles.detail}>
            <strong>
              {pesos(change.payment.amount)} · Lote{' '}
              {lots.get(change.payment.lot_id) ?? 'sin identificar'}
            </strong>
            <p>
              Ref. {change.payment.reference} · {dateLabel(change.payment.paid_on)}
            </p>
          </div>
          <p>
            {confirming
              ? 'Compare el lote, la referencia, la fecha y el valor con el soporte y el extracto bancario. Al confirmar se aplicará el abono al lote.'
              : 'El registro permanecerá en el historial como anulado y quedará fuera del cálculo del saldo. Esta acción es irreversible.'}
          </p>
        </Review>
      )}
    </div>
  )
}

function Updates({ data, save }: AdminProps) {
  const [draft, setDraft] = useState<Extract<AdminAction, { type: 'news' }> | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const form = useRef<HTMLFormElement>(null)
  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const stage = Number(values.get('stage'))
    const title = String(values.get('title') ?? '').trim()
    const body = String(values.get('body') ?? '').trim()
    if (
      !STAGES[stage] ||
      title.length < 5 ||
      title.length > 110 ||
      body.length < 12 ||
      body.length > 1600
    ) {
      return setNotice({
        error: true,
        text: 'Elija una etapa. Use de 5 a 110 caracteres en el título y de 12 a 1.600 en el mensaje.',
      })
    }
    const copy = (title + '\n' + body).replace(/(?:\$|COP)\s*[\d.,]+/gi, '')
    if (
      /@|(?:\d[ -]?){7,}|\b(?:c[eé]dula|cuenta|lote)\s*(?:n[.º°]?)?\s*#?\s*[a-z]*-?\d/i.test(copy)
    ) {
      return setNotice({
        error: true,
        text: 'Retire correos, teléfonos e identificadores personales. Ante los valores en pesos, escriba $.',
      })
    }
    setDraft({ type: 'news', stage, title, body })
  }
  async function publish() {
    if (!draft) return
    await save(draft)
    form.current?.reset()
    setDraft(null)
    setNotice({ error: false, text: 'Avance publicado y etapa actualizada.' })
  }
  return (
    <div className={styles.columns}>
      <section className={styles.panel}>
        <h2>Publicar avance</h2>
        <form
          className={styles.stack}
          ref={form}
          onSubmit={preview}
          onChange={() => setNotice(null)}
        >
          <p className={styles.caution}>
            <LockKeyhole size={18} aria-hidden="true" /> Solo las personas con sesión iniciada
            podrán leer este anuncio. Incluya solo información general del proyecto. Omita nombres,
            lotes, contactos y pagos individuales.
          </p>
          <label>
            Etapa del proyecto
            <select required name="stage" defaultValue="">
              <option value="" disabled>
                Seleccione una etapa
              </option>
              {STAGES.map((stage, i) => (
                <option key={stage} value={i}>
                  {stage}
                </option>
              ))}
            </select>
          </label>
          <label>
            Título
            <input required name="title" minLength={5} maxLength={110} />
          </label>
          <label>
            Mensaje
            <textarea required name="body" minLength={12} maxLength={1600} rows={6} />
          </label>
          <button className={styles.primary} type="submit">
            Revisar publicación
          </button>
          <Feedback notice={notice} />
        </form>
      </section>
      <section className={styles.panel}>
        <h2>Avances publicados</h2>
        <div className={styles.history}>
          {[...data.updates]
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
            .map((item) => (
              <article key={item.id} className={styles.post}>
                <small>
                  {dateLabel(item.created_at)} · {STAGES[item.stage]}
                </small>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          {!data.updates.length && <p className={styles.empty}>Aún no hay avances publicados.</p>}
        </div>
      </section>
      {draft && (
        <Review
          title="¿Publicar para todos los usuarios del portal?"
          action="Publicar avance"
          cancel={() => setDraft(null)}
          confirm={publish}
        >
          <article className={styles.post}>
            <small>{STAGES[draft.stage]}</small>
            <h3>{draft.title}</h3>
            <p>{draft.body}</p>
          </article>
          <p>
            Al publicar, confirma que revisó el contenido, que no contiene datos personales y que la
            etapa es correcta.
          </p>
        </Review>
      )}
    </div>
  )
}

export function Admin(props: AdminProps) {
  const [section, setSection] = useState(0)
  return (
    <div className={styles.admin}>
      <nav className={styles.tabs} aria-label="Secciones de administración">
        {tabs.map(({ label, icon: Icon }, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={section === index}
            onClick={() => setSection(index)}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
      {section === 0 ? (
        <Owners {...props} />
      ) : section === 1 ? (
        <Payments {...props} />
      ) : section === 2 ? (
        <Updates {...props} />
      ) : (
        <AdminInbox />
      )}
    </div>
  )
}
