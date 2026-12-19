import type { NextRequest } from 'next/server'
import { updateSession } from './utils/supabase/middleware'
import { supabaseUrl } from './utils/supabase/config'

export async function proxy(request: NextRequest) {
  const nonce = crypto.randomUUID().replaceAll('-', '')
  const backend = supabaseUrl ? new URL(supabaseUrl).origin : ''
  const dev = process.env.NODE_ENV === 'development'
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' ${backend}${dev ? ' ws://localhost:* ws://127.0.0.1:*' : ''}`,
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ')
  // Next.js añade el nonce de esta solicitud a sus scripts de arranque.
  request.headers.set('Content-Security-Policy', policy)
  const response = await updateSession(request)
  response.headers.set('Content-Security-Policy', policy)
  response.headers.set('Referrer-Policy', 'no-referrer')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
  if (!response.headers.has('cache-control'))
    response.headers.set('Cache-Control', 'private, no-store')
  return response
}

// Las páginas de la empresa reciben también la política CSP y el nonce de cada solicitud.
export const config = { matcher: ['/', '/nosotros', '/contacto'] }
