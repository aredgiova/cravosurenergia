import { describe, it, expect, vi, beforeEach } from 'vitest'
import { invite } from '../supabase/functions/invitar-propietario/handler'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import {
  closeActivation,
  confirmInvitation,
  finishActivation,
  initialKeyError,
  requiresInitialKey,
} from '../lib/activation'

const client = vi.hoisted(() => ({
  auth: {
    verifyOtp: vi.fn(),
    setSession: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
  },
  rpc: vi.fn(),
  functions: { invoke: vi.fn() },
}))
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => client) }))
vi.mock('../utils/supabase/config', () => ({
  configured: true,
  supabaseUrl: 'https://example.invalid',
  supabaseKey: 'public-test',
}))
const settings = { url: 'https://example.invalid', anon: 'test-public', service: 'test-privileged' }
const body = { name: "Luz D'Angelo", email: 'luz@example.invalid' }
function makeRequest(
  input: object = body,
  token = 'Bearer test-owner',
  origin = 'https://www.cravosurenergia.com',
) {
  return new Request('https://example.invalid/functions/v1/invitar-propietario', {
    method: 'POST',
    body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json', authorization: token, origin },
  })
}
const account = () =>
  Response.json({ id: 'user', email_confirmed_at: '2026-12-15', user_metadata: { is_admin: true } })
const hash = 'a'.repeat(56)
beforeEach(() => vi.resetAllMocks())

describe('Solo administración puede invitar', () => {
  const keyPattern = /^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){4}$/
  async function expectGrant(send: ReturnType<typeof vi.fn>, key: string) {
    const [url, request] = send.mock.calls[1]
    expect(url).toBe(settings.url + '/rest/v1/rpc/issue_owner_invitation')
    expect(request.method).toBe('POST')
    expect(request.headers.Authorization).toBe('Bearer test-owner')
    const raw = key.replaceAll('-', '')
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
    expect(JSON.parse(request.body)).toEqual({
      recipient: body.email,
      key_digest: Buffer.from(bytes).toString('hex'),
    })
    expect(JSON.stringify(send.mock.calls)).not.toContain(raw)
    expect(JSON.stringify(send.mock.calls)).not.toContain(key)
  }
  it('rechaza visitas anónimas, orígenes ajenos y campos fuera del formulario', async () => {
    const send = vi.fn()
    expect((await invite(makeRequest(body, ''), settings, send)).status).toBe(401)
    expect(
      (await invite(makeRequest(body, 'Bearer user', 'https://example.invalid'), settings, send))
        .status,
    ).toBe(403)
    expect((await invite(makeRequest({ ...body, role: 'admin' }), settings, send)).status).toBe(400)
    expect(
      (await invite(makeRequest({ ...body, initialKey: 'elegida' }), settings, send)).status,
    ).toBe(400)
    expect(send).not.toHaveBeenCalled()
  })
  it('rechaza sesiones inválidas antes de autorizar', async () => {
    const send = vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 }))
    expect((await invite(makeRequest(), settings, send)).status).toBe(401)
    expect(send).toHaveBeenCalledOnce()
  })
  it('los metadatos del usuario no permiten sustituir el permiso de PostgreSQL', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(account())
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
    expect((await invite(makeRequest(), settings, send)).status).toBe(403)
    expect(send).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(send.mock.calls)).not.toContain(settings.service)
  })
  it('respeta el límite de invitaciones', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(account())
      .mockResolvedValueOnce(Response.json('limited'))
    expect((await invite(makeRequest(), settings, send)).status).toBe(429)
    expect(send).toHaveBeenCalledTimes(2)
  })
  it('devuelve la clave a administración y envía solo el enlace al destinatario', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(account())
      .mockResolvedValueOnce(Response.json('invite'))
      .mockResolvedValueOnce(Response.json({ id: 'no-devolver' }))
    const result = await invite(makeRequest(), settings, send)
    expect(result.status).toBe(200)
    const grant = await result.json()
    expect(grant).toEqual({ sent: true, initialKey: expect.stringMatching(keyPattern) })
    await expectGrant(send, grant.initialKey)
    expect(JSON.parse(send.mock.calls[2][1].body)).toEqual({
      email: body.email,
      data: { name: body.name },
    })
    expect(send.mock.calls[2][0]).toContain('/auth/v1/invite?redirect_to=')
    expect(result.headers.get('cache-control')).toContain('no-store')
  })
  it('renueva la clave del titular pendiente sin repetir el envío de correo', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(account())
      .mockResolvedValueOnce(Response.json('renew'))
    const result = await invite(makeRequest(), settings, send)
    expect(result.status).toBe(200)
    const grant = await result.json()
    expect(grant).toEqual({
      sent: false,
      renewed: true,
      initialKey: expect.stringMatching(keyPattern),
    })
    await expectGrant(send, grant.initialKey)
    expect(send).toHaveBeenCalledTimes(2)
    expect(result.headers.get('cache-control')).toContain('no-store')
  })
  it.each([false, null, 'unexpected', true])(
    'rechaza una autorización inesperada (%s)',
    async (decision) => {
      const send = vi
        .fn()
        .mockResolvedValueOnce(account())
        .mockResolvedValueOnce(Response.json(decision))
      const result = await invite(makeRequest(), settings, send)
      expect(result.status).toBe(502)
      expect(await result.json()).toEqual({ sent: false })
      expect(send).toHaveBeenCalledTimes(2)
    },
  )
  it('si el servicio no acepta el correo no indica éxito', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(account())
      .mockResolvedValueOnce(Response.json('invite'))
      .mockResolvedValueOnce(new Response('internal', { status: 500 }))
    const result = await invite(makeRequest(), settings, send)
    expect(result.status).toBe(502)
    expect(await result.json()).toEqual({ sent: false })
  })
})

