import type { Metadata } from 'next'
import { Camera, Mail, MapPin } from 'lucide-react'
import { PublicHeader, PublicFooter } from '../../components/PublicNav'
import shared from '../../components/Landing.module.css'
import { isTopic } from '../../lib/contact'
import { ContactForm } from './ContactForm'
import styles from './page.module.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Contacto · Cravo Sur Energía',
  description:
    'Contacte a Cravo Sur Energía en Yopal para hablar de su proyecto solar, sus redes eléctricas, alumbrado o La Castellana.',
}

type Props = { searchParams: Promise<{ tema?: string | string[] }> }
export default async function ContactPage({ searchParams }: Props) {
  const { tema } = await searchParams
  const topic = isTopic(tema) ? tema : ''
  return (
    <div className={shared.site} id="inicio">
      <PublicHeader page="contacto" />
      <main className={styles.layout}>
        <section className={styles.intro}>
          <img src="/media/piedemonte.webp" alt="" fetchPriority="high" />
          <div>
            <p className={shared.label}>Contacto</p>
            <h1>Hablemos de su proyecto</h1>
            <p className={styles.lead}>
              ¿Quiere saber más sobre Cravo Sur Energía o nuestros servicios? Por ahora recibimos
              consultas solo por el formulario. Le responderemos al correo que indique.
            </p>
            <address>
              <span>
                <Mail size={21} />
                contacto@cravosurenergia.com
              </span>
              <span>
                <MapPin size={21} /> Yopal, Casanare, Colombia
              </span>
            </address>
          </div>
          <small>
            <Camera size={15} /> Imagen ilustrativa
          </small>
        </section>
        <section className={styles.panel} aria-label="Formulario de contacto">
          <ContactForm key={topic} topic={topic} />
        </section>
      </main>
      <PublicFooter />
    </div>
  )
}
