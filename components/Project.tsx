import { MapPin, Milestone, Check, FileText, Lightbulb, CalendarDays } from 'lucide-react'
import { STAGES, type News } from '../lib/portal'
import { dateLabel } from '../lib/finance'
export function Banner({ open }: { open: () => void }) {
  return (
    <section className="landscape">
      <img src="/media/llanos.png" fetchPriority="high" alt="" />
      <div>
        <p className="location">
          <MapPin />
          Yopal, Casanare
        </p>
        <h2>La Castellana</h2>
        <p>Proyecto de infraestructura eléctrica</p>
        <button className="btn yellow" onClick={open}>
          Conocer el proyecto
        </button>
      </div>
    </section>
  )
}
export function Milestones({ news, open }: { news: News[]; open?: () => void }) {
  const last = news[0]
  const stage = last?.stage ?? 0
  return (
    <section className="panel milestones">
      <div className="card-title">
        <span className="ic warm">
          <Milestone />
        </span>
        <h2>Estado del proyecto</h2>
      </div>
      <ol>
        {STAGES.map((step, i) => (
          <li key={step} className={stage === i ? 'current' : stage > i ? 'done' : ''}>
            <span className="step-dot">{stage > i && <Check size={12} />}</span>
            <span>{step}</span>
            {stage === i && <span className="chip">{last ? 'Etapa actual' : 'Etapa inicial'}</span>}
          </li>
        ))}
      </ol>
      {open && (
        <button className="link left" onClick={open}>
          Ver avances del proyecto
        </button>
      )}
      {!open && (
        <p className="small">
          {last
            ? 'Última publicación del ' + dateLabel(last.created_at) + '.'
            : 'Secuencia prevista. Las fechas de inicio y conexión están por confirmar.'}
        </p>
      )}
    </section>
  )
}
export function Project({ news }: { news: News[] }) {
  return (
    <div className="stack">
      <div className="split project-main">
        <Milestones news={news} />
        <section className="panel">
          <div className="card-title">
            <span className="ic">
              <CalendarDays />
            </span>
            <h2>Avances y comunicados</h2>
          </div>
          {!news.length ? (
            <div className="no-news">
              <FileText size={34} />
              <h3>Aún no hay comunicados</h3>
              <p>Las novedades que publique Cravo Sur Energía aparecerán aquí.</p>
            </div>
          ) : (
            <div className="updates">
              {news.map((n) => (
                <article key={n.id}>
                  <p className="small">
                    {dateLabel(n.created_at)} · {STAGES[n.stage]}
                  </p>
                  <h3>{n.title}</h3>
                  <p>{n.body}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      <section className="panel illustrated">
        <figure>
          <img alt="Familia en una calle iluminada al atardecer" src="/media/iluminacion.png" />
          <figcaption>Ilustración conceptual de la urbanización.</figcaption>
        </figure>
        <div className="stack">
          <h2>Una inversión en su lote y en La Castellana</h2>
          <p>
            El proyecto busca dotar de una red eléctrica robusta a la urbanización. El punto de su
            lote es un paso hacia la conexión de su futura vivienda.
          </p>
          <p>
            La iluminación prevista para las vías facilitaría el regreso a casa al anochecer. Estas
            mejoras pueden favorecer la valorización de su lote. El valor comercial también depende
            del área, la ubicación y el mercado local.
          </p>
          <a className="link left" href="/documentos/la-castellana.pdf" download="La-Castellana.pdf">
            <FileText />
            Descargar presentación
          </a>
        </div>
      </section>
      <section className="panel stack">
        <div className="card-title">
          <span className="ic warm">
            <Lightbulb />
          </span>
          <h2>Responsables del proyecto</h2>
        </div>
        <p>
          Cravo Sur Energía administra el recaudo y el seguimiento de los pagos. Se contratará a
          otra empresa para ejecutar la obra eléctrica. Pagar la totalidad del punto no determina la
          fecha de conexión.
        </p>
      </section>
    </div>
  )
}
