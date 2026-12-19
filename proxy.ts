import type { NextRequest } from 'next/server'
import { updateSession } from './utils/supabase/middleware'

export function proxy(request: NextRequest) {
  return updateSession(request)
}

// Todas las vistas del portal comparten la ruta raíz y se distinguen por el fragmento.
export const config = { matcher: ['/'] }
