import type { SupabaseClient } from '@supabase/supabase-js'
import type { News } from './portal'

export async function getNews(db: SupabaseClient | null): Promise<News[]> {
  if (!db) throw new Error('Conexión pendiente de configurar.')
  const result = await db
    .from('project_updates')
    .select('id,title,body,stage,created_at')
    .order('created_at', { ascending: false })
    .limit(100)
    .abortSignal(AbortSignal.timeout(5000))
  if (result.error) throw result.error
  return result.data
}
