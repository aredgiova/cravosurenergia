'use client'
import { useRef, useEffect, useState, type FormEvent } from 'react'
import { X, Eye, EyeOff, MailCheck, KeyRound, CircleCheck } from 'lucide-react'
import { db } from '../lib/database'
import { confirmInvitation } from '../lib/activation'

export type AuthMode = 'login' | 'invite' | 'forgot' | 'reset' | 'change'
const titles = {
  login: 'Ingresar a mi cuenta',
  invite: 'Confirmar mi ingreso',
  forgot: 'Recuperar contraseña',
  reset: 'Nueva contraseña',
  change: 'Cambiar contraseña',
}

const errors: Record<string, string> = {
  email_not_confirmed: 'Confirme su correo antes de ingresar.',
  invalid_credentials: 'El correo o la contraseña no coinciden.',
  email_address_not_authorized:
    'El envío de correos a esta dirección aún no está habilitado. Consulte con la administración.',
  over_email_send_rate_limit:
    'Se ha alcanzado el límite de correos. Espere antes de volver a intentarlo.',
  same_password: 'Use una contraseña distinta de la actual.',
  weak_password: 'Use una contraseña más larga con letras, símbolos y números.',
}

type AuthProps = {
  mode: AuthMode
  close: () => void
  takeInvitation?: () => string | null
}

