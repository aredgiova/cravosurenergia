// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isTopic, validateContact } from '../supabase/functions/recibir-consulta/contact'
import { receive } from '../supabase/functions/recibir-consulta/handler'

const site = 'https://www.cravosurenergia.com'
const config = {
  url: 'https://example.invalid',
  keys: ['public-test', 'other-public-test'],
  service: 'service-test-only',
}
const form = {
  name: "  Luz D'Angelo  ",
  email: '  LUZ@Example.invalid ',
  topic: 'castellana',
  message: '  Buenos días.\r\nQuisiera conocer el proyecto.  ',
  website: '',
  consent: true,
}
const normalized = {
  name: "Luz D'Angelo",
  email: 'luz@example.invalid',
  topic: 'castellana',
  message: 'Buenos días.\nQuisiera conocer el proyecto.',
  consent: true,
}
const json = JSON.stringify(form)
const send = vi.fn<typeof fetch>()
function request(
  headers: Record<string, string> = {},
  body: BodyInit | null = json,
  method = 'POST',
) {
  return new Request(config.url + '/functions/v1/recibir-consulta', {
    method,
    headers: {
      origin: site,
      'Content-Type': 'application/json; charset=utf-8',
      apikey: config.keys[0],
      ...headers,
    },
    body,
  })
}

async function check(result: Response, status: number) {
  expect(result.status).toBe(status)
  expect(result.headers.get('cache-control')).toContain('no-store')
  expect(result.headers.get('access-control-allow-origin')).toBe(site)
  expect(result.headers.get('vary')).toBe('Origin')
  expect(await result.json()).toStrictEqual({ received: status === 201 })
}

async function deny(req: Request, status: number) {
  await check(await receive(req, config, send), status)
  expect(send).not.toHaveBeenCalled()
}

beforeEach(() => {
  send.mockReset()
  send.mockImplementation(async () => Response.json('ok'))
})
afterEach(() => vi.restoreAllMocks())

describe('Validación del formulario de contacto', () => {
  it('normaliza los datos y omite el campo de control', () => {
    expect(validateContact(form)).toStrictEqual(normalized)
    expect(validateContact(normalized)).toStrictEqual(normalized)
  })

  it.each(['solar', 'baja', 'media', 'alumbrado', 'castellana', 'empresa', 'otro'])(
    'acepta el tema %s',
    (topic) => {
      expect(isTopic(topic)).toBe(true)
      expect(validateContact({ ...form, topic })).toStrictEqual({ ...normalized, topic })
    },
  )

  it.each(['', 'constructor', '__proto__', 'toString', 'Solar', null, 1])(
    'rechaza el tema %j',
    async (topic) => {
      expect(isTopic(topic)).toBe(false)
      await deny(request({}, JSON.stringify({ ...form, topic })), 400)
    },
  )

  it.each([undefined, null, false, 1, 'true'])(
    'exige consentimiento explícito, recibido %j',
    async (consent) => {
      await deny(request({}, JSON.stringify({ ...form, consent })), 400)
    },
  )

  it('admite exactamente los límites de longitud de cada campo', () => {
    const min = { ...normalized, name: 'Ab', message: 'a'.repeat(10) }
    const max = {
      ...normalized,
      name: 'a'.repeat(100),
      email: 'a'.repeat(60) + '@' + 'dominio.'.repeat(23) + 'prueba.co',
      message: 'a'.repeat(2000),
    }
    expect(max.email).toHaveLength(254)
    expect(validateContact(min)).toStrictEqual(min)
    expect(validateContact(max)).toStrictEqual(max)
    expect(validateContact({ ...max, email: 'a' + max.email })).toBeNull()
  })

  it.each([
    { website: 'https://example.invalid' },
    { p_source: 'inventado' },
    { role: 'admin' },
    { name: ' A ' },
    { name: 'a'.repeat(101) },
    { name: 'Luz\nApellido' },
    { email: 'luz@local' },
    { email: 'luz@example.invalid\r\nBcc: otra@example.invalid' },
    { message: ' 123456789 ' },
    { message: 'a'.repeat(2001) },
    { message: 'Consulta\u0000privada' },
  ])('rechaza campos indebidos o inválidos (caso %#)', async (fields) => {
    await deny(request({}, JSON.stringify({ ...form, ...fields })), 400)
  })
})

