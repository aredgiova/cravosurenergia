// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyData, type AdminAction, type Lot, type OwnershipChange } from '../lib/portal'
import type { Payment } from '../lib/finance'

const { config, send } = vi.hoisted(() => ({
  config: { configured: true },
  send: vi.fn<typeof fetch>(),
}))
vi.mock('../utils/supabase/config', () => config)
// Se conserva el cliente real de PostgREST. La sesión y el transporte son locales.
vi.mock('../utils/supabase/client', async () => {
  const { createClient } = await import('@supabase/supabase-js')
  return {
    createClient: () =>
      createClient('https://example.invalid', 'test-key', {
        accessToken: async () => 'test-session',
        global: { fetch: send },
      }),
  }
})

let database: typeof import('../lib/database')
const terms = { initial: 170, installment: 23, installments: 4 }
const lot: Lot = { id: 'lot-1', code: 'M-01', owner_id: null, ownership_version: 1 }
const assignment = {
  type: 'assign',
  lot_id: lot.id,
  owner_id: 'user-1',
  expected_version: 7,
} satisfies AdminAction
const record: OwnershipChange = {
  lot_id: lot.id,
  version: 1,
  previous_owner_id: null,
  owner_id: null,
  changed_at: '2026-01-01T08:00:00Z',
  changed_by: 'operator',
}

function failure(code: string) {
  return Response.json({ code, message: 'Detalle interno de prueba' }, { status: 400 })
}

function page(rows: unknown[], count = rows.length, offset = 0) {
  const range = rows.length ? offset + '-' + (offset + rows.length - 1) : '*'
  return Response.json(rows, { headers: { 'Content-Range': range + '/' + count } })
}

function readPage(rows: unknown[]) {
  return (query: URLSearchParams) => {
    const offset = Number(query.get('offset'))
    const limit = Number(query.get('limit'))
    return page(rows.slice(offset, offset + limit), rows.length, offset)
  }
}

function serve(routes: Record<string, (query: URLSearchParams) => Response> = {}) {
  const handlers: Record<string, (query: URLSearchParams) => Response> = {
    profiles: readPage([]),
    lots: readPage([]),
    'rpc/lot_payments': readPage([]),
    project_terms: () => Response.json(terms),
    ...routes,
  }
  send.mockImplementation(async (input) => {
    const url = new URL(String(input))
    return (
      handlers[url.pathname.replace('/rest/v1/', '')]?.(url.searchParams) ?? failure('unexpected')
    )
  })
}

function requests(path: string) {
  return send.mock.calls.flatMap(([input, init]) => {
    const url = new URL(String(input))
    if (url.pathname !== '/rest/v1/' + path) return []
    return [
      {
        method: init?.method,
        query: Object.fromEntries(url.searchParams),
        headers: new Headers(init?.headers),
        signal: init?.signal,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      },
    ]
  })
}

beforeEach(async () => {
  vi.resetModules()
  config.configured = true
  vi.stubGlobal('fetch', send.mockReset())
  database = await import('../lib/database')
})

afterEach(() => vi.unstubAllGlobals())

describe('Inicio del portal', () => {
  it('no abre una conexión al importar, en el servidor ni sin configuración', async () => {
    expect(database.db).toBeNull()
    database.startDatabase()
    expect(database.db).toBeNull()
    vi.stubGlobal('window', {})
    config.configured = false
    database.startDatabase()
    expect(database.db).toBeNull()
    await expect(database.getPrivate()).rejects.toThrow(/Sin conexión/)
    await expect(
      database.getOwnershipHistory(lot.id, new AbortController().signal),
    ).rejects.toThrow(/Sin conexión/)
    await expect(database.writeAdmin(assignment)).rejects.toThrow(/Sin conexión/)
    expect(send).not.toHaveBeenCalled()
  })

  it('inicia una sola instancia sin precargar lotes, titulares ni movimientos', () => {
    vi.stubGlobal('window', {})
    database.startDatabase()
    const client = database.db
    expect(client).not.toBeNull()
    database.startDatabase()
    expect(database.db).toBe(client)
    expect(send).not.toHaveBeenCalled()
    expect(emptyData).toEqual({ profiles: [], lots: [], payments: [], updates: [], terms: null })
  })
})

