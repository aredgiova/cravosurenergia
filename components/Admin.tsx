'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Ban,
  Check,
  LandPlot,
  ClipboardList,
  Copy,
  Inbox,
  KeyRound,
  LockKeyhole,
  MailPlus,
  Megaphone,
  ReceiptText,
  Search,
  UsersRound,
} from 'lucide-react'
import { dateLabel, pesos, type Payment } from '../lib/finance'
import { inviteOwner, type OwnerInvitation } from '../lib/invitations'
import { STAGES, type AdminAction, type PortalData } from '../lib/portal'
import { AdminInbox } from './AdminInbox'
import { AdminLots } from './AdminLots'
import { Feedback, Review, message, normalized, type Notice } from './AdminShared'
import styles from './Admin.module.css'

type AdminProps = { data: PortalData; save: (action: AdminAction) => Promise<void> }
type StatusChange = { payment: Payment; status: 'void' | 'confirmed' }
const tabs = [
  { label: 'Lotes', icon: LandPlot },
  { label: 'Propietarios', icon: UsersRound },
  { label: 'Pagos', icon: ReceiptText },
  { label: 'Avances', icon: Megaphone },
  { label: 'Consultas', icon: Inbox },
] as const
const statusLabels = { pending: 'En revisión', confirmed: 'Confirmado', void: 'Anulado' }

type Delivery = OwnerInvitation & { address: string }

function InitialKey({ delivery, dismiss }: { delivery: Delivery; dismiss: () => void }) {
  const [copy, setCopy] = useState<Notice | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
    window.addEventListener('pagehide', dismiss)
    return () => window.removeEventListener('pagehide', dismiss)
  }, [dismiss])

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(delivery.initialKey)
      setCopy({
        error: false,
        text: 'Clave copiada. Bórrela del portapapeles después de entregarla.',
      })
    } catch {
      setCopy({
        error: true,
        text: 'No se pudo copiar la clave. Selecciónela y cópiela manualmente.',
      })
    }
  }

  return (
    <section
      className={styles.panel + ' ' + styles.invitation}
      aria-labelledby="initial-key-heading"
    >
      <h2 id="initial-key-heading" ref={heading} tabIndex={-1}>
        <KeyRound size={21} aria-hidden="true" /> Clave inicial
      </h2>
      <p role="status">
        {delivery.renewed ? 'Clave renovada para ' : 'Invitación enviada a '}
        <strong>{delivery.address}</strong>.
        {delivery.renewed && ' El correo ya está confirmado. No se envió otra invitación.'}
      </p>
      <div className={styles.keyBox}>
        <code translate="no">{delivery.initialKey}</code>
        <button type="button" onClick={copyKey}>
          <Copy size={17} aria-hidden="true" /> Copiar clave
        </button>
      </div>
      <Feedback notice={copy} />
      <p>
        Entregue esta clave al propietario por un canal distinto del correo, tras verificar su
        identidad. Es de un solo uso, vence en 24 horas y solo se muestra aquí.
      </p>
      {delivery.renewed && (
        <p>
          Si el propietario cerró la activación, puede usar «Olvidé mi contraseña» para recibir otro
          enlace y continuar con esta clave.
        </p>
      )}
      <div className={styles.bar}>
        <p>Cuando el propietario cree su contraseña, actualice el directorio y asigne el lote.</p>
        <button type="button" onClick={dismiss} className={styles.primary}>
          Ocultar y finalizar
        </button>
      </div>
    </section>
  )
}

function InviteOwner({ profiles }: Pick<PortalData, 'profiles'>) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [verified, setVerified] = useState(false)
  const [review, setReview] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [delivery, setDelivery] = useState<Delivery | null>(null)
  const dismiss = useCallback(() => setDelivery(null), [])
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
        text: 'Este correo ya aparece en el directorio. Seleccione su lote en Lotes para asignar la cuenta.',
      })
    }
    setNotice(null)
    setReview(true)
  }

  async function send() {
    if (!review || !verified || known) throw new Error('Revise la cuenta antes de continuar.')
    const result = await inviteOwner(fullName, address)
    setDelivery({ ...result, address })
    setName('')
    setEmail('')
    setVerified(false)
    setReview(false)
  }

  if (delivery) return <InitialKey delivery={delivery} dismiss={dismiss} />

  return (
    <section className={styles.panel + ' ' + styles.invitation} aria-labelledby="invite-heading">
      <h2 id="invite-heading">
        <MailPlus size={21} aria-hidden="true" /> Invitar propietario
      </h2>
      <p>
        El propietario recibirá un enlace por correo. Usted verá la clave inicial para entregársela
        por otro canal. Para renovar una clave pendiente, use el mismo correo.
      </p>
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
            Compruebe el correo. El propietario deberá confirmar el enlace y cambiar la clave
            inicial por una contraseña personal.
          </p>
          <p className={styles.caution}>
            Si la activación quedó pendiente, se reemplazará la clave anterior. Si el correo ya está
            confirmado, solo se renovará la clave.
          </p>
        </Review>
      )}
    </section>
  )
}

