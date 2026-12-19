'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ShieldCheck } from 'lucide-react'
import { db } from '../lib/database'
import styles from './AdminMfa.module.css'

const issuer = 'Cravo Sur Energía'
const friendlyName = issuer + ' · Administración'
type Setup = { step: 'setup'; pending?: string }
type View =
  | { step: 'loading' | 'reload' | 'verified' }
  | Setup
  | {
      step: 'code'
      factorId: string
      qr?: string
      choices?: { id: string; friendly_name?: string }[]
    }

// Supabase entrega el SVG en una URL de datos sin escapar. Nunca use un servicio externo para el QR.
function localQr(value: string) {
  const svg = value.replace(/^data:image\/svg\+xml;(?:utf-?8|charset=utf-8),/i, '')
  const start = svg.indexOf('<svg')
  if (start < 0 || !svg.trimEnd().endsWith('</svg>')) throw new Error()
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.slice(start))
}

export function AdminMfa({ onVerified }: { onVerified: () => void }) {
  const [view, setView] = useState<View>({ step: 'loading' })
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const serial = useRef(0)

  const inspect = useCallback(async (start?: Setup) => {
    const request = ++serial.current
    setError('')
    setCode('')
    setBusy(true)
    try {
      if (!db) throw new Error()
      const mfa = db.auth.mfa
      const { data, error } = await mfa.listFactors()
      if (serial.current !== request) return
      if (error || !data) throw new Error()
      if (data.totp.length) {
        setView({ step: 'code', factorId: data.totp[0].id, choices: data.totp })
        return
      }
      if (data.all.some((factor) => factor.status === 'verified')) {
        setView({ step: 'reload' })
        setError(
          'Su cuenta usa otro método de verificación. Consulte con el responsable de seguridad.',
        )
        return
      }
      const pending = data.all.find(
        (f) =>
          f.factor_type === 'totp' && f.status === 'unverified' && f.friendly_name === friendlyName,
      )?.id
      // Solo se reinicia la vinculación pendiente que el operador vio y aceptó reemplazar.
      if (!start || start.pending !== pending) {
        setView({ step: 'setup', pending })
        return
      }
      if (pending) {
        const removed = await mfa.unenroll({ factorId: pending })
        if (removed.error) throw new Error()
        if (serial.current !== request) return
      }
      const enrollment = await mfa.enroll({ factorType: 'totp', issuer, friendlyName })
      if (serial.current !== request) return
      if (enrollment.error || !enrollment.data) throw new Error()
      setView({
        step: 'code',
        factorId: enrollment.data.id,
        qr: localQr(enrollment.data.totp.qr_code),
      })
    } catch {
      if (serial.current !== request) return
      setView({ step: 'reload' })
      setError('No se pudo preparar la verificación. Revise la conexión e intente de nuevo.')
    } finally {
      if (serial.current === request) setBusy(false)
    }
  }, [])

  useEffect(() => {
    void inspect()
    return () => {
      serial.current++
    }
  }, [inspect])

  async function verify(event: FormEvent) {
    event.preventDefault()
    if (!db || busy || view.step !== 'code' || !/^\d{6}$/.test(code)) return
    const request = ++serial.current
    setBusy(true)
    setError('')
    try {
      const { data, error } = await db.auth.mfa.challengeAndVerify({
        factorId: view.factorId,
        code,
      })
      if (serial.current !== request) return
      if (error?.code === 'mfa_factor_not_found') {
        setView({ step: 'reload' })
        setError('La vinculación ya no está disponible. Vuelva a consultar sus dispositivos.')
        return
      }
      if (error?.status === 429) {
        setError('Se alcanzó el límite de intentos. Espere unos minutos antes de volver a probar.')
        return
      }
      if (error || !data) throw new Error()
      setView({ step: 'verified' })
      onVerified()
    } catch {
      if (serial.current === request) {
        setError(
          'No se pudo validar el código. Revise la conexión y escriba el siguiente código de la aplicación.',
        )
      }
    } finally {
      if (serial.current === request) {
        setCode('')
        setBusy(false)
      }
    }
  }

  return (
    <section className={'panel stack screen-only ' + styles.card} aria-labelledby="mfa-title">
      <div className="card-title">
        <span className="ic">
          <ShieldCheck aria-hidden="true" />
        </span>
        <h2 id="mfa-title">Verificación en dos pasos</h2>
      </div>
      {view.step === 'loading' && <p role="status">Consultando sus dispositivos…</p>}
      {view.step === 'verified' && <p role="status">Acceso confirmado. Abriendo Administración…</p>}
      {view.step === 'setup' && (
        <>
          <p>
            Para entrar a Administración, vincule una aplicación de autenticación en su celular.
            Puede usar Google Authenticator o Microsoft Authenticator.
          </p>
          {view.pending && (
            <p className="notice">
              Hay una vinculación pendiente. Al reiniciarla, el código QR anterior dejará de
              funcionar.
            </p>
          )}
          <button className="btn" disabled={busy} onClick={() => inspect(view)}>
            {busy ? 'Preparando…' : view.pending ? 'Reiniciar vinculación' : 'Vincular aplicación'}
          </button>
        </>
      )}
      {view.step === 'code' && (
        <form className="stack" onSubmit={verify}>
          {view.qr ? (
            <>
              <p>
                En su aplicación de autenticación, agregue una cuenta y escanee el código QR. Si
                está en el celular, abra el portal en otro dispositivo para escanearlo.
              </p>
              <img
                className={styles.qr}
                src={view.qr}
                alt="Código QR para vincular Cravo Sur Energía"
                draggable={false}
              />
              <p className="small">
                Mantenga este código QR en privado. No lo comparta ni guarde capturas.
              </p>
            </>
          ) : (
            <p>
              Para acceder a Administración, abra su aplicación de autenticación y consulte el
              código de Cravo Sur Energía.
            </p>
          )}
          {view.choices && view.choices.length > 1 && (
            <label>
              Aplicación vinculada
              <select
                value={view.factorId}
                disabled={busy}
                onChange={(e) => {
                  setView({ ...view, factorId: e.target.value })
                  setError('')
                  setCode('')
                }}
              >
                {view.choices.map((factor, i) => (
                  <option key={factor.id} value={factor.id}>
                    {factor.friendly_name || 'Aplicación ' + (i + 1)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Código de 6 dígitos
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              value={code}
              required
              disabled={busy}
              onChange={(e) => {
                const next = e.target.value.replace(/\s/g, '')
                if (/^\d{0,6}$/.test(next)) setCode(next)
              }}
            />
          </label>
          <button className="btn" disabled={busy || code.length !== 6}>
            {busy ? 'Verificando…' : 'Verificar y entrar'}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {view.step === 'reload' && (
        <button className="btn" disabled={busy} onClick={() => inspect()}>
          Reintentar
        </button>
      )}
      <p className="note">
        Si perdió su dispositivo, comuníquese con el responsable de seguridad de Cravo Sur Energía
        para verificar su identidad y recuperar el acceso. Nunca comparta sus códigos.
      </p>
    </section>
  )
}
