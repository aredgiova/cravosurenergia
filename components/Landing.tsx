'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Camera,
  FileText,
  HousePlug,
  Lightbulb,
  Map as MapIcon,
  MapPin,
  Menu,
  UserRound,
  X,
} from 'lucide-react'
import { SitePlan } from './SitePlan'
import styles from './Landing.module.css'

const sections = [
  ['inicio', 'Inicio'],
  ['la-castellana', 'El proyecto'],
  ['ubicacion', 'Ubicación'],
  ['nosotros', 'Nosotros'],
]
const views = [
  {
    asset: 'piedemonte',
    alt: 'Vista conceptual del piedemonte llanero al atardecer',
    title: 'La Castellana',
    copy: 'Un lugar para construir su hogar en el Llano, con la ingeniería eléctrica de Cravo Sur Energía.',
    cta: 'Conocer el proyecto',
    href: '#la-castellana',
  },
  {
    asset: 'vecindario',
    alt: 'Ilustración de una familia caminando junto a las luminarias de una vía residencial',
    title: 'El regreso a casa',
    copy: 'Imagine las calles de La Castellana al atardecer, con luz para acompañar el camino hasta su puerta.',
    cta: 'Ver el proyecto',
    href: '#la-castellana',
  },
  {
    asset: 'ingenieria',
    alt: 'Escena ilustrativa de dos profesionales revisando un plano de ingeniería eléctrica',
    title: 'Cravo Sur Energía',
    copy: 'Coordinamos el diseño de la red eléctrica y el alumbrado de las vías de La Castellana.',
    cta: 'Conocer la empresa',
    href: '#nosotros',
  },
]
function Photo({ index }: { index: number }) {
  const view = views[index]
  return (
    <figure className={styles.photo}>
      <img
        loading="lazy"
        src={'/media/' + view.asset + '.webp'}
        alt={view.alt}
        width={index === 1 ? 1920 : 1536}
        height={index === 1 ? 818 : 1024}
      />
      <figcaption>Imagen ilustrativa</figcaption>
    </figure>
  )
}
function DocumentLink({ href, label }: { href: string; label: string }) {
  return (
    <a className={styles.document} href={href} target="_blank" rel="noopener noreferrer">
      <FileText size={19} />
      {label} <span>PDF</span>
      <ArrowUpRight size={17} />
    </a>
  )
}
type LandingProps = { onAccess: () => void; signedIn: boolean }