function start() {
  vi.stubGlobal('window', {})
  database.startDatabase()
}

describe('Datos privados del portal', () => {
  beforeEach(start)
  const payments: Payment[] = Array.from({ length: 1000 }, (_, i) => ({
    id: 'payment-' + i,
    lot_id: lot.id,
    amount: 12,
    paid_on: '2026-01-03',
    status: 'confirmed',
    reference: 'test-' + i,
  }))

  it('pagina perfiles, lotes y pagos con un orden estable y no descarga el historial de titularidad', async () => {
    const profiles = Array.from({ length: 501 }, (_, i) => ({
      id: 'user-' + i,
      name: 'Usuario ' + i,
      email: i + '@example.invalid',
      is_admin: false,
    }))
    const lots: Lot[] = profiles.map(({ id }, i) => ({
      id: 'lot-' + i,
      code: 'M-' + i,
      owner_id: i ? id : null,
      ownership_version: i + 1,
    }))
    serve({
      profiles: readPage(profiles),
      lots: readPage(lots),
      'rpc/lot_payments': readPage(payments),
    })

    await expect(database.getPrivate()).resolves.toEqual({ profiles, lots, payments, terms })
    expect(send).toHaveBeenCalledTimes(7)
    expect(requests('payments')).toHaveLength(0)
    expect(requests('lot_ownership_history')).toHaveLength(0)
    for (const [path, select, order] of [
      ['profiles', 'id,email,name,is_admin', 'email.asc,id.asc'],
      ['lots', 'id,code,owner_id,ownership_version', 'code.asc,id.asc'],
      ['rpc/lot_payments', 'id,lot_id,amount,status,paid_on,reference', 'paid_on.desc,id.asc'],
    ]) {
      const reads = requests(path)
      expect(reads.map(({ query }) => query.offset)).toEqual(['0', '500'])
      for (const { query, headers, method } of reads) {
        expect(method).toBe('GET')
        expect(headers.get('prefer')).toContain('count=exact')
        expect(query).toMatchObject({ select, order, limit: '500' })
      }
    }
    expect(requests('project_terms')[0].query).toEqual({
      select: 'initial,installment,installments',
      id: 'eq.1',
    })
  })

  it('acepta un conteo explícito de cero', async () => {
    serve()
    await expect(database.getPrivate()).resolves.toEqual({
      profiles: [],
      lots: [],
      payments: [],
      terms,
    })
    expect(send).toHaveBeenCalledTimes(4)
  })

  it('rechaza las páginas sin conteo o con menos filas de las anunciadas', async () => {
    serve({ lots: () => Response.json([lot]) })
    await expect(database.getPrivate()).rejects.toThrow(/número de registros/)
    serve({ lots: () => page([lot], 2) })
    await expect(database.getPrivate()).rejects.toThrow(/Datos incompletos/)
  })

  it.each(['rpc/lot_payments', 'project_terms'])(
    'propaga errores de %s sin devolver saldos parciales',
    async (path) => {
      serve({ [path]: () => failure('42501') })
      await expect(database.getPrivate()).rejects.toMatchObject({ code: '42501' })
    },
  )

  it('descarta la primera página de pagos si no se puede leer la siguiente', async () => {
    const first = payments.slice(0, 500)
    serve({
      'rpc/lot_payments': (query) =>
        query.get('offset') === '0' ? page(first, 501) : failure('42501'),
    })
    await expect(database.getPrivate()).rejects.toMatchObject({ code: '42501' })
    expect(requests('rpc/lot_payments').map(({ query }) => query.offset)).toEqual(['0', '500'])
  })

  it('descarta las condiciones de pago inválidas', async () => {
    serve({ project_terms: () => Response.json({ ...terms, installments: 0 }) })
    await expect(database.getPrivate()).rejects.toThrow(/validar el plan de pagos/)
  })
})

