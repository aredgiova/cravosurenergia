import Portal from '../components/Portal'

export const dynamic = 'force-dynamic'

// La respuesta inicial es siempre pública, sin datos de cuenta ni comunicados serializados.
export default function Page() {
  return <Portal />
}
