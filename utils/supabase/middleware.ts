import { createServerClient, type SetAllCookies } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { configured, cookieOptions, supabaseKey, supabaseUrl } from './config'

export async function updateSession(request: NextRequest) {
  if (!configured) return NextResponse.next({ request })

  // Cada petición tiene su propio cliente. Supabase envía las cabeceras solo en la primera escritura.
  const pending: Parameters<SetAllCookies>[0] = []
  const headers = new Headers()
  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, cacheHeaders) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value)
        pending.push(...cookiesToSet)
        for (const [name, value] of Object.entries(cacheHeaders)) headers.set(name, value)
      },
    },
  })
  // La portada es pública. Supabase valida y renueva la sesión cuando existe.
  await supabase.auth.getClaims()

  const response = NextResponse.next({ request, headers })
  for (const { name, value, options } of pending) response.cookies.set(name, value, options)
  return response
}
