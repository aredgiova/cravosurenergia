'use client'
import { useRef, useEffect, useState, type FormEvent } from 'react'
import { X, Eye, EyeOff, MailCheck, KeyRound } from 'lucide-react'
import { db } from '../lib/database'

export type AuthMode = 'login' | 'signup' | 'forgot' | 'reset' | 'change'
const titles = {
  login: 'Ingresar a mi cuenta',
  signup: 'Crear mi cuenta',
  forgot: 'Recuperar contraseña',
  reset: 'Nueva contraseña',
  change: 'Cambiar contraseña',
}

export function Auth({ mode, close }: { mode: AuthMode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState(mode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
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
    setMessage('')
    setShow(false)
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!db || busy) return
    setError('')
    setBusy(true)
    const redirectTo = location.origin + '/'
    const address = email.trim()
    try {
      if (step === 'login') {
        const { error } = await db.auth.signInWithPassword({ email: address, password })
        if (error) throw error
        close()
      } else if (step === 'signup') {
        if (name.trim().length < 2) {
          setError('Escriba su nombre completo.')
          return
        }
        const { data, error } = await db.auth.signUp({
          email: address,
          password,
          options: { emailRedirectTo: redirectTo, data: { name: name.trim() } },
        })
        if (error) throw error
        if (data.session) {
          close()
          return
        }
        setMessage(
          'Revise su correo y confirme el registro. Luego ingrese con su contraseña. Si ya tiene una cuenta, puede iniciar sesión o recuperar su contraseña.',
        )
      } else if (step === 'forgot') {
        const { error } = await db.auth.resetPasswordForEmail(address, { redirectTo })
        if (error) throw error
        setMessage(
          'Si existe una cuenta con ese correo, recibirá un enlace. Ábralo en este navegador para cambiar la contraseña.',
        )
      } else {
        const { error } = await db.auth.updateUser({ password })
        if (error) throw error
        setMessage('Su contraseña se actualizó correctamente.')
      }
    } catch (e) {
      const code = (e as { code?: string }).code
      setError(
        code === 'email_not_confirmed'
          ? 'Confirme su correo antes de ingresar.'
          : code === 'invalid_credentials'
            ? 'El correo o la contraseña no coinciden.'
            : code === 'email_address_not_authorized'
              ? 'El envío de correos a esta dirección aún no está habilitado. Consulte con la administración.'
              : code === 'over_email_send_rate_limit'
                ? 'Se ha alcanzado el límite de correos. Espere antes de volver a intentarlo.'
                : code === 'same_password'
                  ? 'Use una contraseña distinta de la actual.'
                  : code === 'weak_password'
                    ? 'Use una contraseña más larga con letras, símbolos y números.'
                    : 'No se pudo completar la solicitud. Revise los datos y vuelva a intentarlo.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      className="dialog auth"
      ref={ref}
      onCancel={close}
      aria-labelledby="auth-title"
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-inner">
        <div className="row">
          <img src="/media/marca.svg" alt="Cravo Sur Energía" width="151" height="39" />
          <button className="square" onClick={close} aria-label="Cerrar">
            <X />
          </button>
        </div>
        <h2 id="auth-title">{titles[step]}</h2>
        {message ? (
          <div className="stack success" role="status">
            <MailCheck />
            <p>{message}</p>
            <button className="btn" onClick={() => (setting ? close() : switchTo('login'))}>
              {setting ? 'Listo' : 'Iniciar sesión'}
            </button>
          </div>
        ) : (
          <form className="stack" onSubmit={submit}>
            <p>
              {step === 'login'
                ? 'Consulte el saldo y los abonos de sus lotes.'
                : step === 'signup'
                  ? 'Después de verificar su correo, la administración podrá vincular su lote.'
                  : step === 'forgot'
                    ? 'Le enviaremos un enlace para recuperar el acceso.'
                    : 'Use al menos 10 caracteres y evite reutilizar contraseñas.'}
            </p>
            {step === 'signup' && (
              <label>
                Nombre completo
                <input
                  value={name}
                  autoComplete="name"
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={90}
                  minLength={2}
                />
              </label>
            )}
            {!setting && (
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
                {setting ? 'Nueva contraseña' : 'Contraseña'}
                <span className="password">
                  <input
                    type={show ? 'text' : 'password'}
                    required
                    autoComplete={step === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    minLength={step === 'login' ? 1 : 10}
                    placeholder={
                      step === 'login' ? 'Ingrese su contraseña' : 'Mínimo 10 caracteres'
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
            {step === 'login' && (
              <button className="link left" type="button" onClick={() => switchTo('forgot')}>
                Olvidé mi contraseña
              </button>
            )}
            {step === 'signup' && (
              <p className="note">
                La administración usará su nombre y correo para identificar la cuenta y verificar la
                vinculación con su lote.
              </p>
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
                  : step === 'signup'
                    ? 'Crear cuenta'
                    : step === 'forgot'
                      ? 'Enviar enlace'
                      : 'Ingresar'}
            </button>
            {!setting && (
              <button
                type="button"
                className="link"
                onClick={() => switchTo(step === 'login' ? 'signup' : 'login')}
              >
                {step === 'login' ? 'Crear una cuenta' : 'Volver al inicio de sesión'}
              </button>
            )}
            {setting && (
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
