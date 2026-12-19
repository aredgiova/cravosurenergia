import type { Metadata } from 'next'
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Camera,
  HousePlug,
  LampWallUp,
  SolarPanel,
  UtilityPole,
} from 'lucide-react'
import { PublicHeader, PublicFooter } from '../../components/PublicNav'
import { topics } from '../../lib/contact'
import shared from '../../components/Landing.module.css'
import styles from './page.module.css'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Nosotros · Cravo Sur Energía',
  description:
    'Ingenieros eléctricos de Yopal. Desarrollamos proyectos de energía solar, redes de baja y media tensión y alumbrado vial en distintas regiones de Colombia.',
}

const services = [
  {
    key: 'solar',
    icon: SolarPanel,
    text: 'Estudiamos su consumo, el espacio disponible y las horas de sol para definir cuántos paneles necesita y dónde instalarlos.',
  },
  {
    key: 'baja',
    icon: HousePlug,
    text: 'Diseñamos la distribución de energía en viviendas, comercios y urbanizaciones, desde la acometida hasta los circuitos y sus protecciones.',
  },
  {
    key: 'media',
    icon: UtilityPole,
    text: 'Planeamos el trazado de la red y dimensionamos los transformadores según la demanda del proyecto y las condiciones de conexión.',
  },
  {
    key: 'alumbrado',
    icon: LampWallUp,
    text: 'Estudiamos el ancho de las vías, los cruces y los accesos para definir la ubicación y la altura de las luminarias.',
  },
] as const

export default function AboutPage() {
  return (
    <div className={shared.site} id="inicio">
      <PublicHeader page="nosotros" />
      <main>
        <section className={styles.hero}>
          <img
            src="/media/solar.webp"
            width="1942"
            height="809"
            fetchPriority="high"
            alt="Ilustración de paneles solares en el piedemonte llanero al atardecer"
          />
          <div className={styles.intro}>
            <p className={shared.label}>Nosotros</p>
            <h1>Cravo Sur Energía</h1>
            <p className={styles.lead}>
              Somos una empresa fundada por ingenieros eléctricos en Yopal. Desarrollamos proyectos
              solares y redes eléctricas en distintas regiones de Colombia.
            </p>
            <div className={shared.actions}>
              <a className={shared.primary} href="/contacto/">
                Hablemos de su proyecto <ArrowRight size={18} />
              </a>
              <a className={shared.outline} href="#servicios">
                Ver servicios <ArrowDown size={18} />
              </a>
            </div>
          </div>
          <small>
            <Camera size={15} /> Imagen ilustrativa
          </small>
        </section>
        <section id="servicios" className={styles.services}>
          <h2>Nuestros servicios</h2>
          <div className={styles.grid}>
            {services.map(({ key, icon: Icon, text }) => (
              <a
                key={key}
                href={'/contacto/?tema=' + key}
                className={styles.service}
                aria-label={'Consultar sobre ' + topics[key].toLowerCase()}
              >
                <Icon size={38} strokeWidth={1.6} />
                <h3>{topics[key]}</h3>
                <p>{text}</p>
                <span>
                  Consultar <ArrowUpRight size={17} />
                </span>
              </a>
            ))}
          </div>
        </section>
        <section className={styles.origin}>
          <div className={shared.split}>
            <figure className={shared.photo}>
              <img
                src="/media/ingenieria.webp"
                width="1536"
                height="1024"
                fetchPriority="low"
                alt="Ilustración de dos profesionales revisando el trazado de una red eléctrica"
              />
              <figcaption>Imagen ilustrativa</figcaption>
            </figure>
            <div className={shared.article}>
              <p className={shared.label}>Nuestro origen</p>
              <h2>Todo empezó en La Castellana</h2>
              <p>
                Cravo Sur Energía nació para gestionar el componente eléctrico de esta urbanización
                en Yopal, Casanare. Coordinamos el diseño de la red que llevará energía a cada lote
                y del alumbrado de sus calles. La construcción estará a cargo de un contratista
                especializado.
              </p>
              <p>
                Hoy también acompañamos a familias, empresas y urbanizadores en otros lugares del
                país. Nuestro propósito es que cada proyecto cuente con una red segura, adecuada a
                sus necesidades y preparada para crecer.
              </p>
              <a className={shared.document} href="/#la-castellana">
                Conocer La Castellana <ArrowRight size={18} />
              </a>
            </div>
          </div>
        </section>
        <section className={styles.cta}>
          <div>
            <h2>¿Tiene un proyecto en mente?</h2>
            <p>Cuéntenos dónde está y qué necesita conectar o iluminar.</p>
          </div>
          <a href="/contacto/" className={shared.primary}>
            Contáctenos <ArrowRight size={18} />
          </a>
        </section>
      </main>
      <PublicFooter />
    </div>
  )
}
