'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import dynamic from 'next/dynamic'
import {
  LayoutDashboard,
  Wallet,
  HardHat,
  FolderOpen,
  CircleHelp,
  UserRound,
  LogOut,
  ShieldCheck,
  Menu,
  X,
  FileText,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  KeyRound,
  LogIn,
  Eye,
  LandPlot,
  LockKeyhole,
} from 'lucide-react'
import { getNews } from '../lib/news'
import { db, getPrivate, writeAdmin } from '../lib/database'
import { type Page, type PortalData, emptyData, type AdminAction, type News } from '../lib/portal'
import type { AuthMode } from './Auth'
import { Balance, History, Plan, Estimate } from './Investment'
import { Project, Milestones, Banner } from './Project'
import { dateLabel } from '../lib/finance'

const Admin = dynamic(() => import('./Admin').then((m) => m.Admin))
const AdminMfa = dynamic(() => import('./AdminMfa').then((m) => m.AdminMfa))
const Documents = dynamic(() => import('./Resources').then((m) => m.Documents))
const Help = dynamic(() => import('./Resources').then((m) => m.Help))
const Auth = dynamic(() => import('./Auth').then((m) => m.Auth))

const items = [
  { id: 'resumen', label: 'Resumen', icon: LayoutDashboard },
  { id: 'inversion', label: 'Mi inversión', icon: Wallet },
  { id: 'proyecto', label: 'Proyecto', icon: HardHat },
  { id: 'documentos', label: 'Documentos', icon: FolderOpen },
  { id: 'ayuda', label: 'Ayuda', icon: CircleHelp },
  { id: 'administracion', label: 'Administración', icon: ShieldCheck },
  { id: 'cuenta', label: 'Mi cuenta', icon: UserRound },
] as const
const sample: PortalData = {
  profiles: [
    { id: 'example', name: 'Daniela Rojas', email: 'daniela@example.invalid', is_admin: false },
  ],
  lots: [{ id: 'demo', code: 'A-12', owner_id: 'example' }],
  payments: [2500000, 700000, 700000, 700000, 700000]
    .map((amount, i) => ({
      id: 'sample' + i,
      lot_id: 'demo',
      amount,
      paid_on: '2026-0' + (i + 3) + '-12',
      reference: 'EJEMPLO-0' + (i + 1),
      status: i === 4 ? ('pending' as const) : ('confirmed' as const),
    }))
    .reverse(),
  updates: [],
}
const pageFromLocation = (): Page =>
  items.find((t) => t.id === location.hash.slice(1))?.id ?? 'resumen'

