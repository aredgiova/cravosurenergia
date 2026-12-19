'use client'

import dynamic from 'next/dynamic'
import { useState, useRef, useEffect } from 'react'
import { db, startDatabase } from '../lib/database'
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
  ['#inicio', '#la-castellana', '#nosotros', '#ubicacion', '#recursos'].includes(location.hash)

export default function Portal() {
  const [auth, setAuth] = useState<AuthMode | null>(null)
  const [id, setId] = useState('')
  const [isPublic, setPublic] = useState(true)
  const [revision, setRevision] = useState(0)
  const [sessionError, setSessionError] = useState('')
  const uid = useRef('')
  const invitation = useRef<string | null>(null)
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
      if (location.hash.startsWith('#activar=')) {
        const token = location.hash.slice('#activar='.length)
        history.replaceState(history.state, '', location.pathname + location.search)
        invitation.current = null
        setAuth(null)
        if (!/^([a-f0-9]{56}|[a-f0-9]{64})$/i.test(token)) {
          setSessionError('El enlace de invitación está incompleto. Pida otro a la administración.')
        } else if (!db) {
          setSessionError('No se pudo comprobar su sesión. Vuelva a abrir la invitación más tarde.')
        } else {
          invitation.current = token
          if (ready) openInvitation(!!uid.current)
        }
      } else if (
        !uid.current &&
        ['#registro', '#ingresar', '#cuenta', '#administracion'].includes(location.hash)
      ) {
        invitation.current = null
        setAuth('login')
      }
    }
    startDatabase()
    resetView()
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
      if (event === 'PASSWORD_RECOVERY') setAuth('reset')
      else setAuth((mode) => (mode === 'login' ? null : mode))
      if (uid.current === userId) {
        if (['USER_UPDATED', 'TOKEN_REFRESHED', 'SIGNED_IN'].includes(event))
          setRevision((n) => n + 1)
        return
      }
      uid.current = userId
      setId(userId)
      if (event !== 'INITIAL_SESSION' && publicSection()) history.replaceState(null, '', '#resumen')
      setPublic(publicSection())
      if (!publicSection()) window.scrollTo(0, 0)
    })
    if (new URLSearchParams(location.search).has('error') || location.hash.startsWith('#error=')) {
      setSessionError(
        'El enlace de acceso expiró o ya se utilizó. Solicite uno nuevo para continuar.',
      )
    }
    return () => {
      sub?.data.subscription.unsubscribe()
      uid.current = ''
      window.removeEventListener('hashchange', resetView)
      window.removeEventListener('popstate', resetView)
    }
  }, [])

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
          {sessionError}
        </p>
      )}
      {!id || isPublic ? (
        <Landing onAccess={access} signedIn={!!id} />
      ) : (
        <OwnerArea
          key={id}
          id={id}
          revision={revision}
          signOut={signOut}
          changePassword={() => setAuth('change')}
        />
      )}
      {auth && (
        <Auth
          key={auth === 'invite' ? 'invite-' + invitationNumber : auth}
          mode={auth}
          takeInvitation={() => {
            if (invitationNumber !== latestInvitation.current) return null
            const token = invitation.current
            invitation.current = null
            return token
          }}
          close={() => {
            invitation.current = null
            setAuth(null)
            if (
              ['#registro', '#ingresar'].includes(location.hash) ||
              (!uid.current && ['#cuenta', '#administracion'].includes(location.hash))
            )
              history.replaceState(null, '', uid.current ? '#resumen' : '#inicio')
          }}
        />
      )}
    </>
  )
}
