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
  Globe,
  LandPlot,
} from 'lucide-react'
import { getNews } from '../lib/news'
import { db, getPrivate, writeAdmin } from '../lib/database'
import { type Page, type PortalData, emptyData, type AdminAction, type News } from '../lib/portal'
import { Balance, History, Plan, Estimate } from './Investment'
import { Project, Milestones, Banner } from './Project'
import { dateLabel } from '../lib/finance'

const Admin = dynamic(() => import('./Admin').then((m) => m.Admin))
const AdminMfa = dynamic(() => import('./AdminMfa').then((m) => m.AdminMfa))
const Documents = dynamic(() => import('./Resources').then((m) => m.Documents))
const Help = dynamic(() => import('./Resources').then((m) => m.Help))

const items = [
  { id: 'resumen', label: 'Resumen', icon: LayoutDashboard },
  { id: 'inversion', label: 'Mi inversión', icon: Wallet },
  { id: 'proyecto', label: 'Proyecto', icon: HardHat },
  { id: 'documentos', label: 'Documentos', icon: FolderOpen },
  { id: 'ayuda', label: 'Ayuda', icon: CircleHelp },
  { id: 'administracion', label: 'Administración', icon: ShieldCheck },
  { id: 'cuenta', label: 'Mi cuenta', icon: UserRound },
] as const

type OwnerProps = {
  id: string
  revision: number
  signOut: () => Promise<void>
  changePassword: () => void
}

const pageFromLocation = (): Page =>
  items.find((t) => t.id === location.hash.slice(1))?.id ?? 'resumen'