function Owners({ data, viewLot }: { data: PortalData; viewLot: (code: string) => void }) {
  const [search, setSearch] = useState('')
  const query = normalized(search)
  const byOwner = new Map<string, string[]>()
  for (const lot of data.lots) {
    if (!lot.owner_id) continue
    const codes = byOwner.get(lot.owner_id) ?? []
    codes.push(lot.code)
    byOwner.set(lot.owner_id, codes)
  }
  const profiles = data.profiles.filter(
    (profile) =>
      !profile.is_admin &&
      [profile.name, profile.email, ...(byOwner.get(profile.id) ?? [])].some((value) =>
        normalized(value).includes(query),
      ),
  )
  return (
    <div className={styles.stack}>
      <InviteOwner profiles={data.profiles} />
      <section className={styles.panel}>
        <h2>Directorio de cuentas</h2>
        <p>
          Las cuentas aparecen cuando el propietario confirma su correo y crea su contraseña
          personal. La asignación y los cambios de titular se realizan en Lotes.
        </p>
        <div className={styles.search}>
          <Search aria-hidden="true" size={18} />
          <input
            type="search"
            placeholder="Nombre, correo o lote"
            aria-label="Buscar por nombre, correo o lote"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className={styles.directory}>
          {profiles.map((profile) => (
            <div key={profile.id} className={styles.profileRow}>
              <div>
                <strong>{profile.name}</strong>
                <small>{profile.email}</small>
              </div>
              <div className={styles.actions}>
                {byOwner.get(profile.id)?.map((code) => (
                  <button key={code} type="button" onClick={() => viewLot(code)}>
                    <LandPlot size={16} /> Lote {code}
                  </button>
                )) ?? <small>Sin lotes asignados</small>}
              </div>
            </div>
          ))}
          {!profiles.length && (
            <p className={styles.empty}>
              {query ? 'No hay coincidencias.' : 'Aún no hay propietarios con cuenta activa.'}
            </p>
          )}
        </div>
      </section>
    </div>
  )
}

function Payments({ data, save, initialLot }: AdminProps & { initialLot: string }) {
  const [lot, setLot] = useState(initialLot)
  const [filterLot, setFilterLot] = useState(initialLot)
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
        <p>
          Transcriba el abono del extracto bancario. Use la fecha en que se hizo el pago, aunque lo
          registre hoy. El portal no se sincroniza con el banco.
        </p>
        {!data.lots.length ? (
          <p className={styles.empty}>
            Registre un lote en Lotes antes de ingresar el primer pago.
          </p>
        ) : (
          <form className={styles.stack} onSubmit={register} onChange={() => setNotice(null)}>
            <fieldset disabled={busy} className={styles.fields}>
              <label>
                Lote
                <select
                  value={lot}
                  onChange={(e) => {
                    setLot(e.target.value)
                    setFilterLot(e.target.value)
                    setStatus('')
                  }}
                  required
                >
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
            {lot && !owner && (
              <p className={styles.caution}>
                El lote {lots.get(lot)} está sin titular. Revise el código antes de registrar el
                pago.
              </p>
            )}
            {owner && (
              <p className={styles.detail}>
                Titular del lote {lots.get(lot)} · {owner.name} · {owner.email}
              </p>
            )}
            <div className={styles.bar}>
              <p>
                El abono aparecerá en revisión. Confírmelo en Movimientos una vez verificado el
                extracto.
              </p>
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
  const [section, setSection] = useState<(typeof tabs)[number]['label']>('Lotes')
  const [selectedCode, setSelectedCode] = useState('')
  const [paymentLot, setPaymentLot] = useState('')
  return (
    <div className={styles.admin}>
      <nav className={styles.tabs} aria-label="Secciones de administración">
        {tabs.map(({ label, icon: Icon }) => (
          <button
            key={label}
            type="button"
            aria-pressed={section === label}
            onClick={() => {
              setPaymentLot('')
              setSection(label)
            }}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
      {section === 'Lotes' ? (
        <AdminLots
          {...props}
          selectedCode={selectedCode}
          selectCode={setSelectedCode}
          openPayments={(id) => {
            setPaymentLot(id)
            setSection('Pagos')
          }}
          openOwners={() => setSection('Propietarios')}
        />
      ) : section === 'Propietarios' ? (
        <Owners
          data={props.data}
          viewLot={(code) => {
            setSelectedCode(code)
            setSection('Lotes')
          }}
        />
      ) : section === 'Pagos' ? (
        <Payments {...props} initialLot={paymentLot} />
      ) : section === 'Avances' ? (
        <Updates {...props} />
      ) : (
        <AdminInbox />
      )}
    </div>
  )
}
