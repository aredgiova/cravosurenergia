'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Menu, UserRound, X } from 'lucide-react'
import styles from './Landing.module.css'

const sections = [
  ['inicio', 'Inicio'],
  ['la-castellana', 'El proyecto'],
  ['ubicacion', 'Ubicación'],
] as const
const pages = [
  ['nosotros', 'Nosotros'],
  ['contacto', 'Contacto'],
] as const

type HeaderProps =
  { page: 'inicio'; onAccess: () => void; signedIn: boolean } | { page: 'nosotros' | 'contacto' }

export function PublicHeader(props: HeaderProps) {
  const [nav, setNav] = useState(false)
  const [section, setSection] = useState<string>(props.page)
  const menuButton = useRef<HTMLButtonElement>(null)
  const header = useRef<HTMLElement>(null)
  const signedIn = props.page === 'inicio' && props.signedIn
  useEffect(() => {
    if (props.page !== 'inicio') return
    function onScroll() {
      const active = [...sections, pages[0]].filter(
        ([id]) =>
          (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <=
          window.innerHeight * 0.33,
      )
      setSection(
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2 &&
          window.scrollY > 0
          ? 'nosotros'
          : (active.at(-1)?.[0] ?? 'inicio'),
      )
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [props.page])
  useEffect(() => {
    if (!nav) return
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setNav(false)
        menuButton.current?.focus()
      }
    }
    function dismiss(e: Event) {
      if (!header.current?.contains(e.target as Node)) setNav(false)
    }
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [nav])
  const home = props.page === 'inicio' ? '' : '/'
  const access = (
    <>
      <UserRound size={18} />
      <span>{signedIn ? 'Mi portal' : 'Portal de propietarios'}</span>
      <b>{signedIn ? 'Mi portal' : 'Ingresar'}</b>
    </>
  )
  return (
    <header className={styles.header} ref={header}>
      <div className={styles.bar}>
        <a
          className={styles.brand}
          href={home + '#inicio'}
          aria-label="Cravo Sur Energía, inicio"
          onClick={() => setNav(false)}
        >
          <img src="/media/marca.svg" alt="Cravo Sur Energía" width="178" height="46" />
        </a>
        <nav
          id="landing-nav"
          aria-label="Navegación del sitio"
          className={styles.navigation}
          data-open={nav}
        >
          {sections.map(([id, name]) => (
            <a
              href={home + '#' + id}
              key={id}
              aria-current={section === id ? 'location' : undefined}
              onClick={() => setNav(false)}
            >
              {name}
            </a>
          ))}
          {pages.map(([id, name]) => (
            <a
              href={'/' + id + '/'}
              key={id}
              aria-current={section === id ? (home ? 'page' : 'location') : undefined}
              onClick={() => setNav(false)}
            >
              {name}
            </a>
          ))}
        </nav>
        {props.page === 'inicio' ? (
          <button
            className={styles.access}
            onClick={() => {
              setNav(false)
              props.onAccess()
            }}
            aria-label={signedIn ? 'Volver a mi portal' : 'Portal de propietarios'}
          >
            {access}
          </button>
        ) : (
          <a className={styles.access} href="/#ingresar" aria-label="Portal de propietarios">
            {access}
          </a>
        )}
        <button
          ref={menuButton}
          className={styles.menu}
          onClick={() => setNav(!nav)}
          aria-expanded={nav}
          aria-controls="landing-nav"
          aria-label={nav ? 'Cerrar menú' : 'Abrir menú'}
        >
          {nav ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  )
}

export function PublicFooter() {
  return (
    <footer className={styles.foot}>
      <div className={styles.bar}>
        <a href="/#inicio" aria-label="Inicio de Cravo Sur Energía">
          <img src="/media/marca-clara.svg" alt="Cravo Sur Energía" width="162" height="42" />
        </a>
        <p>
          CRAVO SUR ENERGIA S.A.S <span>·</span> Yopal, Casanare
        </p>
        <nav aria-label="Enlaces de la empresa" className={styles.footerNav}>
          <a href="/nosotros/">Nosotros</a>
          <a href="/contacto/">Contacto</a>
          <a href="#inicio">
            Volver arriba <ArrowUp size={16} />
          </a>
        </nav>
      </div>
    </footer>
  )
}
