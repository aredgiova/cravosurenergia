import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { changeInitialKey } from '../supabase/functions/cambiar-clave-inicial/handler'

const config = { url: 'https://example.invalid', anon: 'public-test', service: 'service-test' }
const origin = 'https://www.cravosurenergia.com'
const account = 'eff80733-bf2a-43b9-85a4-c52b18ba468d'
const operation = 'a6cc31f0-fdf8-4555-bdaf-886af03f55aa'
const verified = { id: account, email_confirmed_at: '2026-12-15', is_anonymous: false }
const input = { initialKey: 'ABCD-EFGH-JKLM-NPQR-STUV', password: 'Nueva para prueba 42' }
const caller = 'Bearer test-owner'

function request(body: unknown = input, extra: Record<string, string> = {}) {
  return new Request(config.url + '/functions/v1/cambiar-clave-inicial', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: caller, origin, ...extra },
    body: JSON.stringify(body),
  })
}
function mock(...responses: Response[]) {
  const send = vi.fn()
  for (const response of responses) send.mockResolvedValueOnce(response)
  return send
}
async function expectFailure(send: ReturnType<typeof mock>, status: number, req = request()) {
  const result = await changeInitialKey(req, config, send)
  expect(result.status).toBe(status)
  expect(await result.json()).toEqual({ changed: false })
  expect(result.headers.get('cache-control')).toContain('no-store')
}
const unavailable = () => new Response('mensaje privado', { status: 500 })

describe('Cambio obligatorio de clave inicial', () => {
  it('permite la solicitud CORS del sitio y exige una sesión antes de procesar el formulario', async () => {
    const send = mock()
    const preflight = new Request(request().url, { method: 'OPTIONS', headers: { origin } })
    const result = await changeInitialKey(preflight, config, send)
    expect(result.status).toBe(204)
    expect(result.headers.get('access-control-allow-origin')).toBe(origin)
    await expectFailure(send, 403, request(input, { origin: 'https://example.invalid' }))
    await expectFailure(send, 401, request(input, { authorization: '' }))
    await expectFailure(send, 415, request(input, { 'content-type': 'text/plain' }))
    await expectFailure(send, 413, request(input, { 'content-length': '2200' }))
    expect(send).not.toHaveBeenCalled()
  })
  it.each([
    { ...input, email: 'test@example.invalid' },
    { ...input, account_id: account },
    { ...input, initialKey: input.initialKey.replace('A', '0') },
    { ...input, initialKey: '' },
    { ...input, password: '' },
    { ...input, password: '   '.repeat(5) },
    { ...input, password: 'corta' },
    { ...input, password: 'ñ'.repeat(37) },
    { ...input, password: input.initialKey },
    { ...input, password: input.initialKey.replaceAll('-', ' ').toLowerCase() },
  ])('rechaza datos ajenos o no válidos antes de consultar la cuenta (%#)', async (body) => {
    const send = mock()
    await expectFailure(send, 400, request(body))
    expect(send).not.toHaveBeenCalled()
  })
  it.each([
    [401, () => new Response(null, { status: 401 })],
    [403, () => Response.json({ ...verified, email_confirmed_at: null })],
    [403, () => Response.json({ ...verified, is_anonymous: true })],
    [403, () => Response.json({ ...verified, id: 'perfil-pendiente' })],
    [502, unavailable],
  ] as const)('no usa privilegios sin usuario confirmado (%#)', async (status, response) => {
    const send = mock(response())
    await expectFailure(send, status)
    expect(send).toHaveBeenCalledOnce()
    expect(JSON.stringify(send.mock.calls)).not.toContain(config.service)
  })
  it.each([
    [422, () => Response.json(null)],
    [502, () => Response.json('operación desconocida')],
    [429, () => new Response(null, { status: 429 })],
    [502, unavailable],
  ] as const)(
    'sin una reserva válida no envía la contraseña a Auth (%#)',
    async (status, response) => {
      const send = mock(Response.json(verified), response())
      await expectFailure(send, status)
      expect(send).toHaveBeenCalledTimes(2)
      expect(JSON.stringify(send.mock.calls)).not.toContain(input.password)
    },
  )
  it.each([
    [400, () => new Response('clave débil', { status: 422 })],
    [429, () => new Response(null, { status: 429 })],
    [502, () => Response.json({ id: operation })],
    [502, unavailable],
  ] as const)(
    'no da por completado el cambio si Auth no confirma la misma cuenta (%#)',
    async (status, response) => {
      const send = mock(Response.json(verified), Response.json(operation), response())
      await expectFailure(send, status)
      expect(send).toHaveBeenCalledTimes(3)
    },
  )
  it('no anuncia acceso al portal si no se pudo cerrar la operación', async () => {
    const send = mock(
      Response.json(verified),
      Response.json(operation),
      Response.json(verified),
      Response.json(false),
    )
    await expectFailure(send, 502)
    expect(send).toHaveBeenCalledTimes(4)
  })
  it('verifica la sesión, reserva la clave y cambia la contraseña de esa misma cuenta antes de finalizar', async () => {
    const send = mock(
      Response.json(verified),
      Response.json(operation),
      Response.json(verified),
      Response.json(true),
    )
    const result = await changeInitialKey(
      request({ ...input, initialKey: 'abcd efgh jklm-npqr-stuv' }),
      config,
      send,
    )
    expect(result.status).toBe(200)
    expect(result.headers.get('cache-control')).toContain('no-store')
    expect(await result.json()).toEqual({ changed: true })
    expect(send.mock.calls.map(([url]) => url)).toEqual([
      config.url + '/auth/v1/user',
      config.url + '/rest/v1/rpc/claim_owner_activation',
      config.url + '/auth/v1/admin/users/' + account,
      config.url + '/rest/v1/rpc/finish_owner_activation',
    ])
    const [user, claim, updated, finish] = send.mock.calls.map(([, options]) => options)
    expect(user.headers).toEqual({ apikey: config.anon, Authorization: caller })
    for (const step of [claim, updated, finish]) {
      expect(step.headers.apikey).toBe(config.service)
      expect(step.headers.Authorization).toBe('Bearer ' + config.service)
      expect(step.redirect).toBe('error')
    }
    expect([claim.method, updated.method, finish.method]).toEqual(['POST', 'PUT', 'POST'])
    expect(JSON.parse(claim.body)).toEqual({
      account_id: account,
      key_digest: createHash('sha256').update(input.initialKey.replaceAll('-', '')).digest('hex'),
    })
    expect(JSON.parse(updated.body)).toEqual({ password: input.password })
    expect(JSON.parse(finish.body)).toEqual({ account_id: account, operation_id: operation })
  })
})
