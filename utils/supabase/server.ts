import { createServerClient } from '@supabase/ssr'
import type { cookies } from 'next/headers'
import { cookieOptions, supabaseKey, supabaseUrl } from './config'

type CookieStore = Pick<Awaited<ReturnType<typeof cookies>>, 'getAll' | 'set'>

export function createClient(cookieStore: CookieStore) {
  return createServerClient(supabaseUrl, supabaseKey, {
    cookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options)
          }
        } catch {
          // Los componentes del servidor solo leen cookies. El proxy ya renovó la sesión.
        }
      },
    },
  })
}
