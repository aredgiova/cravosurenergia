'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Expand, MapPin, Navigation2, X } from 'lucide-react'
import styles from './SitePlan.module.css'

// Sistema de dibujo local sobre el esquema simplificado, sin coordenadas de propietarios.
const stops = [
  {
    title: 'Vista general',
    x: 50,
    y: 50,
    copy: 'La avenida Calle 80 bordea la urbanización por el norte y la calle 84 por el sur. Dos glorietas conectan las manzanas a ambos lados del corredor central.',
  },
  {
    title: 'Glorieta occidental',
    x: 31.9,
    y: 40.5,
    copy: 'Al occidente, las manzanas dibujan un arco alrededor de la glorieta. Desde aquí se distingue la vía que cruza el centro de La Castellana.',
  },
  {
    title: 'Corredor central',
    x: 50.2,
    y: 54.5,
    copy: 'El trazado del caño separa los dos sectores de la urbanización. El plano reserva espacios verdes a lo largo de su recorrido.',
  },
  {
    title: 'Glorieta oriental',
    x: 73.1,
    y: 66,
    copy: 'En el costado oriental, la segunda glorieta distribuye el paso hacia las calles de las manzanas y la carrera 3 Oeste.',
  },
]
const mapURL =
  'https://www.google.com/maps/@?api=1&map_action=map&center=5.2886%2C-72.4292&zoom=15&basemap=satellite'
function Diagram({ stop, select }: { stop: number; select: (n: number) => void }) {
  const point = stops[stop]
  return (
    <div className={styles.canvas}>
      <div
        className={styles.drawing}
        style={{
          transform: stop
            ? 'scale(1.73) translate(' + (50 - point.x) + '%, ' + (50 - point.y) + '%)'
            : 'none',
        }}
      >
        <img
          alt="Plano ilustrativo de La Castellana con dos glorietas y un corredor verde que atraviesa la urbanización"
          width="1120"
          height="900"
          src="/media/plano.svg"
        />
        {stops.slice(1).map((place, i) => (
          <button
            key={place.title}
            className={styles.point}
            style={{ left: place.x + '%', top: place.y + '%' }}
            aria-pressed={stop === i + 1}
            aria-label={'Ver ' + place.title.toLowerCase()}
            onClick={() => select(i + 1)}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <span aria-label="Norte" className={styles.north}>
        <Navigation2 size={18} fill="currentColor" />N
      </span>
    </div>
  )
}
type Props = { open: boolean; onOpen: () => void; onClose: () => void }

export function SitePlan({ open, onOpen, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [stop, setStop] = useState(0)
  const current = stops[stop]
  const go = (by: number) => setStop((n) => (n + by + stops.length) % stops.length)
  useEffect(() => {
    if (!open) return
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [open])
  function close() {
    onClose()
    setStop(0)
  }
  return (
    <section id="ubicacion" className={styles.area} aria-labelledby="plan-heading">
      <div className={styles.content}>
        <div className={styles.frame}>
          <Diagram
            stop={0}
            select={(n) => {
              setStop(n)
              onOpen()
            }}
          />
          <button onClick={onOpen} className={styles.open} aria-label="Ampliar plano">
            <Expand size={19} />
          </button>
        </div>
        <div className={styles.copy}>
          <p className={styles.label}>
            <MapPin size={18} /> Ubicación
          </p>
          <h2 id="plan-heading">La Castellana en Yopal</h2>
          <p>
            Explore el sector entre la avenida Calle 80 y la calle 84, al occidente de Yopal,
            Casanare. Seleccione los puntos del plano para recorrer sus calles y glorietas.
          </p>
          <button onClick={onOpen} className={styles.start}>
            Explorar el plano <ArrowRight size={18} />
          </button>
          <a href={mapURL} target="_blank" rel="noopener noreferrer" className={styles.google}>
            Ver sector en Google Maps <ArrowUpRight size={18} />
          </a>
          <small>
            Ubicación aproximada según el plano urbanístico de abril de 2014. La vista del sector no
            indica la entrada al predio.
          </small>
        </div>
      </div>
      {open && (
        <dialog
          ref={ref}
          className={styles.dialog}
          aria-labelledby="tour-heading"
          onCancel={(e) => {
            e.preventDefault()
            close()
          }}
          onClick={(e) => {
            if (e.target === ref.current) close()
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') go(-1)
            if (e.key === 'ArrowRight') go(1)
          }}
        >
          <div className={styles.window}>
            <div className={styles.head}>
              <h2 id="tour-heading">Recorrido por La Castellana</h2>
              <button onClick={close} aria-label="Cerrar recorrido">
                <X />
              </button>
            </div>
            <div className={styles.tour}>
              <Diagram stop={stop} select={setStop} />
              <div className={styles.guide}>
                <div aria-live="polite" aria-atomic="true">
                  <p className={styles.label}>
                    {stop === 0
                      ? 'Plano urbanístico'
                      : 'Parada ' + stop + ' de ' + (stops.length - 1)}
                  </p>
                  <h3>{current.title}</h3>
                  <p>{current.copy}</p>
                </div>
                <div className={styles.steps}>
                  <button onClick={() => go(-1)} aria-label="Anterior">
                    <ArrowLeft size={20} />
                  </button>
                  <button className={styles.start} onClick={() => go(1)}>
                    {stop === 0
                      ? 'Comenzar'
                      : stop === stops.length - 1
                        ? 'Vista general'
                        : 'Siguiente'}
                    <ArrowRight size={17} />
                  </button>
                </div>
                <small>
                  Esquema orientativo basado en el plano de 2014. El trazado puede diferir de las
                  condiciones actuales.
                </small>
              </div>
            </div>
          </div>
        </dialog>
      )}
    </section>
  )
}
