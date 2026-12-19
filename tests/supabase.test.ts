import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import type { CookieMethodsServer } from '@supabase/ssr'
import { proxy } from '../proxy'
import { createClient } from '../utils/supabase/server'

const { getClaims, createServerClient } = vi.hoisted(() => {
  const getClaims = vi.fn<(cookies: CookieMethodsServer) => Promise<void>>()
  const createServerClient = vi.fn((_url, _key, options: { cookies: CookieMethodsServer }) => ({
    auth: { getClaims: () => getClaims(options.cookies) },
  }))
  return { getClaims, createServerClient }
})

vi.mock('@supabase/ssr', () => ({ createServerClient }))
vi.mock('../utils/supabase/config', () => ({
  supabaseUrl: 'https://example.invalid',
  supabaseKey: 'public-test-key',
  configured: true,
  cookieOptions: { secure: true },
}))

afterEach(() => vi.clearAllMocks())

describe('Sesión de Supabase en Next.js', () => {
  it('permite entrar sin sesión y sin crear cookies', async () => {
    const response = await proxy(new NextRequest('https://portal.example/'))
    expect(getClaims).toHaveBeenCalledOnce()
    expect(response.status).toBe(200)
    expect(response.headers.has('location')).toBe(false)
    expect(response.headers.has('set-cookie')).toBe(false)
  })

  it('propaga la sesión renovada al servidor y al navegador sin perder cabeceras', async () => {
    getClaims.mockImplementationOnce(async ({ getAll, setAll }) => {
      expect(await getAll()).toContainEqual({ name: 'session', value: 'anterior' })
      await setAll!([{ name: 'session', value: 'nueva', options: { secure: true, path: '/' } }], {
        'Cache-Control': 'private, no-store',
        Expires: '0',
        Pragma: 'no-cache',
      })
      await setAll!([{ name: 'resto', value: '', options: { maxAge: 0 } }], {})
    })
    const response = await proxy(
      new NextRequest('https://portal.example/', {
        headers: { cookie: 'session=anterior; preferencia=es' },
      }),
    )
    const forwarded = response.headers.get('x-middleware-request-cookie')
    expect(forwarded).toContain('session=nueva')
    expect(forwarded).toContain('preferencia=es')
    expect(forwarded).not.toContain('anterior')
    expect(response.cookies.get('session')).toMatchObject({ value: 'nueva', secure: true })
    expect(response.cookies.get('resto')?.maxAge).toBe(0)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(response.headers.get('expires')).toBe('0')
    expect(response.headers.get('pragma')).toBe('no-cache')
    const other = await proxy(new NextRequest('https://portal.example/'))
    expect(other.cookies.getAll()).toHaveLength(0)
    expect(other.headers.get('x-middleware-request-cookie')).toBeNull()
  })

  it('crea un cliente por solicitud y respeta las cookies de solo lectura del componente', async () => {
    const store = {
      getAll: () => [{ name: 'session', value: 'actual' }],
      set: () => {
        throw new Error('Solo lectura')
      },
    }
    const first = createClient(store)
    expect(createClient(store)).not.toBe(first)
    const { cookies } = createServerClient.mock.calls[0][2]
    expect(await cookies.getAll()).toEqual(store.getAll())
    await cookies.setAll!([{ name: 'session', value: 'renovada', options: {} }], {})
  })
})

it('limita scripts y conexiones, evita marcos externos y genera una autorización distinta por página', async () => {
  const a = await proxy(new NextRequest('https://portal.example/'))
  const b = await proxy(new NextRequest('https://portal.example/'))
  const policy = a.headers.get('Content-Security-Policy')
  expect(policy).toMatch(/script-src 'self' 'nonce-[a-f0-9]+' 'strict-dynamic';/)
  expect(policy).toContain("connect-src 'self' https://example.invalid")
  expect(policy).toContain("frame-ancestors 'none'")
  expect(policy).not.toEqual(b.headers.get('Content-Security-Policy'))
  expect(a.headers.get('Referrer-Policy')).toBe('no-referrer')
  expect(a.headers.get('Cache-Control')).toContain('no-store')
})
