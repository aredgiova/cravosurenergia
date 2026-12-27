'use client'

import { useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Camera,
  FileText,
  HousePlug,
  Lightbulb,
  Map as MapIcon,
  MapPin,
} from 'lucide-react'
import { VirtualTour } from './VirtualTour'
import { SitePlan } from './SitePlan'
import styles from './Landing.module.css'

import { PublicHeader, PublicFooter } from './PublicNav'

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
    href: '/nosotros/',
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
  const [index, setIndex] = useState(0)
  const [tour, setTour] = useState(false)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const current = views[index]
  const turn = (by: number) => setIndex((i) => (i + by + views.length) % views.length)
  return (
    <div className={styles.site} id="inicio">
      <PublicHeader page="inicio" onAccess={onAccess} signedIn={signedIn} />
      <main>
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
                <a className={styles.outline} href="#recorrido-3d">
                  <MapIcon size={19} aria-hidden />
                  Recorrido en 3D
                </a>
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
        <VirtualTour />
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
              Somos una empresa fundada por ingenieros eléctricos en Yopal. Nacimos para coordinar
              el diseño eléctrico de La Castellana y trabajamos en proyectos solares y redes de baja
              y media tensión en distintas regiones de Colombia.
            </p>
            <div className={styles.companyLinks}>
              <a className={styles.access} href="/nosotros/">
                Conozca la empresa <ArrowRight size={17} />
              </a>
              <a className={styles.textLink} href="/contacto/">
                Contáctenos <ArrowUpRight size={17} />
              </a>
            </div>
            <DocumentLink href="/documentos/cravo-sur.pdf" label="Perfil de la empresa" />
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  )
}
