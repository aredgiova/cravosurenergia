const portal = 'https://www.cravosurenergia.com'
const headers = {
  'Access-Control-Allow-Origin': portal,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Cache-Control': 'private, no-store',
  'Content-Type': 'application/json',
  Vary: 'Origin',
}
type Config = { url: string; anon: string; service: string }

// Los 32 símbolos son equiprobables. Solo el resumen llega a PostgreSQL.
async function initialCredential() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(20))
  const key = Array.from(bytes, (byte) => alphabet[byte % 32]).join('')
  const hashed = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return {
    initialKey: key.match(/.{4}/g)!.join('-'),
    digest: Array.from(new Uint8Array(hashed), (n) => n.toString(16).padStart(2, '0')).join(''),
  }
}

export async function invite(request: Request, config: Config, send = fetch): Promise<Response> {
  const reply = (status: number) =>
    new Response(status === 204 ? null : JSON.stringify({ sent: false }), {
      status,
      headers,
    })
  const origin = request.headers.get('origin')
  if (origin && origin !== portal) return reply(403)
  if (request.method === 'OPTIONS') return reply(204)
  if (request.method !== 'POST') return reply(405)
  const auth = request.headers.get('authorization')
  if (!auth || !/^Bearer \S+$/i.test(auth)) return reply(401)
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply(415)
  if (Number(request.headers.get('content-length')) > 2048) return reply(413)
  const payload = await request.json().catch(() => null)
  if (
    !payload ||
    Object.keys(payload).some((k) => !['name', 'email'].includes(k)) ||
    typeof payload.email !== 'string' ||
    typeof payload.name !== 'string'
  )
    return reply(400)
  const email = payload.email.trim().toLowerCase()
  const name = payload.name.trim()
  if (
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
    email.length > 254 ||
    name.length < 2 ||
    name.length > 90 ||
    /[\u0000-\u001f\u007f]/.test(name + email)
  )
    return reply(400)

  try {
    // Auth verifica el token de la sesión real. La autorización SQL se evalúa con ese mismo usuario.
    const caller = { apikey: config.anon, Authorization: auth, 'Content-Type': 'application/json' }
    const user = await send(config.url + '/auth/v1/user', {
      headers: caller,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    if (!user.ok) return reply(401)
    const account = await user.json()
    if (!account.id || !account.email_confirmed_at || account.is_anonymous) return reply(403)
    const { initialKey, digest } = await initialCredential()
    const grant = await send(config.url + '/rest/v1/rpc/issue_owner_invitation', {
      method: 'POST',
      headers: caller,
      body: JSON.stringify({ recipient: email, key_digest: digest }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    if (!grant.ok)
      return reply([400, 401, 403, 409, 429].includes(grant.status) ? grant.status : 502)
    const decision = await grant.json()
    if (decision === 'limited') return reply(429)
    if (decision === 'renew')
      return Response.json({ sent: false, renewed: true, initialKey }, { headers })
    if (decision !== 'invite') return reply(502)

    // Solo esta operación usa la clave privada. El enlace se entrega directamente al destinatario.
    const invitation = await send(
      config.url + '/auth/v1/invite?redirect_to=' + encodeURIComponent(portal + '/'),
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        headers: {
          apikey: config.service,
          Authorization: 'Bearer ' + config.service,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, data: { name } }),
      },
    )
    if (invitation.status === 429) return reply(429)
    if (invitation.status === 422 || invitation.status === 409) return reply(409)
    if (!invitation.ok) return reply(502)
    return Response.json({ sent: true, initialKey }, { headers })
  } catch {
    return reply(502)
  }
}
