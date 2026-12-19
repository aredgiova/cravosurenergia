'use client'

import { useRef, useState } from 'react'
import { BookOpen, Building2, Eye, FileText, Plus, ReceiptText, Search, X } from 'lucide-react'
import styles from './Resources.module.css'

const files = [
  {
    title: 'Guía para propietarios',
    description:
      'El valor por punto eléctrico, la distribución de las cuotas y las verificaciones previas al pago.',
    path: '/archivos/guia.pdf',
    filename: 'Guia-La-Castellana.pdf',
    pages: 1,
    icon: FileText,
  },
  {
    title: 'Su inversión en La Castellana',
    description:
      'Un recorrido ilustrado por la red eléctrica y la iluminación proyectadas en la urbanización.',
    path: '/archivos/inversion.pdf',
    filename: 'Su-inversion-en-La-Castellana.pdf',
    pages: 4,
    icon: BookOpen,
  },
  {
    title: 'Perfil de Cravo Sur Energía',
    description:
      'Quién administra el recaudo, cómo se verifican los abonos y quién estará a cargo de la obra.',
    path: '/archivos/perfil.pdf',
    filename: 'Perfil-Cravo-Sur-Energia.pdf',
    pages: 1,
    icon: Building2,
  },
]

export function Documents() {
  return (
    <div className={styles.resources}>
      <section className={styles.panel} aria-labelledby="documentos-proyecto">
        <h2 id="documentos-proyecto" className={styles.heading}>
          Proyecto La Castellana
        </h2>
        <ul className={styles.list}>
          {files.map(({ title, description, path, filename, pages, icon: Icon }) => (
            <li key={path} className={styles.document}>
              <span className={styles.symbol}>
                <Icon aria-hidden="true" size={24} />
              </span>
              <div className={styles.copy}>
                <h3>{title}</h3>
                <p>{description}</p>
                <span className={styles.metadata}>
                  PDF · {pages} {pages === 1 ? 'página' : 'páginas'}
                </span>
              </div>
              <div className={styles.actions}>
                <a
                  className={styles.open}
                  href={path}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Ver PDF de ${title} en una pestaña nueva`}
                >
                  <Eye size={17} aria-hidden="true" /> Ver PDF
                </a>
                <a
                  className={styles.download}
                  href={path}
                  download={filename}
                  aria-label={`Descargar ${title} en PDF`}
                >
                  Descargar
                </a>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <aside className={styles.note} aria-labelledby="consultar-abonos">
        <ReceiptText size={23} aria-hidden="true" />
        <div>
          <h2 id="consultar-abonos">¿Dónde consulto mis abonos?</h2>
          <p>
            Estos archivos son de consulta general. Para ver los abonos de su lote, entre en
            <strong> Mi inversión</strong> y revise el <strong>Historial de pagos</strong>. Solo los
            pagos con estado <strong>Confirmado</strong> reducen su saldo. Allí también puede
            imprimir su estado de cuenta.
          </p>
          <p>Si su lote aún no aparece, solicite a la administración que lo vincule a su cuenta.</p>
        </div>
      </aside>
    </div>
  )
}

const topics = [
  {
    title: 'Su inversión',
    items: [
      {
        question: '¿Por qué invertir casi lo que pagué por mi lote?',
        answer:
          'Es una decisión importante para su presupuesto. La red proyectada busca llevar energía a los lotes. Con el servicio activo, podrá iluminar su vivienda y usar equipos como una nevera. La iluminación de las vías también ayudaría a orientarse al anochecer. Para evaluar la inversión, pida por escrito qué cubre el valor del punto y qué gastos quedarían a su cargo.',
      },
      {
        question: '¿Cuánto se puede valorizar mi lote?',
        answer:
          'Contar con infraestructura eléctrica e iluminación puede hacer el lote más atractivo para compradores. La valorización también depende del mercado, la ubicación y las características del predio. No se puede garantizar un aumento de precio ni la recuperación de la inversión al vender.',
      },
      {
        question: '¿El punto eléctrico incluye el medidor y la acometida?',
        answer:
          'El punto es el lugar previsto para conectar su lote a la red. Para saber si el medidor, la acometida o las instalaciones internas están incluidos, solicite el alcance y las exclusiones por escrito antes de pagar.',
      },
    ],
  },
  {
    title: 'Plan de pagos',
    items: [
      {
        question: '¿Cuál es la inversión por punto eléctrico y cómo se paga?',
        answer:
          'La inversión total es de $12.300.000 por punto. Después de la cuota inicial de $2.500.000, el saldo de $9.800.000 se distribuye en 14 cuotas de $700.000 cada una. Los valores están en pesos colombianos. El consumo de energía se factura por separado.',
        keywords: 'precio valor costo recibo luz tarifa',
      },
      {
        question: '¿Cuándo vence cada cuota y dónde puedo pagar?',
        answer:
          'La frecuencia de las cuotas y las fechas de vencimiento están por confirmar. Aún no se han publicado canales de pago. Antes de transferir, espere el calendario y confirme por escrito con la administración el beneficiario, la cuenta autorizada y la referencia de su lote.',
        keywords: 'mensual mensualidad plazo banco consignar',
      },
      {
        question: '¿Qué significan los estados de mis pagos?',
        answer:
          'En Mi inversión, abra el Historial de pagos. “Confirmado” indica que el abono ya se aplicó al saldo del lote. “En revisión” indica que la verificación sigue pendiente. “Anulado” identifica un movimiento que no se cuenta como abono. Allí puede imprimir su estado de cuenta.',
      },
      {
        question: '¿Qué hago si ya pagué y el saldo sigue igual?',
        answer:
          'Revise el estado del abono en Mi inversión. Si falta un pago o encuentra una diferencia, conserve el comprobante y solicite una revisión a la administración. Tenga a mano la referencia del lote, la fecha, el valor y el número de la operación. Evite repetir el pago.',
        keywords: 'soporte recibo error transferencia',
      },
    ],
  },
  {
    title: 'Acceso y seguridad',
    items: [
      {
        question: '¿Cómo activo mi acceso al portal?',
        answer:
          'Solo la administración de Cravo Sur Energía puede crear su cuenta. Solicite su invitación, abra el enlace privado y elija una contraseña. Al ver «Ingreso confirmado», seleccione Ingresar y use su correo y contraseña. Si el enlace ya venció, solicite uno nuevo. Nunca lo comparta.',
        keywords: 'registro invitación activar usuario contraseña ingreso correo',
      },
      {
        question: '¿Cómo ingreso a mi cuenta y por qué no veo mi lote?',
        answer:
          'Inicie sesión con el correo electrónico y la contraseña de su cuenta. Para consultar el saldo, la administración debe vincular el lote a ese correo. Si aún no aparece o ve un lote que no le corresponde, solicite a la administración que revise la vinculación. Nunca comparta su contraseña.',
        keywords: 'acceso registro entrar usuario clave email',
      },
      {
        question: 'Me enviaron otra cuenta bancaria. ¿Puedo transferir?',
        answer:
          'Espere antes de hacer el pago. Confirme la información con la administración por un medio que ya haya verificado, sin usar enlaces ni teléfonos del mensaje recibido. Si ya hizo la transferencia, comuníquese de inmediato con su banco. No comparta claves, códigos de seguridad ni fotos de tarjetas.',
        keywords: 'fraude estafa whatsapp cambio suplantación',
      },
    ],
  },
  {
    title: 'Recaudo y ejecución de la obra',
    items: [
      {
        question: '¿Qué hace Cravo Sur Energía y quién construye la red?',
        answer:
          'Cravo Sur Energía administra el recaudo de La Castellana, verifica los abonos por lote y atiende consultas sobre saldos y cuotas. Para ejecutar la obra eléctrica se contratará a otra empresa. La gestión del recaudo es independiente de la facturación por consumo de energía.',
      },
      {
        question: '¿Cuándo comenzará la obra y cuándo tendré energía?',
        answer:
          'Las fechas de inicio de obra y de conexión están pendientes de confirmación. Completar el pago del punto por sí solo no fija una fecha de conexión ni activa el servicio.',
        keywords: 'cronograma entrega instalación',
      },
    ],
  },
]

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d)[.,](?=\d)/g, '$1')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function Help() {
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const terms = normalize(query).split(' ').filter(Boolean)
  const results = topics.map(({ title, items }) => ({
    title,
    items: items.filter((item) => {
      const keywords = 'keywords' in item ? item.keywords : ''
      const text = normalize([title, item.question, item.answer, keywords].join(' '))
      return terms.every((term) => text.includes(term))
    }),
  }))
  const count = results.reduce((sum, topic) => sum + topic.items.length, 0)

  function clearSearch() {
    setQuery('')
    input.current?.focus()
  }

  return (
    <div className={styles.resources}>
      <section className={styles.panel} aria-labelledby="titulo-preguntas">
        <h2 id="titulo-preguntas" className={styles.heading}>
          Preguntas frecuentes
        </h2>
        <div className={styles.search} role="search">
          <Search size={19} aria-hidden="true" />
          <input
            ref={input}
            aria-label="Buscar en las preguntas frecuentes"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por tema o palabra"
          />
          {query && (
            <button type="button" aria-label="Limpiar búsqueda" onClick={clearSearch}>
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        <div role="status" className={styles.status}>
          {terms.length > 0 &&
            (count > 0
              ? `${count} ${count === 1 ? 'pregunta encontrada' : 'preguntas encontradas'}`
              : 'No encontramos preguntas con esos términos.')}
        </div>
        {count === 0 && (
          <div className={styles.empty}>
            <p>Pruebe con “cuotas”, “saldo” o “conexión”.</p>
            <button type="button" onClick={clearSearch}>
              Ver todas las preguntas
            </button>
          </div>
        )}
        {results.map(
          ({ title, items }) =>
            items.length > 0 && (
              <section key={title} className={styles.topic}>
                <h3>{title}</h3>
                {items.map(({ question, answer }) => (
                  <details key={question} className={styles.entry}>
                    <summary>
                      {question}
                      <Plus size={19} aria-hidden="true" />
                    </summary>
                    <p>{answer}</p>
                  </details>
                ))}
              </section>
            ),
        )}
      </section>
    </div>
  )
}