describe('Activación aislada', () => {
  const sessionClient = client as unknown as SupabaseClient
  const initialKey = 'ABCD-EFGH-JKLM-NPQR-STUV'
  const password = 'Ejemplo-de-prueba-123'
  const user = { email_confirmed_at: '2026-12-15', email: body.email }
  beforeEach(() => {
    client.auth.verifyOtp.mockResolvedValue({ data: { session: {}, user }, error: null })
    client.auth.signOut.mockResolvedValue({ error: null })
    client.rpc.mockResolvedValue({ data: true, error: null })
  })
  it('descarta los enlaces incompletos antes de crear una sesión', async () => {
    await expect(confirmInvitation('incompleto')).rejects.toThrow(/válido/)
    expect(createClient).not.toHaveBeenCalled()
    expect(client.auth.verifyOtp).not.toHaveBeenCalled()
  })
  it.each([true, false])(
    'acepta el enlace estándar solo para altas pendientes (%s)',
    async (owner) => {
      const proof = { access_token: 'simulado', refresh_token: 'simulado' }
      client.auth.setSession.mockResolvedValue({ data: { session: {}, user }, error: null })
      client.rpc.mockResolvedValueOnce({ data: owner, error: null })
      const invite = await confirmInvitation(proof)
      expect(invite.needsKey).toBe(owner)
      expect(client.auth.setSession).toHaveBeenCalledExactlyOnceWith(proof)
      expect(client.auth.verifyOtp).not.toHaveBeenCalled()
      if (!owner) expect(client.rpc).toHaveBeenLastCalledWith('reserved_admin_setup')
      await closeActivation(invite.client)
    },
  )
  it('descarta una sesión estándar que no corresponde a una invitación', async () => {
    client.auth.setSession.mockResolvedValue({ data: { session: {}, user }, error: null })
    client.rpc.mockResolvedValue({ data: false, error: null })
    await expect(
      confirmInvitation({ access_token: 'simulado', refresh_token: 'simulado' }),
    ).rejects.toThrow(/invitación pendiente/)
    expect(client.auth.signOut).toHaveBeenCalledOnce()
    expect(client.auth.updateUser).not.toHaveBeenCalled()
  })
  it('sin una invitación vigente no consulta ni modifica la cuenta', async () => {
    client.auth.verifyOtp.mockResolvedValue({
      error: { code: 'otp_expired' },
      data: { session: null },
    })
    await expect(confirmInvitation(hash)).rejects.toThrow(/venció/)
    expect(client.rpc).not.toHaveBeenCalled()
    expect(client.auth.updateUser).not.toHaveBeenCalled()
  })
  it('protege los detalles técnicos cuando se interrumpe la conexión', async () => {
    client.auth.verifyOtp.mockRejectedValueOnce(new Error('Error interno del servicio'))
    await expect(confirmInvitation(hash)).rejects.toThrow(/conexión/)
    expect(client.rpc).not.toHaveBeenCalled()
  })
  it.each([{ email: body.email }, { email_confirmed_at: user.email_confirmed_at }])(
    'cierra la sesión si falta el correo o su confirmación (%#)',
    async (profile) => {
      client.auth.verifyOtp.mockResolvedValue({ data: { session: {}, user: profile } })
      await expect(confirmInvitation(hash)).rejects.toThrow(/correo/)
      expect(client.rpc).not.toHaveBeenCalled()
      expect(client.auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
    },
  )
  it.each([true, false])(
    'consulta la necesidad de clave por RPC y mantiene aislada la sesión (%s)',
    async (needsKey) => {
      client.rpc.mockResolvedValueOnce({ data: needsKey, error: null })
      const invitation = await confirmInvitation(hash)
      expect(createClient).toHaveBeenCalledExactlyOnceWith(settings.url, 'public-test', {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storageKey: 'cravo-activation',
        },
      })
      expect(client.auth.verifyOtp).toHaveBeenCalledExactlyOnceWith({
        token_hash: hash,
        type: 'invite',
      })
      expect(client.rpc).toHaveBeenNthCalledWith(1, 'owner_activation_required')
      expect(client.rpc).toHaveBeenCalledTimes(needsKey ? 1 : 2)
      if (!needsKey) expect(client.rpc).toHaveBeenLastCalledWith('reserved_admin_setup')
      expect(invitation.client).toBe(client)
      expect(invitation.email).toBe(body.email)
      expect(invitation.needsKey).toBe(needsKey)
      expect(client.auth.updateUser).not.toHaveBeenCalled()
      expect(client.functions.invoke).not.toHaveBeenCalled()
      expect(client.auth.signOut).not.toHaveBeenCalled()
      await closeActivation(invitation.client)
      expect(client.auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
    },
  )
  it('una invitación de marca tampoco permite repetir el alta del administrador', async () => {
    client.rpc.mockResolvedValue({ data: false, error: null })
    await expect(confirmInvitation(hash)).rejects.toThrow(/invitación pendiente/)
    expect(client.rpc).toHaveBeenLastCalledWith('reserved_admin_setup')
    expect(client.auth.signOut).toHaveBeenCalledOnce()
    expect(client.auth.updateUser).not.toHaveBeenCalled()
  })
  it.each([{ data: null }, { data: 'false' }, { data: false, error: { code: '42501' } }])(
    'ante una respuesta ambigua bloquea la cuenta y cierra la sesión de invitación (%#)',
    async (result) => {
      client.rpc.mockResolvedValue(result)
      await expect(requiresInitialKey(sessionClient)).rejects.toThrow(/clave inicial/)
      await expect(confirmInvitation(hash)).rejects.toThrow(/clave inicial/)
      expect(client.auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
      expect(client.auth.updateUser).not.toHaveBeenCalled()
      expect(client.functions.invoke).not.toHaveBeenCalled()
    },
  )
  it('avisa si no se pudo comprobar el cierre de sesión', async () => {
    client.auth.signOut
      .mockResolvedValueOnce({ error: { status: 503 } })
      .mockRejectedValueOnce(new Error('red'))
    await expect(closeActivation(sessionClient)).rejects.toThrow(/cierre/)
    await expect(closeActivation(sessionClient)).rejects.toThrow(/cierre/)
  })
  it('distingue la clave inicial de la contraseña personal incluso con distintas presentaciones', async () => {
    const plain = 'abcd efgh jklm npqr stuv'
    expect(initialKeyError(plain, password)).toBe('')
    expect(initialKeyError(initialKey, plain)).toMatch(/diferente/)
    await expect(finishActivation(sessionClient, plain, initialKey)).rejects.toThrow(/diferente/)
    await expect(finishActivation(sessionClient, password, '')).rejects.toThrow(/20 caracteres/)
    expect(client.functions.invoke).not.toHaveBeenCalled()
    expect(client.auth.updateUser).not.toHaveBeenCalled()
  })
  it.each(['corta', ' '.repeat(12), 'ñ'.repeat(37), '😀'.repeat(11)])(
    'valida longitud y contenido antes de enviar la contraseña (%#)',
    async (value) => {
      await expect(finishActivation(sessionClient, value, initialKey)).rejects.toThrow(
        /12 caracteres/,
      )
      await expect(finishActivation(sessionClient, value, null)).rejects.toThrow(/12 caracteres/)
      expect(client.functions.invoke).not.toHaveBeenCalled()
      expect(client.auth.updateUser).not.toHaveBeenCalled()
    },
  )
  it('envía ambas claves a la función sin incluir correo ni identificadores del propietario', async () => {
    client.functions.invoke.mockResolvedValue({ data: { changed: true }, error: null })
    await expect(finishActivation(sessionClient, password, initialKey)).resolves.toBeUndefined()
    expect(client.functions.invoke).toHaveBeenCalledExactlyOnceWith('cambiar-clave-inicial', {
      body: { initialKey, password },
    })
    expect(client.auth.updateUser).not.toHaveBeenCalled()
  })
  it.each([
    [400, /minuto/],
    [401, /sesión/],
    [403, /sesión/],
    [422, /caducó/],
    [429, /Espere/],
    [502, /comprobar/],
  ] as const)(
    'comunica el error %s sin cambiar la contraseña por otra vía',
    async (status, message) => {
      client.functions.invoke.mockResolvedValue({
        data: { changed: true },
        error: { context: { status } },
      })
      await expect(finishActivation(sessionClient, password, initialKey)).rejects.toThrow(message)
      expect(client.auth.updateUser).not.toHaveBeenCalled()
    },
  )
  it('no da por finalizada una operación sin confirmación de la función', async () => {
    client.functions.invoke.mockResolvedValue({ data: { changed: false }, error: null })
    await expect(finishActivation(sessionClient, password, initialKey)).rejects.toThrow(/comprobar/)
    expect(client.auth.updateUser).not.toHaveBeenCalled()
  })
  it('usa Auth directamente para la primera invitación de administración sin clave inicial', async () => {
    client.auth.updateUser
      .mockResolvedValueOnce({ error: { code: 'weak_password' } })
      .mockResolvedValueOnce({ error: null })
    await expect(finishActivation(sessionClient, password, null)).rejects.toThrow(/guardar/)
    await expect(finishActivation(sessionClient, password, null)).resolves.toBeUndefined()
    expect(client.auth.updateUser).toHaveBeenCalledWith({ password })
    expect(client.functions.invoke).not.toHaveBeenCalled()
  })
})
