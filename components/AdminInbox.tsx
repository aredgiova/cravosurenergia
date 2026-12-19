'use client'

import { useEffect, useState } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight, Mail, RefreshCw, Undo2 } from 'lucide-react'
import { isTopic, topics, type Contact } from '../lib/contact'
import { db } from '../lib/database'
import styles from './Admin.module.css'

type Inquiry = Omit<Contact, 'consent'> & {
  id: string
  created_at: string
  handled: boolean
}
type Page = { rows: Inquiry[]; count: number }
const pageSize = 10
const date = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Bogota',
})

// Solo se admite un destinatario. El remitente no puede añadir cabeceras ni el cuerpo del correo.
function replyTo(email: string) {
  if (email.length > 254 || !/^[a-z0-9_+.'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email))
    return null
  const [local, domain] = email.split('@')
  return 'mailto:' + encodeURIComponent(local) + '@' + domain
}

async function verifiedClient() {
  if (!db) throw new Error('Sin conexión')
  const { data, error } = await db.auth.mfa.getAuthenticatorAssuranceLevel()
  if (error || data?.currentLevel !== 'aal2') throw new Error('Se requiere el segundo factor.')
  // RLS comprueba el rol de administración y el segundo factor en cada operación.
  return db
}

export function AdminInbox() {
  const [page, setPage] = useState(0)
  const [reload, setReload] = useState(0)
  const [result, setResult] = useState<Page | null>(null)
  const [failure, setFailure] = useState(false)
  const [saving, setSaving] = useState('')
  const [failedId, setFailedId] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setResult(null)
    setFailure(false)
    setFailedId('')
    async function load() {
      const client = await verifiedClient()
      if (signal.aborted) return
      const from = page * pageSize
      const { data, count, error } = await client
        .from('contact_messages')
        .select('id,name,email,topic,message,created_at,handled', { count: 'exact' })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, from + pageSize - 1)
        .abortSignal(signal)
      if (signal.aborted) return
      if (page > 0 && error?.code === 'PGRST103') {
        setPage(0)
        return
      }
      if (error || !data || count === null) throw new Error()
      if (page > 0 && !data.length) setPage(0)
      else setResult({ rows: data, count })
    }
    load().catch(() => {
      if (!signal.aborted) setFailure(true)
    })
    return () => controller.abort()
  }, [page, reload])

  async function toggle(row: Inquiry) {
    if (saving) return
    setSaving(row.id)
    setFailedId('')
    try {
      const client = await verifiedClient().catch(() => null)
      if (!client) {
        setResult(null)
        setFailure(true)
        return
      }
      const { data, error } = await client
        .from('contact_messages')
        .update({ handled: !row.handled })
        .eq('id', row.id)
        .eq('handled', row.handled)
        .select('id,handled')
        .single()
      if (error || data?.id !== row.id || data.handled !== !row.handled) throw new Error()
      setResult(
        (current) =>
          current && {
            ...current,
            rows: current.rows.map((item) =>
              item.id === row.id ? { ...item, handled: data.handled } : item,
            ),
          },
      )
    } catch {
      setFailedId(row.id)
    } finally {
      setSaving('')
    }
  }

  const loading = !result && !failure
  const pages = result ? Math.ceil(result.count / pageSize) : 0
  return (
    <section className={styles.panel} aria-labelledby="inbox-title" aria-busy={loading}>
      <div className={styles.bar}>
        <h2 id="inbox-title">Consultas recibidas</h2>
        <button
          type="button"
          onClick={() => setReload((n) => n + 1)}
          disabled={loading || !!saving}
        >
          <RefreshCw size={17} aria-hidden="true" /> Recargar
        </button>
      </div>
      {loading && <p role="status">Cargando consultas…</p>}
      {failure && (
        <p role="alert" className={styles.error}>
          No se pudieron cargar las consultas. Verifique su sesión y vuelva a intentarlo.
        </p>
      )}
      {result?.count === 0 && <p className={styles.empty}>Aún no hay consultas.</p>}
      {!!result?.count && (
        <div>
          {result.rows.map((row) => {
            const href = replyTo(row.email)
            return (
              <details className={styles.inquiry} key={row.id}>
                <summary>
                  <span>
                    <strong>{row.name}</strong>
                    <small>{isTopic(row.topic) ? topics[row.topic] : topics.otro}</small>
                  </span>
                  <time dateTime={row.created_at}>{date.format(new Date(row.created_at))}</time>
                  <span
                    className={
                      styles.inquiryStatus + ' ' + (row.handled ? styles.confirmed : styles.pending)
                    }
                  >
                    {row.handled ? 'Atendida' : 'Pendiente'}
                  </span>
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <div className={styles.inquiryBody}>
                  <strong>{row.email}</strong>
                  <p>{row.message}</p>
                  <div className={styles.actions}>
                    {href ? (
                      <a href={href}>
                        <Mail size={17} aria-hidden="true" /> Responder por correo
                      </a>
                    ) : (
                      <small>Revise la dirección antes de responder.</small>
                    )}
                    <button
                      type="button"
                      className={row.handled ? undefined : styles.primary}
                      disabled={!!saving}
                      onClick={() => toggle(row)}
                    >
                      {row.handled ? (
                        <Undo2 size={17} aria-hidden="true" />
                      ) : (
                        <Check size={17} aria-hidden="true" />
                      )}
                      {saving === row.id
                        ? 'Guardando…'
                        : row.handled
                          ? 'Marcar pendiente'
                          : 'Marcar atendida'}
                    </button>
                  </div>
                  {failedId === row.id && (
                    <p role="alert" className={styles.error}>
                      No se pudo cambiar el estado. Recargue las consultas y vuelva a intentarlo.
                    </p>
                  )}
                </div>
              </details>
            )
          })}
        </div>
      )}
      {pages > 1 && (
        <nav aria-label="Páginas de consultas" className={styles.bar}>
          <button type="button" disabled={!!saving || !page} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={17} aria-hidden="true" /> Anterior
          </button>
          <small>
            Página {page + 1} de {pages}
          </small>
          <button
            type="button"
            disabled={!!saving || page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            Siguiente <ChevronRight size={17} aria-hidden="true" />
          </button>
        </nav>
      )}
    </section>
  )
}
