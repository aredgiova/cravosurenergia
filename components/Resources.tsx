'use client'

import { useRef, useState } from 'react'
import { BookOpen, Building2, Eye, Plus, ReceiptText, Search, X } from 'lucide-react'
import { pesos, planTotal, type Terms } from '../lib/finance'
import styles from './Resources.module.css'

const files = [
  {
    title: 'Proyecto eléctrico de La Castellana',
    description: 'Conozca la red eléctrica y la iluminación previstas para la urbanización.',
    path: '/documentos/la-castellana.pdf',
    filename: 'La-Castellana.pdf',
    icon: BookOpen,
  },
  {
    title: 'Perfil de Cravo Sur Energía',
    description: 'Conozca el papel de la administración y de la empresa encargada de la obra.',
    path: '/documentos/cravo-sur.pdf',
    filename: 'Cravo-Sur-Energia.pdf',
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
          {files.map(({ title, description, path, filename, icon: Icon }) => (
            <li key={path} className={styles.document}>
              <span className={styles.symbol}>
                <Icon aria-hidden="true" size={24} />
              </span>
              <div className={styles.copy}>
                <h3>{title}</h3>
                <p>{description}</p>
                <span className={styles.metadata}>PDF · 1 página</span>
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
            Con su sesión iniciada, consulte el plan de su lote en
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

function getTopics(terms: Terms) {
  return [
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
          answer: `La inversión total por punto eléctrico es de ${pesos(planTotal(terms))}. El plan incluye una cuota inicial de ${pesos(terms.initial)} y ${terms.installments} ${terms.installments === 1 ? 'cuota' : 'cuotas'} de ${pesos(terms.installment)}. Los valores están en pesos colombianos. El consumo de energía se factura por separado.`,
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
            'La administración revisa el extracto bancario y registra los abonos manualmente. Por eso el pago puede tardar en aparecer o en quedar confirmado. En Mi inversión verá la fecha del abono en el banco, aunque la administración lo registre días después. Si falta un pago, conserve el comprobante y solicite una revisión con el código del lote, la fecha, el valor y el número de operación. Evite repetir el pago.',
          keywords: 'soporte recibo error transferencia',
        },
        {
          question: '¿Qué pasa con los abonos anteriores si cambia el titular?',
          answer:
            'El historial de pagos se conserva con el lote. En Mi inversión, el nuevo titular puede consultar las fechas, los valores y el estado de los abonos anteriores. Las referencias bancarias del titular anterior permanecen privadas. Los pagos confirmados siguen reduciendo el saldo del lote.',
          keywords: 'traspaso venta comprador compra historial anterior',
        },
      ],
    },
    {
      title: 'Acceso y seguridad',
      items: [
        {
          question: '¿Cómo activo mi acceso al portal?',
          answer:
            'Solo la administración de Cravo Sur Energía puede crear su cuenta. Recibirá un enlace por correo y una clave inicial por otro canal. Pulse «Confirmar mi ingreso», confirme su correo en el portal e ingrese la clave inicial. Cámbiela por una contraseña personal de al menos 12 caracteres y repítala. Luego ingrese con su correo y su nueva contraseña.',
          keywords: 'registro invitación activar usuario contraseña ingreso correo',
        },
        {
          question: '¿Cómo retomo la activación de mi cuenta?',
          answer:
            'Si ya confirmó el correo, use «Olvidé mi contraseña» y abra el enlace en el mismo navegador. Necesitará su clave inicial para terminar la activación. Esta clave es de un solo uso y vence en 24 horas. Si la perdió, si venció o si no pudo confirmar el correo, solicite ayuda a la administración. Nunca comparta su enlace ni su contraseña personal.',
          keywords: 'recuperar vencimiento expiró perder clave inicial invitación',
        },
        {
          question: '¿Cómo ingreso a mi cuenta y por qué no veo mi lote?',
          answer:
            'Inicie sesión con el correo electrónico y la contraseña de su cuenta. Para consultar el saldo, la administración debe vincular el lote a ese correo. Si aún no aparece o ve un lote que no le corresponde, solicite a la administración que revise la vinculación. Nunca comparta su contraseña.',
          keywords: 'acceso registro entrar usuario clave email',
        },
        {
          question: '¿Cómo solicito un cambio de titular del lote?',
          answer:
            'Comuníquese con la administración de Cravo Sur Energía. Indique el código del lote y solicite los requisitos para acreditar el cambio. Cada titular debe usar su propia cuenta. Si el nuevo titular aún no tiene acceso, debe solicitar una invitación a su correo. No comparta su contraseña ni su enlace de invitación. Una vez actualizado el vínculo, el titular anterior deja de ver ese lote y conserva el acceso a sus demás lotes.',
          keywords: 'venta compra traspaso cesión cambio de propietario titularidad desvincular',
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
}

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d)[.,](?=\d)/g, '$1')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function Help({ terms }: { terms: Terms }) {
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const words = normalize(query).split(' ').filter(Boolean)
  const results = getTopics(terms).map(({ title, items }) => ({
    title,
    items: items.filter((item) => {
      const keywords = 'keywords' in item ? item.keywords : ''
      const text = normalize([title, item.question, item.answer, keywords].join(' '))
      return words.every((term) => text.includes(term))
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
          {words.length > 0 &&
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
