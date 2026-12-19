import type { NextConfig } from 'next'
import { PHASE_PRODUCTION_BUILD } from 'next/constants'

export default function nextConfig(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD && process.env.VERCEL === '1') {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    if (!url || !URL.canParse(url) || new URL(url).protocol !== 'https:') {
      throw new Error('Revise NEXT_PUBLIC_SUPABASE_URL en el entorno de Vercel.')
    }
    if (!key?.startsWith('sb_publishable_') || key.trim() !== key) {
      throw new Error(
        'Configure NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY con la clave publicable de Supabase.',
      )
    }
  }

  return {
    images: { unoptimized: true },
    trailingSlash: true,
    devIndicators: false,
    poweredByHeader: false,
  }
}
