import { describe, it, expect, vi, beforeEach } from 'vitest'
import { invite } from '../supabase/functions/invitar-propietario/handler'
import { confirmInvitation } from '../lib/activation'

const client = vi.hoisted(() => ({
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
}))
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => ({ auth: client })) }))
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
  it('rechaza visitas anónimas, orígenes ajenos y campos fuera del formulario', async () => {
    const send = vi.fn()
    expect((await invite(makeRequest(body, ''), settings, send)).status).toBe(401)
    expect(
      (await invite(makeRequest(body, 'Bearer user', 'https://example.invalid'), settings, send))
        .status,
    ).toBe(403)
    expect((await invite(makeRequest({ ...body, role: 'admin' }), settings, send)).status).toBe(400)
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
      .mockResolvedValueOnce(Response.json(false))
    expect((await invite(makeRequest(), settings, send)).status).toBe(429)
    expect(send).toHaveBeenCalledTimes(2)
  })
  it('la invitación autorizada no expone credenciales ni devuelve el enlace a administración', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(account())
      .mockResolvedValueOnce(Response.json(true))
      .mockResolvedValueOnce(Response.json({ id: 'no-devolver' }))
    const result = await invite(makeRequest(), settings, send)
    expect(result.status).toBe(200)
    expect(await result.json()).toEqual({ sent: true })
    expect(send.mock.calls[1][1].headers.Authorization).toBe('Bearer test-owner')
    expect(JSON.parse(send.mock.calls[1][1].body)).toEqual({ recipient: body.email })
    expect(JSON.parse(send.mock.calls[2][1].body)).toEqual({
      email: body.email,
      data: { name: body.name },
    })
    expect(send.mock.calls[2][0]).toContain('/auth/v1/invite?redirect_to=')
    expect(result.headers.get('cache-control')).toContain('no-store')
  })
  it('si el servicio no acepta el correo no indica éxito', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(account())
      .mockResolvedValueOnce(Response.json(true))
      .mockResolvedValueOnce(new Response('internal', { status: 500 }))
    const result = await invite(makeRequest(), settings, send)
    expect(result.status).toBe(502)
    expect(await result.json()).toEqual({ sent: false })
  })
})

describe('Activación aislada', () => {
  it('comprueba la contraseña antes de consumir la invitación', async () => {
    await expect(confirmInvitation(hash, 'corta')).rejects.toThrow()
    expect(client.verifyOtp).not.toHaveBeenCalled()
  })
  it('sin una invitación vigente no modifica la contraseña', async () => {
    client.verifyOtp.mockResolvedValue({ error: { code: 'otp_expired' }, data: { session: null } })
    await expect(confirmInvitation(hash, 'ejemplo-privado-123')).rejects.toThrow(/venció/)
    expect(client.updateUser).not.toHaveBeenCalled()
  })
  it('protege los detalles técnicos cuando se interrumpe la conexión', async () => {
    client.verifyOtp.mockRejectedValueOnce(new Error('Error interno del servicio'))
    await expect(confirmInvitation(hash, 'ejemplo-privado-123')).rejects.toThrow(/conexión/)
    expect(client.updateUser).not.toHaveBeenCalled()
  })
  it('cierra una sesión sin correo confirmado y no modifica la contraseña', async () => {
    client.verifyOtp.mockResolvedValue({ data: { session: {}, user: {} } })
    client.signOut.mockResolvedValue({ error: null })
    await expect(confirmInvitation(hash, 'ejemplo-privado-123')).rejects.toThrow(/correo/)
    expect(client.updateUser).not.toHaveBeenCalled()
    expect(client.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })
  it('no anuncia éxito si el servicio no confirmó el cierre de sesión', async () => {
    client.verifyOtp.mockResolvedValue({
      data: { session: {}, user: { email_confirmed_at: '2026-12-15' } },
    })
    client.updateUser.mockResolvedValue({ error: null })
    client.signOut.mockResolvedValue({ error: { status: 503 } })
    await expect(confirmInvitation(hash, 'ejemplo-privado-123')).rejects.toThrow(/cierre/)
  })
  it.each([true, false])(
    'termina la sesión temporal incluso con error de contraseña (%s)',
    async (failed) => {
      client.verifyOtp.mockResolvedValue({
        data: { session: {}, user: { email_confirmed_at: '2026-12-15' } },
      })
      client.updateUser.mockResolvedValue({ error: failed ? { code: 'weak_password' } : null })
      client.signOut.mockResolvedValue({ error: null })
      const result = confirmInvitation(hash, 'ejemplo-privado-123')
      if (failed) await expect(result).rejects.toThrow()
      else await expect(result).resolves.toBeUndefined()
      expect(client.verifyOtp).toHaveBeenCalledWith({ token_hash: hash, type: 'invite' })
      expect(client.signOut).toHaveBeenCalledWith({ scope: 'local' })
    },
  )
})