export default function OwnerArea({ id, revision, signOut, changePassword }: OwnerProps) {
  const [page, setPage] = useState<Page>('resumen')
  const [menu, setMenu] = useState(false)
  const [secondFactor, setSecondFactor] = useState(false)
  const [privateData, setPrivateData] = useState<Omit<PortalData, 'updates'>>(emptyData)
  const [news, setNews] = useState<News[]>([])
  const [lotId, setLotId] = useState('')
  const [newsError, setNewsError] = useState(false)
  const [problem, setProblem] = useState(false)
  const [loading, setLoading] = useState(false)

  const uid = useRef(id)
  const serial = useRef(0)
  const refreshing = useRef(false)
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
  const refresh = useCallback(async (userId: string, background = false) => {
    if (background && refreshing.current) return
    const request = ++serial.current
    refreshing.current = true
    if (!background) setLoading(true)
    try {
      const fresh = await getPrivate()
      if (request !== serial.current || uid.current !== userId) return
      const profile = fresh.profiles.find((p) => p.id === userId)
      if (!profile || !fresh.terms) throw Error('Perfil pendiente')
      // Este indicador solo controla la interfaz. PostgreSQL exige aal2 en cada operación.
      const assurance = profile.is_admin
        ? await db?.auth.mfa.getAuthenticatorAssuranceLevel()
        : null
      if (request !== serial.current || uid.current !== userId) return
      if (assurance?.error) throw Error('No se pudo verificar el segundo factor')
      setSecondFactor(assurance?.data?.currentLevel === 'aal2')
      // Conserve incluso la selección inicial para evitar mostrar otro saldo tras un traslado.
      setLotId((selected) => selected || fresh.lots.find((l) => l.owner_id === userId)?.id || '')
      setPrivateData(fresh)
      setProblem(false)
    } catch {
      if (request === serial.current) {
        setSecondFactor(false)
        setPrivateData(emptyData)
        setProblem(true)
      }
    } finally {
      if (request === serial.current) {
        refreshing.current = false
        if (!background) setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    uid.current = id
    const change = () => {
      setPage(pageFromLocation())
      setMenu(false)
    }
    change()
    window.addEventListener('hashchange', change)
    window.addEventListener('popstate', change)
    void refreshNews()
    return () => {
      uid.current = ''
      serial.current++
      newsSerial.current++
      window.removeEventListener('hashchange', change)
      window.removeEventListener('popstate', change)
    }
  }, [id, refreshNews])
  useEffect(() => {
    void refresh(id)
  }, [id, revision, refresh])
  useEffect(() => {
    if (menu) mobileMenu.current?.showModal()
    else mobileMenu.current?.close()
  }, [menu])

  const data = privateData
  const me = data.profiles.find((p) => p.id === id)
  const terms = data.terms
  const ownerLots = me ? data.lots.filter((l) => l.owner_id === me.id) : []
  const lot = ownerLots.find((l) => l.id === lotId)
  const missingLot = !!lotId && !lot
  const payments = lot ? data.payments.filter((p) => p.lot_id === lot.id) : []
  const admin = !!me?.is_admin
  const isOwner = me?.is_admin === false
  useEffect(() => {
    if (!isOwner) return
    function revalidate() {
      if (document.visibilityState === 'visible') void refresh(id, true)
    }
    const timer = window.setInterval(revalidate, 60_000)
    document.addEventListener('visibilitychange', revalidate)
    window.addEventListener('focus', revalidate)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', revalidate)
      window.removeEventListener('focus', revalidate)
    }
  }, [id, isOwner, refresh])

  const current = page === 'administracion' && !admin ? 'cuenta' : page
  const showsLots = current === 'resumen' || current === 'inversion'
  const title = items.find((t) => t.id === current)!.label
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
          <a className="nav-item" href="#inicio">
            <Globe /> Sitio público
          </a>
          <a
            className="side-guide"
            href="/documentos/la-castellana.pdf"
            target="_blank"
            rel="noopener noreferrer"
          >
            <FileText />
            <span>
              La Castellana<small>Consultar PDF</small>
            </span>
          </a>
          {me ? (
            <>
              <button className="profile" onClick={() => goto('cuenta')}>
                <span className="avatar">{me.name.slice(0, 1).toUpperCase()}</span>
                <span>
                  {me.name}
                  <small>{admin ? 'Administración' : 'Propietario'}</small>
                </span>
              </button>
              <button className="nav-item" onClick={signOut}>
                <LogOut />
                Cerrar sesión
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
            <button className="profile-btn" onClick={() => goto('cuenta')} aria-label="Mi cuenta">
              <span className="avatar">{me ? me.name[0].toUpperCase() : <UserRound />}</span>
              <span>{me?.name.split(' ')[0]}</span>
              <ChevronDown />
            </button>
          </div>
        </header>
        <div className="content">
          {problem && (
            <div className="notice" role="alert">
              No se pudo verificar la cuenta.{' '}
              <button className="link" onClick={() => refresh(id)}>
                Reintentar
              </button>{' '}
              <button className="link" onClick={signOut}>
                Cerrar sesión
              </button>
            </div>
          )}
          {!problem && !me && (
            <p className="soft" role="status">
              Consultando su cuenta…
            </p>
          )}
          {me && terms && (
            <>
              {newsError && (
                <div className="notice">
                  No se pudieron actualizar los comunicados.{' '}
                  <button className="link" onClick={refreshNews}>
                    Reintentar
                  </button>
                </div>
              )}
              {missingLot && (
                <div className="notice" role="status">
                  El lote que consultaba ya no está vinculado a su cuenta.{' '}
                  {ownerLots.length > 0 && showsLots
                    ? 'Seleccione otro lote para consultar sus pagos.'
                    : 'Si tiene dudas, comuníquese con la administración.'}
                </div>
              )}
              {showsLots && (
                <div className="row lot-row">
                  <h2>{current === 'resumen' ? 'Hola, ' + me.name.split(' ')[0] : me.name}</h2>
                  {(ownerLots.length > 1 || (missingLot && ownerLots.length > 0)) && (
                    <label className="lot-picker">
                      <LandPlot size={18} />
                      Lote
                      <select value={lot?.id ?? ''} onChange={(e) => setLotId(e.target.value)}>
                        {missingLot && (
                          <option value="" disabled>
                            Elegir lote
                          </option>
                        )}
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
                  <div className={missingLot ? undefined : 'split'}>
                    {lot ? (
                      <Balance
                        terms={terms}
                        payments={payments}
                        lot={lot}
                        onDetails={() => goto('inversion')}
                      />
                    ) : (
                      !missingLot && (
                        <Plan
                          terms={terms}
                          waiting={!admin}
                          onAccess={() => goto('administracion')}
                        />
                      )
                    )}
                    <Milestones news={news} open={() => goto('proyecto')} />
                  </div>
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
                !missingLot &&
                (lot ? (
                  <History
                    key={lot.id}
                    name={me.name}
                    payments={payments}
                    lot={lot}
                    terms={terms}
                  />
                ) : (
                  <>
                    {!admin && (
                      <div className="notice">
                        Para ver sus abonos, solicite a la administración la vinculación de su lote
                        al correo {me.email}.
                      </div>
                    )}
                    <div className="split">
                      <Plan
                        terms={terms}
                        waiting={!admin}
                        onAccess={() => goto('administracion')}
                      />
                      <Estimate terms={terms} />
                    </div>
                    <section className="panel stack">
                      <div className="card-title">
                        <span className="ic">
                          <ShieldCheck />
                        </span>
                        <h2>Antes de pagar</h2>
                      </div>
                      <p>
                        Espere la confirmación por escrito de las fechas, el beneficiario y los
                        canales autorizados. Verifique la referencia de su lote y conserve el
                        comprobante. El portal no recibe transferencias.
                      </p>
                    </section>
                  </>
                ))}
              {current === 'proyecto' && <Project news={news} />}
              {current === 'documentos' && <Documents />}
              {current === 'ayuda' && <Help terms={terms} />}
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
                  <div className="card-title">
                    <span className="ic">
                      <UserRound />
                    </span>{' '}
                    <h2>{me.name}</h2>
                  </div>
                  <p>{me.email}</p>
                  <p>{admin ? 'Administración' : 'Propietario'} · La Castellana</p>
                  {!admin && (
                    <div className="soft">
                      <b>Lotes vinculados</b>
                      <p>
                        {ownerLots.map((l) => l.code).join(', ') ||
                          (missingLot
                            ? 'No tiene lotes vinculados actualmente.'
                            : 'Pendiente de verificación por la administración')}
                      </p>
                    </div>
                  )}
                  <div className="button-row">
                    <button className="btn outline" onClick={changePassword}>
                      <KeyRound /> Cambiar contraseña
                    </button>
                    <button className="btn" onClick={signOut}>
                      <LogOut />
                      Cerrar sesión
                    </button>
                  </div>
                </section>
              )}
            </>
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
    </div>
  )
}