export function Auth({ mode, close, takeInvitation }: AuthProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState(mode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [invalidInvitation, setInvalidInvitation] = useState(false)
  const activating = step === 'invite'
  const setting = step === 'reset' || step === 'change'
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => {
      dialog.close()
    }
  }, [])
  function switchTo(next: AuthMode) {
    setStep(next)
    setError('')
    setPassword('')
    setRepeat('')
    setMessage('')
    setShow(false)
    setInvalidInvitation(false)
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!db || busy || invalidInvitation) return
    if ((setting || activating) && password.length < 12) {
      setError('Use al menos 12 caracteres.')
      return
    }
    if ((setting || activating) && new TextEncoder().encode(password).length > 72) {
      setError(
        'Acorte la contraseña. El límite es de 72 bytes y algunos caracteres ocupan más de uno.',
      )
      return
    }
    if (activating && password !== repeat) {
      setError('Las contraseñas no coinciden. Vuelva a escribirlas.')
      return
    }
    setError('')
    setBusy(true)
    const redirectTo = location.origin + '/'
    const address = email.trim()
    try {
      if (step === 'login') {
        const { error } = await db.auth.signInWithPassword({ email: address, password })
        if (error) throw error
        close()
      } else if (activating) {
        // El usuario pudo iniciar sesión en otra pestaña desde que abrió la invitación.
        const { data, error } = await db.auth.getSession()
        if (error) {
          setError('No se pudo comprobar su sesión. Revise la conexión e intente de nuevo.')
          return
        }
        if (data.session) {
          setInvalidInvitation(true)
          setError('Hay una sesión abierta. Cierre sesión y vuelva a abrir la invitación.')
          return
        }
        const tokenHash = takeInvitation?.()
        if (!tokenHash) {
          setInvalidInvitation(true)
          setError('Abra el enlace de invitación que le facilitó la administración.')
          return
        }
        try {
          await confirmInvitation(tokenHash, password)
          setMessage('Ya puede ingresar con su correo y contraseña.')
        } catch (err) {
          setInvalidInvitation(true)
          setError(
            err instanceof Error
              ? err.message
              : 'No se pudo confirmar el ingreso. Solicite ayuda a la administración.',
          )
        } finally {
          setPassword('')
          setRepeat('')
          setShow(false)
        }
      } else if (step === 'forgot') {
        const { error } = await db.auth.resetPasswordForEmail(address, { redirectTo })
        if (error) throw error
        setMessage(
          'Si existe una cuenta con ese correo, recibirá un enlace. Ábralo en este navegador para cambiar la contraseña.',
        )
      } else {
        const { error } = await db.auth.updateUser({ password })
        if (error) throw error
        setPassword('')
        setMessage('Su contraseña se actualizó correctamente.')
      }
    } catch (e) {
      const code = (e as { code?: string }).code
      setError(
        (code && errors[code]) ||
          'No se pudo completar la solicitud. Revise los datos y vuelva a intentarlo.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      className="dialog auth"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      aria-labelledby="auth-title"
      onClick={(e) => {
        if (!busy && e.target === ref.current) close()
      }}
    >
      <div className="modal-inner">
        <div className="row">
          <img src="/media/marca.svg" alt="Cravo Sur Energía" width="151" height="39" />
          <button className="square" disabled={busy} onClick={close} aria-label="Cerrar">
            <X />
          </button>
        </div>
        <h2 id="auth-title">{activating && message ? 'Ingreso confirmado' : titles[step]}</h2>
        {message ? (
          <div className="stack success" role="status">
            {activating ? <CircleCheck size={40} aria-hidden="true" /> : <MailCheck />}
            <p>{message}</p>
            <button className="btn" onClick={() => (setting ? close() : switchTo('login'))}>
              {setting ? 'Listo' : 'Ingresar'}
            </button>
          </div>
        ) : invalidInvitation ? (
          <div className="stack">
            <p className="error" role="alert">
              {error}
            </p>
            <button className="btn" onClick={close}>
              Volver al portal
            </button>
          </div>
        ) : (
          <form className="stack" onSubmit={submit}>
            <p>
              {step === 'login'
                ? 'Acceda al portal de propietarios de La Castellana.'
                : activating
                  ? 'Elija una contraseña de al menos 12 caracteres para activar su acceso a Cravo Sur Energía.'
                  : step === 'forgot'
                    ? 'Le enviaremos un enlace para recuperar el acceso.'
                    : 'Use al menos 12 caracteres y evite reutilizar contraseñas.'}
            </p>
            {!setting && !activating && (
              <label>
                Correo electrónico
                <input
                  type="email"
                  required
                  value={email}
                  autoComplete="email"
                  placeholder="nombre@correo.com"
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            )}
            {step !== 'forgot' && (
              <label>
                {step === 'login' ? 'Contraseña' : 'Nueva contraseña'}
                <span className="password">
                  <input
                    type={show ? 'text' : 'password'}
                    required
                    autoComplete={step === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    minLength={step === 'login' ? 1 : 12}
                    placeholder={
                      step === 'login' ? 'Ingrese su contraseña' : 'Mínimo 12 caracteres'
                    }
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShow(!show)}
                    aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {show ? <EyeOff /> : <Eye />}
                  </button>
                </span>
              </label>
            )}
            {activating && (
              <label>
                Repetir contraseña
                <input
                  type="password"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                />
              </label>
            )}
            {step === 'login' && (
              <button
                className="link left"
                type="button"
                disabled={busy}
                onClick={() => switchTo('forgot')}
              >
                Olvidé mi contraseña
              </button>
            )}
            {(!db || error) && (
              <p className="error" role="alert">
                {error || 'Falta configurar la conexión a Supabase.'}
              </p>
            )}
            <button disabled={!db || busy} className="btn">
              {busy
                ? 'Un momento…'
                : setting
                  ? 'Guardar contraseña'
                  : activating
                    ? 'Confirmar mi ingreso'
                    : step === 'forgot'
                      ? 'Enviar enlace'
                      : 'Ingresar'}
            </button>
            {step === 'forgot' && (
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={() => switchTo('login')}
              >
                Volver al inicio de sesión
              </button>
            )}
            {step === 'login' && (
              <p className="note">
                Solo la administración de Cravo Sur Energía puede crear cuentas. Si aún no tiene
                acceso, solicite una invitación.
              </p>
            )}
            {(setting || activating) && (
              <span className="note">
                <KeyRound size={14} /> Solo para su cuenta personal
              </span>
            )}
          </form>
        )}
      </div>
    </dialog>
  )
}