export default function Portal({ initialNews }: { initialNews?: News[] }) {
  const [page, setPage] = useState<Page>('resumen')
  const [menu, setMenu] = useState(false)
  const [auth, setAuth] = useState<AuthMode | null>(null)
  const [demo, setDemo] = useState(false)
  const [id, setId] = useState('')
  const [secondFactor, setSecondFactor] = useState(false)
  const [privateData, setPrivateData] = useState<Omit<PortalData, 'updates'>>(emptyData)
  const [news, setNews] = useState<News[]>(initialNews ?? [])
  const [lotId, setLotId] = useState('')
  const [newsError, setNewsError] = useState(false)
  const [problem, setProblem] = useState(false)
  const [loading, setLoading] = useState(false)
  const [sessionError, setSessionError] = useState('')
  const uid = useRef('')
  const sessionReady = useRef(false)
  const invitation = useRef<string | null>(null)
  const latestInvitation = useRef(0)
  const [invitationNumber, setInvitationNumber] = useState(0)
  const serial = useRef(0)
  const newsSerial = useRef(0)
  const mobileMenu = useRef<HTMLDialogElement>(null)

  const goto = useCallback((p: Page) => {
    if (location.hash !== '#' + p) history.pushState(null, '', '#' + p)
    setPage(p)
    setMenu(false)
    window.scrollTo(0, 0)
  }, [])
  const refreshNews = useCallback(async () => {
    const request = ++newsSerial.current
    try {
      const updates = await getNews(db)
      if (request === newsSerial.current) {
        setNews(updates)
        setNewsError(false)
      }
    } catch {
      if (request === newsSerial.current) setNewsError(true)
    }
  }, [])
  const refresh = useCallback(async (userId: string) => {
    const request = ++serial.current
    if (!userId) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const fresh = await getPrivate()
      if (request !== serial.current || uid.current !== userId) return
      const profile = fresh.profiles.find((p) => p.id === userId)
      if (!profile) throw Error('Perfil pendiente')
      // Este indicador solo controla la interfaz. PostgreSQL exige aal2 en cada operación.
      const assurance = profile.is_admin
        ? await db?.auth.mfa.getAuthenticatorAssuranceLevel()
        : null
      if (request !== serial.current || uid.current !== userId) return
      if (assurance?.error) throw Error('No se pudo verificar el segundo factor')
      setSecondFactor(assurance?.data?.currentLevel === 'aal2')
      setPrivateData(fresh)
      setProblem(false)
    } catch {
      if (request === serial.current) {
        setSecondFactor(false)
        setPrivateData(emptyData)
        setProblem(true)
      }
    } finally {
      if (request === serial.current) setLoading(false)
    }
  }, [])
  const clearAccount = useCallback(() => {
    serial.current++
    uid.current = ''
    setSecondFactor(false)
    setId('')
    setPrivateData(emptyData)
    setLotId('')
    setDemo(false)
    setProblem(false)
    setLoading(false)
  }, [])
  useEffect(() => {
    function openInvitation(signedIn: boolean) {
      if (!invitation.current) return
      if (signedIn) {
        invitation.current = null
        setAuth(null)
        setSessionError('Hay una sesión abierta. Cierre sesión y vuelva a abrir la invitación.')
        return
      }
      setDemo(false)
      setSessionError('')
      setInvitationNumber(++latestInvitation.current)
      setAuth('invite')
    }

    function resetView() {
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
          if (sessionReady.current) openInvitation(!!uid.current)
        }
      } else if (!uid.current && ['#registro', '#ingresar'].includes(location.hash)) {
        invitation.current = null
        setAuth('login')
      }
      setPage(pageFromLocation())
      setMenu(false)
    }
    resetView()
    window.addEventListener('hashchange', resetView)
    window.addEventListener('popstate', resetView)
    if (!initialNews) void refreshNews()
    let active = true
    const sub = db?.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (
        event === 'INITIAL_SESSION' &&
        !session &&
        new URLSearchParams(location.search).has('code')
      ) {
        setSessionError(
          'No se pudo completar el acceso. Solicite otro enlace desde este portal y ábralo en el mismo navegador.',
        )
        const url = new URL(location.href)
        url.searchParams.delete('code')
        history.replaceState(history.state, '', url.toString())
      }
      if (event === 'PASSWORD_RECOVERY') setAuth('reset')
      if (event === 'INITIAL_SESSION') {
        sessionReady.current = true
        if (session) setAuth((mode) => (mode === 'login' ? null : mode))
        openInvitation(!!session)
      } else if (session && invitation.current) {
        openInvitation(true)
      }
      if (event === 'SIGNED_OUT') {
        setSessionError('')
        clearAccount()
        goto('resumen')
        return
      }
      if (!session) return
      const userId = session.user.id
      if (uid.current === userId && event !== 'USER_UPDATED') {
        if (
          event === 'TOKEN_REFRESHED' ||
          event === 'MFA_CHALLENGE_VERIFIED' ||
          event === 'SIGNED_IN'
        ) {
          // En la pestaña que verifica el código, onVerified ya inicia la consulta.
          const before = serial.current
          setTimeout(() => {
            if (active && uid.current === userId && before === serial.current) void refresh(userId)
          }, 0)
        }
        return
      }
      clearAccount()
      uid.current = userId
      setId(userId)
      setLoading(true)
      // No iniciar solicitudes de Supabase dentro del bloqueo del callback de autenticación.
      setTimeout(() => {
        if (active && uid.current === userId) void refresh(userId)
      }, 0)
    })
    const params = new URLSearchParams(location.search)
    if (params.has('error') || location.hash.startsWith('#error=')) {
      setSessionError(
        'El enlace de acceso expiró o ya se utilizó. Solicite uno nuevo para continuar.',
      )
    }
    return () => {
      active = false
      sessionReady.current = false
      sub?.data.subscription.unsubscribe()
      uid.current = ''
      serial.current++
      window.removeEventListener('hashchange', resetView)
      window.removeEventListener('popstate', resetView)
    }
  }, [clearAccount, refresh, refreshNews, goto, initialNews])
  useEffect(() => {
    if (menu) mobileMenu.current?.showModal()
    else mobileMenu.current?.close()
  }, [menu])

  const data = demo ? sample : privateData
  const me = data.profiles.find((p) => p.id === (demo ? 'example' : id))
  const ownerLots = me ? data.lots.filter((l) => l.owner_id === me.id) : []
  const lot = ownerLots.find((l) => l.id === lotId) ?? ownerLots[0]
  const payments = lot ? data.payments.filter((p) => p.lot_id === lot.id) : []
  const admin = !!me?.is_admin && !demo
  const current = page === 'administracion' && !admin ? 'cuenta' : page
  const title = items.find((t) => t.id === current)!.label
  const authOpen = (mode: AuthMode = 'login') => {
    setMenu(false)
    setSessionError('')
    setAuth(mode)
  }
  function preview() {
    setDemo(true)
    setMenu(false)
    goto('resumen')
  }
  async function signOut() {
    if (demo) {
      setDemo(false)
      goto('resumen')
      return
    }
    setMenu(false)
    const result = await db?.auth.signOut({ scope: 'local' })
    if (result?.error) {
      setSessionError('No se pudo cerrar la sesión. Revise su conexión y vuelva a intentarlo.')
      return
    }
    clearAccount()
    goto('resumen')
  }
  async function save(action: AdminAction) {
    if (!admin || !secondFactor || !uid.current)
      throw new Error('Verifique su acceso a Administración.')
    await writeAdmin(action)
    if (action.type === 'news') await refreshNews()
    else await refresh(uid.current)
  }
  function nav() {
    return (
      <>
        <button className="brand" onClick={() => goto('resumen')}>
          <img src="/media/marca.svg" width="173" height="44" alt="Cravo Sur Energía, inicio" />
        </button>
        <div className="nav-label">Portal de propietarios</div>
        <nav aria-label="Navegación principal">
          {items
            .filter((t) => t.id !== 'cuenta' && (t.id !== 'administracion' || admin))
            .map(({ id: key, label, icon: Icon }) => (
              <button
                className="nav-item"
                key={key}
                onClick={() => goto(key)}
                aria-current={key === current ? 'page' : undefined}
              >
                <Icon />
                {label}
              </button>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <a
            className="side-guide"
            href="/archivos/guia.pdf"
            target="_blank"
            rel="noopener noreferrer"
          >
            <FileText />
            <span>
              Guía del propietario<small>Consultar PDF</small>
            </span>
          </a>
          {me ? (
            <>
              <button className="profile" onClick={() => goto('cuenta')}>
                <span className="avatar">{me.name.slice(0, 1).toUpperCase()}</span>
                <span>
                  {me.name}
                  <small>
                    {demo ? 'Cuenta de ejemplo' : admin ? 'Administración' : 'Propietario'}
                  </small>
                </span>
              </button>
              <button className="nav-item" onClick={signOut}>
                <LogOut />
                {demo ? 'Salir del ejemplo' : 'Cerrar sesión'}
              </button>
            </>
          ) : id ? (
            <button className="nav-item" onClick={signOut}>
              <LogOut />
              Cerrar sesión
            </button>
          ) : null}
        </div>
      </>
    )
  }

  return (
    <div className="shell">
      <aside className="sidebar">{nav()}</aside>
      <dialog
        ref={mobileMenu}
        className="drawer"
        aria-label="Menú principal"
        onClick={(e) => {
          if (e.target === mobileMenu.current) setMenu(false)
        }}
        onCancel={() => setMenu(false)}
      >
        <div className="drawer-in">
          <button
            className="square close-drawer"
            aria-label="Cerrar menú"
            onClick={() => setMenu(false)}
          >
            <X />
          </button>
          {menu && nav()}
        </div>
      </dialog>
      <main>
        <header className="top">
          <button
            className="square menu-open"
            onClick={() => setMenu(true)}
            aria-label="Abrir menú"
          >
            <img src="/media/simbolo.svg" width="36" height="36" alt="Cravo Sur Energía" />
          </button>
          <h1>{title}</h1>
          <div className="bar-actions">
            {me || id ? (
              <>
                {!demo && (
                  <button
                    className="square"
                    disabled={loading}
                    onClick={() => {
                      void refresh(id)
                      void refreshNews()
                    }}
                    title="Actualizar información"
                    aria-label="Actualizar información"
                  >
                    <RefreshCw className={loading ? 'spin' : ''} />
                  </button>
                )}
                {demo ? (
                  <button className="btn outline small-btn" onClick={signOut}>
                    Salir del ejemplo
                  </button>
                ) : (
                  <button
                    className="profile-btn"
                    onClick={() => goto('cuenta')}
                    aria-label="Mi cuenta"
                  >
                    <span className="avatar">{me ? me.name[0].toUpperCase() : <UserRound />}</span>
                    <span>{me?.name.split(' ')[0]}</span>
                    <ChevronDown />
                  </button>
                )}
              </>
            ) : (
              <button className="btn small-btn" onClick={() => authOpen()}>
                <LogIn />
                Ingresar
              </button>
            )}
          </div>
        </header>
        <div className="content">
          {sessionError && (
            <p className="error" role="alert">
              {sessionError}
            </p>
          )}
          {demo && (
            <div className="sample">
              <Eye size={19} />
              Cuenta de ejemplo con datos ficticios.
            </div>
          )}
          {problem && (
            <div className="notice">
              No se pudo verificar la cuenta.{' '}
              <button className="link" onClick={() => refresh(id)}>
                Reintentar
              </button>{' '}
              <button className="link" onClick={signOut}>
                Cerrar sesión
              </button>
            </div>
          )}
          {loading && !me && (
            <p className="soft" role="status">
              Consultando su cuenta…
            </p>
          )}
          {newsError && (
            <div className="notice">
              No se pudieron actualizar los comunicados.{' '}
              <button className="link" onClick={refreshNews}>
                Reintentar
              </button>
            </div>
          )}
          {me && (current === 'resumen' || current === 'inversion') && (
            <div className="row lot-row">
              <h2>{current === 'resumen' ? 'Hola, ' + me.name.split(' ')[0] : me.name}</h2>
              {ownerLots.length > 1 && (
                <label className="lot-picker">
                  <LandPlot size={18} />
                  Lote
                  <select value={lot?.id} onChange={(e) => setLotId(e.target.value)}>
                    {ownerLots.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.code}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {admin && (
                <button className="link" onClick={() => goto('administracion')}>
                  Abrir administración
                </button>
              )}
            </div>
          )}
          {current === 'resumen' && (
            <>
              <Banner open={() => goto('proyecto')} />
              <div className="split">
                {lot ? (
                  <Balance payments={payments} lot={lot} onDetails={() => goto('inversion')} />
                ) : (
                  <Plan
                    waiting={!!id && !admin}
                    onAccess={() => (admin ? goto('administracion') : authOpen())}
                  />
                )}
                <Milestones news={news} open={() => goto('proyecto')} />
              </div>
              {!id && !demo && (
                <button className="example" onClick={preview}>
                  <span className="ic">
                    <Eye />
                  </span>
                  <span>
                    <b>Explorar una cuenta de ejemplo</b>
                    <small>Vea cómo consultar sus pagos con datos ficticios.</small>
                  </span>
                  <ChevronRight />
                </button>
              )}
              {news[0] && (
                <button className="example" onClick={() => goto('proyecto')}>
                  <span className="ic">
                    <FileText />
                  </span>
                  <span>
                    <b>{news[0].title}</b>
                    <small>Último comunicado · {dateLabel(news[0].created_at)}</small>
                  </span>
                  <ChevronRight />
                </button>
              )}
            </>
          )}
          {current === 'inversion' &&
            (lot && me ? (
              <History key={lot.id} name={me.name} payments={payments} lot={lot} demo={demo} />
            ) : (
              <>
                {me && !admin && (
                  <div className="notice">
                    Para ver sus abonos, solicite a la administración la vinculación de su lote al
                    correo {me.email}.
                  </div>
                )}
                <div className="split">
                  <Plan
                    waiting={!!id && !admin}
                    onAccess={() => (admin ? goto('administracion') : authOpen())}
                  />
                  <Estimate />
                </div>
                {!id && (
                  <button
                    className="example"
                    onClick={() => {
                      setDemo(true)
                      goto('inversion')
                    }}
                  >
                    <Eye />
                    Ver historial de ejemplo
                  </button>
                )}
                <section className="panel stack">
                  <div className="card-title">
                    <span className="ic">
                      <ShieldCheck />
                    </span>
                    <h2>Antes de pagar</h2>
                  </div>
                  <p>
                    Espere la confirmación por escrito de las fechas, el beneficiario y los canales
                    autorizados. Verifique la referencia de su lote y conserve el comprobante. El
                    portal no recibe transferencias.
                  </p>
                </section>
              </>
            ))}
          {current === 'proyecto' && <Project news={news} />}
          {current === 'documentos' && <Documents />}
          {current === 'ayuda' && <Help />}
          {current === 'administracion' &&
            admin &&
            (secondFactor ? (
              <Admin data={{ ...privateData, updates: news }} save={save} />
            ) : (
              <AdminMfa
                onVerified={() => {
                  if (uid.current === id) void refresh(id)
                }}
              />
            ))}
          {current === 'cuenta' && (
            <section className="panel stack">
              {me ? (
                <>
                  <div className="card-title">
                    <span className="ic">
                      <UserRound />
                    </span>
                    <h2>{me.name}</h2>
                  </div>
                  <p>{me.email}</p>
                  <p>
                    {admin ? 'Administración' : demo ? 'Cuenta de ejemplo' : 'Propietario'} · La
                    Castellana
                  </p>
                  {!admin && (
                    <div className="soft">
                      <b>Lotes vinculados</b>
                      <p>
                        {ownerLots.map((l) => l.code).join(', ') ||
                          'Pendiente de verificación por la administración'}
                      </p>
                    </div>
                  )}
                  <div className="button-row">
                    {!demo && (
                      <button className="btn outline" onClick={() => authOpen('change')}>
                        <KeyRound />
                        Cambiar contraseña
                      </button>
                    )}
                    <button className="btn" onClick={signOut}>
                      <LogOut />
                      {demo ? 'Salir del ejemplo' : 'Cerrar sesión'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h2>Acceso a su cuenta</h2>
                  <div className="button-row">
                    <button className="btn" onClick={() => authOpen()}>
                      <LockKeyhole />
                      Ingresar
                    </button>
                  </div>
                </>
              )}
            </section>
          )}
          <footer>
            <span>CRAVO SUR ENERGIA S.A.S</span>
            <span>La Castellana · Yopal, Casanare</span>
          </footer>
        </div>
      </main>
      <nav className="mobile-nav" aria-label="Accesos rápidos">
        {items.slice(0, 4).map(({ id: key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => goto(key)}
            aria-current={current === key ? 'page' : undefined}
          >
            <Icon />
            {key === 'resumen' ? 'Inicio' : key === 'inversion' ? 'Inversión' : label}
          </button>
        ))}
        <button onClick={() => setMenu(true)}>
          <Menu />
          Menú
        </button>
      </nav>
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
            if (['#registro', '#ingresar'].includes(location.hash))
              history.replaceState(null, '', '#resumen')
          }}
        />
      )}
    </div>
  )
}
