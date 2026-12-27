'use client'

import dynamic from 'next/dynamic'
import { useState, useRef, useEffect } from 'react'
import { db, startDatabase } from '../lib/database'
import { requiresInitialKey, type InvitationProof } from '../lib/activation'
import type { AuthMode } from './Auth'
import Landing from './Landing'

const Auth = dynamic(() => import('./Auth').then((m) => m.Auth))
const OwnerArea = dynamic(() => import('./OwnerArea'), {
  loading: () => (
    <p role="status" className="opening">
      Abriendo su portal…
    </p>
  ),
  ssr: false,
})
const publicSection = () =>
  ['#inicio', '#recorrido-3d', '#la-castellana', '#nosotros', '#ubicacion', '#recursos'].includes(
    location.hash,
  )

export default function Portal() {
  const [auth, setAuth] = useState<AuthMode | null>(null)
  const [id, setId] = useState('')
  const [isPublic, setPublic] = useState(true)
  const [revision, setRevision] = useState(0)
  const [sessionError, setSessionError] = useState('')
  const [accessState, setAccessState] = useState<{
    id: string
    status: 'pending' | 'ready' | 'error'
  } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const uid = useRef('')
  const invitation = useRef<InvitationProof | null>(null)
  const latestInvitation = useRef(0)
  const [invitationNumber, setInvitationNumber] = useState(0)
  useEffect(() => {
    let ready = false
    function openInvitation(signedIn: boolean) {
      if (!invitation.current) return
      if (signedIn) {
        invitation.current = null
        setAuth(null)
        setSessionError('Hay una sesión abierta. Cierre sesión y vuelva a abrir la invitación.')
        return
      }
      setSessionError('')
      setInvitationNumber(++latestInvitation.current)
      setAuth('invite')
    }
    function resetView() {
      setPublic(publicSection())
      const fragment = new URLSearchParams(location.hash.slice(1))
      if (location.hash.startsWith('#activar=') || fragment.get('type') === 'invite') {
        const token = fragment.get('activar')
        const access_token = fragment.get('access_token')
        const refresh_token = fragment.get('refresh_token')
        history.replaceState(history.state, '', location.pathname + location.search)
        invitation.current = null
        setAuth(null)
        if (token && /^([a-f0-9]{56}|[a-f0-9]{64})$/i.test(token)) {
          invitation.current = token
        } else if (!token && access_token && refresh_token && fragment.get('type') === 'invite') {
          invitation.current = { access_token, refresh_token }
        } else {
          setSessionError('El enlace de invitación está incompleto. Pida otro a la administración.')
        }
        if (ready) openInvitation(!!uid.current)
      } else if (!uid.current && location.hash === '#recuperar') {
        invitation.current = null
        setAuth('forgot')
      } else if (
        !uid.current &&
        ['#registro', '#ingresar', '#cuenta', '#administracion'].includes(location.hash)
      ) {
        invitation.current = null
        setAuth('login')
      }
    }
    // Retirar las credenciales de invitación antes de inicializar el cliente PKCE.
    resetView()
    startDatabase()
    if (invitation.current && !db) {
      invitation.current = null
      setSessionError('No se pudo comprobar su sesión. Vuelva a abrir la invitación más tarde.')
    }
    window.addEventListener('hashchange', resetView)
    window.addEventListener('popstate', resetView)
    const sub = db?.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') {
        ready = true
        if (!session && new URLSearchParams(location.search).has('code')) {
          setSessionError(
            'No se pudo completar el acceso. Solicite otro enlace desde este portal y ábralo en el mismo navegador.',
          )
          const url = new URL(location.href)
          url.searchParams.delete('code')
          history.replaceState(history.state, '', url.toString())
        }
        openInvitation(!!session)
      } else if (session && invitation.current) openInvitation(true)
      if (event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && !session)) {
        uid.current = ''
        setId('')
        setAccessState(null)
        if (event === 'SIGNED_OUT') {
          setSessionError('')
          setAuth(null)
          setPublic(true)
          history.replaceState(null, '', '#inicio')
          window.scrollTo(0, 0)
        }
        return
      }
      if (!session) return
      const userId = session.user.id
      if (event === 'PASSWORD_RECOVERY') {
        if (location.hash === '#recuperar') history.replaceState(null, '', '#resumen')
        setAuth('reset')
      } else setAuth((mode) => (mode === 'login' ? null : mode))
      if (uid.current === userId) {
        if (['USER_UPDATED', 'TOKEN_REFRESHED', 'SIGNED_IN'].includes(event))
          setRevision((n) => n + 1)
        return
      }
      uid.current = userId
      setAccessState(null)
      setId(userId)
      if (event !== 'INITIAL_SESSION' && publicSection()) history.replaceState(null, '', '#resumen')
      setPublic(publicSection())
      if (!publicSection()) window.scrollTo(0, 0)
    })
    const query = new URLSearchParams(location.search)
    const hash = new URLSearchParams(location.hash.slice(1))
    if (query.has('error') || hash.has('error')) {
      const expired = (query.get('error_code') ?? hash.get('error_code')) === 'otp_expired'
      history.replaceState(null, '', location.pathname)
      setSessionError(
        expired
          ? 'Este enlace venció o ya se utilizó. Si confirmó su correo, puede recuperar su contraseña.'
          : 'No se pudo completar el acceso. Solicite otro enlace desde el portal.',
      )
    }
    return () => {
      sub?.data.subscription.unsubscribe()
      uid.current = ''
      window.removeEventListener('hashchange', resetView)
      window.removeEventListener('popstate', resetView)
    }
  }, [])

  // El enlace de recuperación no omite el cambio obligatorio. No se monta
  // el área privada hasta comprobar el estado de la cuenta en el servidor.
  const checkId = id && (!isPublic || auth === 'reset') ? id : ''
  useEffect(() => {
    if (!checkId || !db) return
    let current = true
    requiresInitialKey(db).then(
      (needed) => {
        if (current) setAccessState({ id: checkId, status: needed ? 'pending' : 'ready' })
      },
      () => {
        if (current) setAccessState({ id: checkId, status: 'error' })
      },
    )
    return () => {
      current = false
    }
  }, [checkId, attempt])
  const status = checkId && accessState?.id === checkId ? accessState.status : null
  const dialog = status === 'pending' ? 'first' : checkId && status !== 'ready' ? null : auth

  function access() {
    setSessionError('')
    if (!id) {
      setAuth('login')
      return
    }
    history.pushState(null, '', '#resumen')
    setPublic(false)
    window.scrollTo(0, 0)
  }

  async function signOut() {
    const result = await db?.auth.signOut({ scope: 'local' })
    if (result?.error) {
      setSessionError('No se pudo cerrar la sesión. Revise su conexión y vuelva a intentarlo.')
      return
    }
    uid.current = ''
    setId('')
    setPublic(true)
    setAuth(null)
    history.replaceState(null, '', '#inicio')
    window.scrollTo(0, 0)
  }
  return (
    <>
      {sessionError && (
        <p className="session-alert" role="alert">
          {sessionError}{' '}
          {!id && (
            <button
              className="link"
              onClick={() => {
                setSessionError('')
                setAuth('forgot')
              }}
            >
              Recuperar contraseña
            </button>
          )}
        </p>
      )}
      {status === 'error' ? (
        <div className="opening" role="alert">
          No se pudo verificar la activación de su cuenta.{' '}
          <button
            className="link"
            onClick={() => {
              setAccessState(null)
              setAttempt((n) => n + 1)
            }}
          >
            Reintentar
          </button>{' '}
          <button className="link" onClick={signOut}>
            Cerrar sesión
          </button>
        </div>
      ) : !id || isPublic || status === 'pending' ? (
        <Landing onAccess={access} signedIn={!!id} />
      ) : status !== 'ready' ? (
        <p className="opening" role="status">
          Verificando su cuenta…
        </p>
      ) : (
        <OwnerArea
          key={id}
          id={id}
          revision={revision}
          signOut={signOut}
          changePassword={() => setAuth('change')}
        />
      )}
      {dialog && (
        <Auth
          key={dialog === 'invite' ? 'invite-' + invitationNumber : dialog + id}
          mode={dialog}
          activated={() => {
            if (!uid.current) setAuth('activated')
          }}
          takeInvitation={() => {
            if (invitationNumber !== latestInvitation.current) return null
            const token = invitation.current
            invitation.current = null
            return token
          }}
          close={() => {
            if (dialog === 'first') {
              void signOut()
              return
            }
            invitation.current = null
            setAuth(null)
            if (
              ['#registro', '#ingresar', '#recuperar'].includes(location.hash) ||
              (!uid.current && ['#cuenta', '#administracion'].includes(location.hash))
            )
              history.replaceState(null, '', uid.current ? '#resumen' : '#inicio')
          }}
        />
      )}
    </>
  )
}