describe('Recepción de consultas desde la página pública', () => {
  it('responde al preflight del sitio sin exigir credenciales ni enviar el mensaje', async () => {
    const preflight = request({}, null, 'OPTIONS')
    preflight.headers.delete('apikey')
    const result = await receive(preflight, config, send)
    expect(result.status).toBe(204)
    expect(result.headers.get('access-control-allow-origin')).toBe(site)
    expect(result.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS')
    expect(result.headers.get('access-control-allow-headers')).toBe('apikey, content-type')
    expect(await result.text()).toBe('')
    expect(send).not.toHaveBeenCalled()
  })

  it('bloquea los orígenes ajenos incluso para OPTIONS y rechaza métodos, claves o formatos inválidos', async () => {
    const foreign = { origin: site + '.example.invalid' }
    await deny(request(foreign), 403)
    await deny(request(foreign, null, 'OPTIONS'), 403)
    const missing = request()
    missing.headers.delete('origin')
    await deny(missing, 403)
    await deny(request({}, null, 'GET'), 405)
    await deny(request({ apikey: '' }), 401)
    await deny(request({ apikey: config.service }), 401)
    await deny(request({ 'Content-Type': 'text/plain' }), 415)
  })

  it('rechaza el cuerpo ausente, JSON incompleto, estructuras inválidas y UTF-8 corrupto', async () => {
    for (const body of [null, '{', 'null', '[]', '"texto"']) await deny(request({}, body), 400)
    const bytes = new TextEncoder().encode(json)
    bytes[json.indexOf('Luz')] = 255
    await deny(request({}, bytes), 400)
  })

  it('limita tanto el tamaño anunciado como los bytes reales, aunque falte o se falsee la longitud', async () => {
    const limit = 16384
    const exact = json + ' '.repeat(limit - Buffer.byteLength(json))
    await deny(request({ 'content-length': String(limit + 1) }), 413)
    await deny(request({}, exact + ' '), 413)
    await deny(request({ 'content-length': '1' }, exact + ' '), 413)
    await check(await receive(request({}, exact), config, send), 201)
    expect(send).toHaveBeenCalledOnce()
  })

  it('envía una única consulta normalizada a la función de base de datos sin reenviar credenciales del visitante', async () => {
    const req = request({
      apikey: config.keys[1],
      authorization: 'Bearer visitor-only',
      'cf-connecting-ip': '192.0.2.1',
    })
    await check(await receive(req, config, send), 201)
    expect(send).toHaveBeenCalledOnce()
    const [url, options] = send.mock.calls[0]
    expect(url).toBe(config.url + '/rest/v1/rpc/submit_contact_message')
    expect(options).toMatchObject({
      method: 'POST',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    })
    expect(options?.headers).toStrictEqual({
      apikey: config.service,
      Authorization: 'Bearer ' + config.service,
      'Content-Type': 'application/json',
    })
    expect(JSON.parse(String(options?.body))).toStrictEqual({
      p_name: normalized.name,
      p_email: normalized.email,
      p_message: normalized.message,
      p_topic: normalized.topic,
      p_consent: true,
      p_source: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
  })

  it('seudonimiza el origen, prioriza Cloudflare y usa la primera dirección del proxy como alternativa', async () => {
    async function source(headers: Record<string, string>, settings = config) {
      await check(await receive(request(headers), settings, send), 201)
      const options = send.mock.lastCall![1]
      expect(JSON.stringify(options)).not.toMatch(/192\.0\.2\.|2001:db8:/)
      return JSON.parse(String(options?.body)).p_source
    }
    const forwarded = { 'x-forwarded-for': '192.0.2.1, 192.0.2.2' }
    const first = await source(forwarded)
    expect(await source({ 'cf-connecting-ip': '192.0.2.1' })).toBe(first)
    expect(await source({ ...forwarded, 'cf-connecting-ip': '2001:db8::2' })).not.toBe(first)
    expect(await source(forwarded, { ...config, service: 'second-key-test' })).not.toBe(first)
    expect(await source({})).toMatch(/^[0-9a-f]{64}$/)
  })

  it('falla sin contactar a la base si no hay URL o clave de servicio', async () => {
    for (const missing of [{ service: '' }, { url: '' }]) {
      await check(await receive(request(), { ...config, ...missing }, send), 503)
    }
    expect(send).not.toHaveBeenCalled()
  })

  it.each([
    ['limited', 200, 429],
    ['invalid', 200, 400],
    ['unknown', 200, 503],
    ['error', 429, 429],
    ['error', 403, 503],
    ['error', 500, 503],
  ] as const)('traduce %s (HTTP %i) a %i sin reintentar', async (message, upstream, expected) => {
    send.mockResolvedValueOnce(Response.json(message, { status: upstream }))
    await check(await receive(request(), config, send), expected)
    expect(send).toHaveBeenCalledOnce()
  })

  it('no expone datos personales ni secretos en registros o respuestas, incluso si falla la conexión', async () => {
    const logs = (['log', 'warn', 'error', 'debug', 'info'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    )
    const ip = '192.0.2.3'
    const sensitive = [normalized.email, normalized.name, ip, config.service]
    const detail = sensitive.join(' ')
    async function submit(status: number) {
      const result = await receive(request({ 'cf-connecting-ip': ip }), config, send)
      const headers = JSON.stringify([...result.headers])
      for (const value of sensitive) expect(headers).not.toContain(value)
      await check(result, status)
    }
    await submit(201)
    send.mockRejectedValueOnce(new Error(detail))
    await submit(503)
    send.mockResolvedValueOnce(new Response(detail))
    await submit(503)
    expect(send).toHaveBeenCalledTimes(3)
    for (const log of logs) expect(log).not.toHaveBeenCalled()
  })
})
