'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import styles from './Admin.module.css'

export type Notice = { error: boolean; text: string }

export function Feedback({ notice }: { notice: Notice | null }) {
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

export function Review({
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

export function message(error: unknown) {
  return error instanceof Error ? error.message : 'No se pudo guardar. Intente nuevamente.'
}

export function normalized(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}