export default function Landing({ onAccess, signedIn }: LandingProps) {
  const [nav, setNav] = useState(false)
  const [section, setSection] = useState('inicio')
  const [index, setIndex] = useState(0)
  const [tour, setTour] = useState(false)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const current = views[index]
  const turn = (by: number) => setIndex((i) => (i + by + views.length) % views.length)
  useEffect(() => {
    function onScroll() {
      const active = sections.filter(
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
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && nav) {
        setNav(false)
        menuButton.current?.focus()
      }
    }
    onScroll()
    document.addEventListener('keydown', escape)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      document.removeEventListener('keydown', escape)
      window.removeEventListener('scroll', onScroll)
    }
  }, [nav])

  return (
    <div className={styles.site} id="inicio">
      <header className={styles.header}>
        <div className={styles.bar}>
          <a
            className={styles.brand}
            href="#inicio"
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
                href={'#' + id}
                key={id}
                aria-current={section === id ? 'location' : undefined}
                onClick={() => setNav(false)}
              >
                {name}
              </a>
            ))}
          </nav>
          <button
            className={styles.access}
            onClick={() => {
              setNav(false)
              onAccess()
            }}
            aria-label={signedIn ? 'Volver a mi portal' : 'Portal de propietarios'}
          >
            <UserRound size={18} />
            <span>{signedIn ? 'Mi portal' : 'Portal de propietarios'}</span>
            <b>{signedIn ? 'Mi portal' : 'Ingresar'}</b>
          </button>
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
      <main onClick={() => setNav(false)}>
        <section
          className={styles.hero}
          aria-roledescription="carrusel"
          aria-label="La Castellana en imágenes"
          onTouchStart={(e) => {
            const p = e.touches[0]
            touch.current = e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null
          }}
          onTouchEnd={(e) => {
            const p = e.changedTouches[0]
            if (
              touch.current &&
              Math.abs(p.clientX - touch.current.x) > 60 &&
              Math.abs(p.clientY - touch.current.y) < 42
            )
              turn(p.clientX < touch.current.x ? 1 : -1)
            touch.current = null
          }}
        >
          {views.map((view, i) => (
            <img
              key={view.asset}
              className={styles.cover}
              src={'/media/' + view.asset + '.webp'}
              alt={view.alt}
              data-selected={i === index}
              aria-hidden={i !== index}
              data-photo={i}
              fetchPriority={i === 0 ? 'high' : 'low'}
            />
          ))}
          <div className={styles.interior}>
            <div className={styles.lead}>
              <p className={styles.locality}>
                <MapPin size={19} aria-hidden />
                Yopal, Casanare
              </p>
              <div aria-live="polite" aria-atomic="true" key={index} className={styles.caption}>
                <h1 data-long={index !== 0}>{current.title}</h1>
                <p>{current.copy}</p>
              </div>
              <div className={styles.actions}>
                <a className={styles.primary} href={current.href}>
                  {current.cta} <ArrowDown size={19} />
                </a>
                <button className={styles.outline} onClick={() => setTour(true)}>
                  <MapIcon size={19} />
                  Recorrer el plano
                </button>
              </div>
            </div>
            <div className={styles.controls}>
              <div className={styles.dots} aria-label="Elegir imagen">
                <span>0{index + 1}</span>
                {views.map((v, i) => (
                  <button
                    key={v.asset}
                    aria-label={'Imagen ' + (i + 1) + ' de ' + views.length}
                    onClick={() => setIndex(i)}
                    aria-pressed={index === i}
                  />
                ))}
                <span>0{views.length}</span>
              </div>
              <div className={styles.arrows}>
                <small>
                  <Camera size={15} /> Imagen ilustrativa
                </small>
                <button onClick={() => turn(-1)} aria-label="Imagen anterior">
                  <ArrowLeft size={21} />
                </button>
                <button onClick={() => turn(1)} aria-label="Imagen siguiente">
                  <ArrowRight size={21} />
                </button>
              </div>
            </div>
          </div>
        </section>
        <section id="la-castellana" className={styles.split}>
          <div className={styles.article}>
            <p className={styles.label}>El proyecto</p>
            <h2>Un hogar con luz propia</h2>
            <p>
              En La Castellana, dos glorietas y una red de calles dan forma a las manzanas de la
              urbanización. El diseño eléctrico acompaña ese trazado, desde las vías principales
              hasta cada lote.
            </p>
            <div className={styles.details}>
              <HousePlug />
              <div>
                <h3>Energía para su hogar</h3>
                <p>
                  Un punto eléctrico previsto para cada lote, pensado para las necesidades de la
                  vivienda.
                </p>
              </div>
            </div>
            <div className={styles.details}>
              <Lightbulb />
              <div>
                <h3>Calles iluminadas</h3>
                <p>
                  El alumbrado vial busca mejorar la visibilidad de los cruces y los accesos al
                  anochecer.
                </p>
              </div>
            </div>
            <DocumentLink href="/documentos/la-castellana.pdf" label="Ficha del proyecto" />
          </div>
          <Photo index={1} />
        </section>
        <SitePlan open={tour} onOpen={() => setTour(true)} onClose={() => setTour(false)} />
        <section className={styles.split} id="nosotros">
          <Photo index={2} />
          <div className={styles.article}>
            <p className={styles.label}>Nosotros</p>
            <h2>Cravo Sur Energía</h2>
            <p>
              Somos una empresa de ingeniería eléctrica en Yopal. En La Castellana aportamos nuestra
              experiencia en redes de distribución y alumbrado vial a la coordinación del diseño
              eléctrico.
            </p>
            <p>
              Estudiamos cómo llevar energía a las viviendas y dónde ubicar las luminarias según el
              ancho de las vías y los accesos. Un contratista especializado se encargará de la
              construcción.
            </p>
            <DocumentLink href="/documentos/cravo-sur.pdf" label="Perfil de la empresa" />
          </div>
        </section>
      </main>
      <footer className={styles.foot}>
        <div className={styles.bar}>
          <img src="/media/marca-clara.svg" alt="Cravo Sur Energía" width="162" height="42" />
          <p>
            CRAVO SUR ENERGIA S.A.S <span>·</span> Yopal, Casanare
          </p>
          <a href="#inicio">
            Volver arriba <ArrowUp size={16} />
          </a>
        </div>
      </footer>
    </div>
  )
}
