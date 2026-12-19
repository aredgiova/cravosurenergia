import { validateContact } from './contact.ts'

const site = 'https://www.cravosurenergia.com'
const headers = {
  'Access-Control-Allow-Origin': site,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey, content-type',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Origin',
}
type Config = { url: string; keys: string[]; service: string }
const reply = (status: number) => Response.json({ received: status === 201 }, { status, headers })

async function sourceForLimit(request: Request, secret: string) {
  // Seudónimo de corta duración. No se registra la dirección en el buzón.
  const source =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  const bytes = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    bytes.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = await crypto.subtle.sign('HMAC', key, bytes.encode('contact-limit:' + source))
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('')
}

const maxBytes = 16384

export async function receive(request: Request, config: Config, send = fetch): Promise<Response> {
  if (request.headers.get('origin') !== site) return reply(403)
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply(405)
  const apiKey = request.headers.get('apikey')
  if (!apiKey || !config.keys.includes(apiKey)) return reply(401)
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply(415)
  if (Number(request.headers.get('content-length')) > maxBytes) return reply(413)
  const reader = request.body?.getReader()
  if (!reader) return reply(400)
  const buffer = new Uint8Array(maxBytes)
  let size = 0
  let payload: unknown
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (size + value.byteLength > maxBytes) {
        await reader.cancel()
        return reply(413)
      }
      buffer.set(value, size)
      size += value.byteLength
    }
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)))
  } catch {
    return reply(400)
  }
  const contact = validateContact(payload)
  if (!contact) return reply(400)
  if (!config.service || !config.url) return reply(503)
  try {
    // El visitante solo puede presentar el formulario. La base impone los límites de forma atómica.
    const result = await send(config.url + '/rest/v1/rpc/submit_contact_message', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8500),
      headers: {
        apikey: config.service,
        Authorization: 'Bearer ' + config.service,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_name: contact.name,
        p_email: contact.email,
        p_topic: contact.topic,
        p_message: contact.message,
        p_consent: contact.consent,
        p_source: await sourceForLimit(request, config.service),
      }),
    })
    if (!result.ok) return reply(result.status === 429 ? 429 : 503)
    switch (await result.json()) {
      case 'ok':
        return reply(201)
      case 'limited':
        return reply(429)
      case 'invalid':
        return reply(400)
      default:
        return reply(503)
    }
  } catch {
    return reply(503)
  }
}
