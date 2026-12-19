import { cookies } from 'next/headers'
import Portal from '../components/Portal'
import { getNews } from '../lib/news'
import { configured } from '../utils/supabase/config'
import { createClient } from '../utils/supabase/server'

export const dynamic = 'force-dynamic'

export default async function Page() {
  if (!configured) return <Portal />
  const supabase = createClient(await cookies())
  // Solo los comunicados son públicos. Si falla la consulta, se reintenta en el navegador.
  const initialNews = await getNews(supabase).catch(() => undefined)
  return <Portal initialNews={initialNews} />
}
