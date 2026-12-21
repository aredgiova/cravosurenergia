'use client'

import { useState, type FormEvent } from 'react'
import { db } from '../lib/database'

// Solo se admite el código PKCE del retorno de recuperación. No se navega
// a la dirección pegada ni se aceptan enlaces de correo o sesiones implícitas.
const recoveryCode =
  /^(?:(?:http:\/\/localhost:3000|https:\/\/www\.cravosurenergia\.com)\/?\?code=)?([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})#?$/i

export function RecoveryReturn() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function resume(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!db || busy) return
    const field = e.currentTarget.elements.namedItem('return-code') as HTMLInputElement
    const code = recoveryCode.exec(field.value.trim())?.[1]
    field.value = ''
    if (!code) {
      setError(
        'Use la dirección que contiene «?code=» del último intento de recuperación. Si dice «otp_expired», solicite otro correo.',
      )
      return
    }
    setBusy(true)
    setError('')
    try {
      const session = await db.auth.getSession()
      if (session.error || session.data.session) {
        setError('Cierre la sesión actual antes de continuar con la recuperación.')
        return
      }
      // Supabase coteja el código con el verificador del mismo navegador y
      // emite PASSWORD_RECOVERY. El portal conserva el control de clave inicial.
      const result = await db.auth.exchangeCodeForSession(code)
      if (result.error || !result.data.session) throw new Error()
    } catch {
      setError('No se pudo validar el código. Solicite otro enlace y ábralo en este navegador.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="recovery-return">
      <summary>El enlace no abrió el portal</summary>
      <form className="stack" onSubmit={resume} autoComplete="off">
        <p className="note">
          Si el nuevo correo abre una página de localhost con «?code=», copie la dirección de esa
          pestaña y péguela solo aquí. No comparta el código con nadie.
        </p>
        <label>
          Dirección de retorno o código
          <input
            name="return-code"
            type="password"
            maxLength={240}
            autoComplete="off"
            required
            disabled={busy}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn" disabled={busy}>
          {busy ? 'Verificando…' : 'Continuar recuperación'}
        </button>
      </form>
    </details>
  )
}
