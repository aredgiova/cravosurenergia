'use client'

import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { ArrowUpRight, Expand, MapPin, Moon, Search, X } from 'lucide-react'
import styles from './VirtualTour.module.css'

const viewer = '/recorrido-castellana/index.html'

export function VirtualTour() {
  const [source, setSource] = useState('')
  const frame = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!source || !frame.current) return
    const dialog = frame.current
    dialog.showModal()
    return () => dialog.close()
  }, [source])

  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return
    if (typeof HTMLDialogElement === 'undefined' || !HTMLDialogElement.prototype.showModal) return
    event.preventDefault()
    setSource(event.currentTarget.getAttribute('href') || viewer)
  }

  return (
    <section id="recorrido-3d" className={styles.tour} aria-labelledby="virtual-tour-title">
      <div className={styles.content}>
        <div className={styles.copy}>
          <p className={styles.label}>Recorrido virtual</p>
          <h2 id="virtual-tour-title">Ubique su lote en La Castellana</h2>
          <p className={styles.intro}>
            Elija la etapa, la manzana y el lote. Recorra las calles a pie o desde el aire y cambie
            del día a la noche para ver la iluminación proyectada.
          </p>
          <div className={styles.actions}>
            <a href={viewer} className={styles.start} onClick={open} aria-haspopup="dialog">
              <Expand size={19} aria-hidden /> Explorar en 3D
            </a>
            <a href={viewer + '?buscar=1'} className={styles.find} onClick={open} aria-haspopup="dialog">
              <Search size={18} aria-hidden /> Buscar lote
            </a>
          </div>
          <small>Simulación ilustrativa. Las ubicaciones son aproximadas.</small>
        </div>
        <div className={styles.map}>
          <a href={viewer} onClick={open} aria-label="Abrir vista aérea de La Castellana" aria-haspopup="dialog">
            <img
              src="/recorrido-castellana/portada.webp"
              width="1408"
              height="880"
              loading="lazy"
              decoding="async"
              alt="Vista aérea nocturna de las dos etapas y sus glorietas"
            />
            <span className={styles.night}><Moon size={16} aria-hidden /> Vista nocturna</span>
            <span className={styles.expand}><Expand size={19} aria-hidden /></span>
          </a>
          {[1, 2].map((stage) => (
            <a
              key={stage}
              className={styles.marker}
              data-stage={stage}
              href={viewer + '?etapa=' + stage}
              onClick={open}
              aria-label={'Recorrer etapa ' + stage}
              aria-haspopup="dialog"
            >
              <MapPin size={16} aria-hidden /> Etapa {stage}
            </a>
          ))}
        </div>
      </div>
      {source && (
        <dialog
          ref={frame}
          className={styles.modal}
          aria-label="Recorrido en 3D por La Castellana"
          onCancel={(e) => {
            e.preventDefault()
            setSource('')
          }}
        >
          <div className={styles.toolbar}>
            <button type="button" aria-label="Cerrar recorrido en 3D" onClick={() => setSource('')}>
              <X size={19} aria-hidden /> Volver a la página
            </button>
            <a href={source} target="_blank" rel="noopener noreferrer">
              Abrir en otra pestaña <ArrowUpRight size={17} aria-hidden />
            </a>
          </div>
          <iframe title="Visor interactivo de La Castellana" src={source} allowFullScreen />
        </dialog>
      )}
    </section>
  )
}