describe('Historial de la ficha seleccionada', () => {
  beforeEach(start)

  it('consulta solo el lote solicitado, de la versión más reciente a la primera y en páginas de cien', async () => {
    const history: OwnershipChange[] = Array.from({ length: 101 }, (_, i) => ({
      ...record,
      version: 101 - i,
      owner_id: i === 100 ? null : 'user-' + i,
      previous_owner_id: i < 99 ? 'user-' + (i + 1) : null,
    }))
    serve({ lot_ownership_history: readPage(history) })
    const { signal } = new AbortController()
    await expect(database.getOwnershipHistory(lot.id, signal)).resolves.toEqual(history)
    const reads = requests('lot_ownership_history')
    expect(reads.map(({ query }) => query.offset)).toEqual(['0', '100'])
    for (const read of reads) {
      expect(read.method).toBe('GET')
      expect(read.query).toMatchObject({
        lot_id: 'eq.' + lot.id,
        order: 'version.desc',
        limit: '100',
        select: 'lot_id,version,previous_owner_id,owner_id,changed_at,changed_by',
      })
      expect(read.headers.get('prefer')).toContain('count=exact')
      expect(read.signal).toBe(signal)
    }
  })

  it('rechaza historias vacías, sin conteo o sin permiso de lectura', async () => {
    for (const response of [page([]), Response.json([record]), failure('42501')]) {
      send.mockResolvedValueOnce(response)
      await expect(
        database.getOwnershipHistory(lot.id, new AbortController().signal),
      ).rejects.toThrow(/consultar la titularidad/)
    }
  })

  it('no presenta una ficha con un historial parcial', async () => {
    send.mockResolvedValueOnce(page([record], 2))
    await expect(
      database.getOwnershipHistory(lot.id, new AbortController().signal),
    ).rejects.toThrow(/Historial incompleto/)
  })

  it('permite cancelar al cerrar la ficha sin repetir la solicitud', async () => {
    const controller = new AbortController()
    send.mockImplementationOnce(async (_, init) => {
      controller.abort()
      init?.signal?.throwIfAborted()
      return page([record])
    })
    await expect(database.getOwnershipHistory(lot.id, controller.signal)).rejects.toThrow(
      /consultar la titularidad/,
    )
    expect(send).toHaveBeenCalledOnce()
  })
})

describe('Administración de lotes', () => {
  beforeEach(start)

  it.each([null, 'user-1'])(
    'crea el lote con código normalizado y titular %s',
    async (owner_id) => {
      send.mockResolvedValueOnce(Response.json({ id: lot.id }, { status: 201 }))
      await database.writeAdmin({ type: 'lot', code: '  m-01 ', owner_id })
      expect(send).toHaveBeenCalledOnce()
      expect(requests('lots')[0]).toMatchObject({
        method: 'POST',
        query: { select: 'id' },
        body: { code: 'M-01', owner_id },
      })
    },
  )

  it('explica la duplicidad del código al crear un lote', async () => {
    send.mockResolvedValueOnce(failure('23505'))
    await expect(
      database.writeAdmin({ type: 'lot', code: lot.code, owner_id: null }),
    ).rejects.toThrow(/Ya existe un lote/)
  })

  it('asigna mediante la operación atómica con la versión que se mostró al administrador', async () => {
    send.mockResolvedValueOnce(Response.json(lot.id))
    await database.writeAdmin(assignment)
    expect(send).toHaveBeenCalledOnce()
    const [rpc] = requests('rpc/assign_lot_owner')
    expect(rpc.method).toBe('POST')
    expect(rpc.body).toEqual({
      p_lot_id: lot.id,
      p_owner_id: assignment.owner_id,
      p_expected_version: assignment.expected_version,
    })
  })

  it.each([null, 'lot-2'])('no confirma una asignación con id devuelto %s', async (id) => {
    send.mockResolvedValueOnce(Response.json(id))
    await expect(database.writeAdmin(assignment)).rejects.toThrow(/Actualice la ficha/)
    expect(send).toHaveBeenCalledOnce()
  })

  it.each([
    ['40001', /ficha del lote cambió/],
    ['P0002', /ficha del lote cambió/],
    ['42501', /segundo factor/],
    ['22023', /cuenta de propietario activa/],
    ['XX000', /No se pudo verificar la operación/],
  ] as const)('traduce el error %s sin volver a asignar automáticamente', async (code, message) => {
    send.mockResolvedValueOnce(failure(code))
    await expect(database.writeAdmin(assignment)).rejects.toThrow(message)
    expect(send).toHaveBeenCalledOnce()
  })
})
