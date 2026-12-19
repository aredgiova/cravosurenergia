'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, CheckCircle2, ChevronDown, ShieldCheck, X } from 'lucide-react'
import { topics, validateContact, type Topic } from '../../lib/contact'
import { configured, supabaseKey, supabaseUrl } from '../../utils/supabase/config'
import styles from './page.module.css'

export function ContactForm({ topic }: { topic: Topic | '' }) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)
  const [ready, setReady] = useState(false)
  const privacy = useRef<HTMLDialogElement>(null)
  const result = useRef<HTMLHeadingElement>(null)
  const name = useRef<HTMLInputElement>(null)
  const sending = useRef(false)
  useEffect(() => setReady(true), [])
  useEffect(() => {
    if (sent) result.current?.focus()
  }, [sent])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending.current) return
    const fields = new FormData(event.currentTarget)
    const payload = validateContact({
      ...Object.fromEntries(fields),
      consent: fields.has('consent'),
    })
    if (!payload) {
      setError(
        'Revise su nombre, el correo y el tema. Escriba al menos 10 caracteres en el mensaje y autorice el uso de sus datos.',
      )
      return
    }
    sending.current = true
    setPending(true)
    setError('')
    try {
      if (!configured) throw new Error()
      const response = await fetch(supabaseUrl + '/functions/v1/recibir-consulta', {
        method: 'POST',
        headers: { apikey: supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      })
      if (response.status === 429) {
        setError(
          'Esta consulta se repitió o se alcanzó el límite de envíos. Espere unos minutos antes de volver a intentarlo.',
        )
      } else if (response.status === 201 && (await response.json()).received === true) {
        setSent(true)
      } else throw new Error()
    } catch {
      setError(
        'No pudimos confirmar el envío. Conservamos el texto en esta página para que pueda intentarlo de nuevo.',
      )
    } finally {
      sending.current = false
      setPending(false)
    }
  }

  if (sent)
    return (
      <div className={styles.success} role="status">
        <CheckCircle2 size={50} strokeWidth={1.6} />
        <h2 tabIndex={-1} ref={result}>
          Recibimos su consulta
        </h2>
        <p>
          Gracias por escribir a Cravo Sur Energía. Nuestro equipo revisará el mensaje y le
          responderá al correo que indicó.
        </p>
        <button
          className={styles.submit}
          onClick={() => {
            setSent(false)
            requestAnimationFrame(() => name.current?.focus())
          }}
        >
          Enviar otra consulta <ArrowRight size={19} />
        </button>
      </div>
    )
  return (
    <div className={styles.contact}>
      <h2>Envíenos una consulta</h2>
      <p>Todos los campos son obligatorios.</p>
      <noscript>Active JavaScript para enviar el formulario.</noscript>
      <form method="post" onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={!ready || pending}>
          <label className={styles.field}>
            Nombre y apellido
            <input
              ref={name}
              name="name"
              autoComplete="name"
              required
              minLength={2}
              maxLength={100}
              placeholder="Su nombre completo"
            />
          </label>
          <label className={styles.field}>
            Correo electrónico
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder="nombre@ejemplo.com"
            />
          </label>
          <label className={styles.field}>
            Tema de la consulta
            <span className={styles.select}>
              <select name="topic" defaultValue={topic} required>
                <option value="" disabled>
                  Seleccione un tema
                </option>
                {Object.entries(topics).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <ChevronDown size={19} aria-hidden />
            </span>
          </label>
          <label className={styles.field}>
            Mensaje
            <textarea
              name="message"
              required
              rows={4}
              minLength={10}
              maxLength={2000}
              placeholder="Cuéntenos qué necesita y en qué municipio se ubica su proyecto."
            />
          </label>
          <input
            name="website"
            type="text"
            hidden
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
          />
          <div className={styles.consent}>
            <input id="contact-consent" type="checkbox" name="consent" required />
            <div>
              <label htmlFor="contact-consent">
                Autorizo a Cravo Sur Energía a usar mis datos para responder a mi consulta.
              </label>{' '}
              <button type="button" onClick={() => privacy.current?.showModal()}>
                Aviso de privacidad
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <button className={styles.submit} type="submit" disabled={!ready || pending}>
            {pending ? 'Enviando…' : 'Enviar consulta'} <ArrowRight size={19} />
          </button>
        </fieldset>
      </form>
      <dialog className={styles.privacy} ref={privacy} aria-labelledby="privacy-title">
        <div>
          <ShieldCheck size={27} />
          <button type="button" aria-label="Cerrar aviso" onClick={() => privacy.current?.close()}>
            <X />
          </button>
        </div>
        <h2 id="privacy-title">Aviso de privacidad</h2>
        <p>
          CRAVO SUR ENERGIA S.A.S, en Yopal, Casanare, es responsable del tratamiento de los datos
          de este formulario.
        </p>
        <p>
          Guardamos su nombre, correo, tema, mensaje y autorización para responder y dar seguimiento
          a su consulta. Solo la administración puede ver los mensajes en el portal. Usamos un
          identificador temporal para limitar envíos repetidos.
        </p>
        <p>
          Evite incluir contraseñas, números de identificación o información sensible. Este
          formulario no lo suscribe a publicidad.
        </p>
        <p>
          Para conocer, actualizar, corregir o solicitar la eliminación de sus datos, consultar su
          autorización o revocarla, use este mismo formulario con el tema «Otra consulta».
        </p>
      </dialog>
    </div>
  )
}
