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
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const normalize = (value: string) => value.replace(/[\s-]/g, '').toUpperCase()
const reply = (status: number) =>
  new Response(status === 204 ? null : JSON.stringify({ changed: status === 200 }), {
    status,
    headers,
  })

export async function changeInitialKey(
  request: Request,
  config: Config,
  send = fetch,
): Promise<Response> {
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
    Object.keys(payload).some((k) => !['initialKey', 'password'].includes(k)) ||
    typeof payload.initialKey !== 'string' ||
    typeof payload.password !== 'string' ||
    payload.initialKey.length > 64
  )
    return reply(400)
  const key = normalize(payload.initialKey)
  const password: string = payload.password
  const encoder = new TextEncoder()
  if (
    !/^[A-HJ-NP-Z2-9]{20}$/.test(key) ||
    encoder.encode(password).length > 72 ||
    Array.from(password).length < 12 ||
    !password.trim() ||
    normalize(password) === key
  )
    return reply(400)

  try {
    // Auth determina la identidad. El formulario no elige la cuenta que se modificará.
    const user = await send(config.url + '/auth/v1/user', {
      headers: { apikey: config.anon, Authorization: auth },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    if (!user.ok) return reply(user.status === 429 ? 429 : user.status >= 500 ? 502 : 401)
    const account = await user.json()
    if (
      typeof account?.id !== 'string' ||
      !uuid.test(account.id) ||
      !account.email_confirmed_at ||
      account.is_anonymous
    )
      return reply(403)

    const accountId: string = account.id
    const privileged = {
      apikey: config.service,
      Authorization: 'Bearer ' + config.service,
      'Content-Type': 'application/json',
    }
    const rpc = (name: string, args: Record<string, string>) =>
      send(config.url + '/rest/v1/rpc/' + name, {
        method: 'POST',
        headers: privileged,
        body: JSON.stringify({ account_id: accountId, ...args }),
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      })
    const hashed = await crypto.subtle.digest('SHA-256', encoder.encode(key))
    const digest = Array.from(new Uint8Array(hashed), (n) => n.toString(16).padStart(2, '0')).join(
      '',
    )
    const claim = await rpc('claim_owner_activation', { key_digest: digest })
    if (!claim.ok) return reply(claim.status === 429 ? 429 : 502)
    const operation = await claim.json()
    if (operation === null) return reply(422)
    if (typeof operation !== 'string' || !uuid.test(operation)) return reply(502)

    // La contraseña va exclusivamente a Auth. El acceso sigue bloqueado hasta finalizar la operación.
    const updated = await send(config.url + '/auth/v1/admin/users/' + accountId, {
      method: 'PUT',
      headers: privileged,
      body: JSON.stringify({ password }),
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    })
    if (updated.status === 429) return reply(429)
    if (updated.status === 400 || updated.status === 422) return reply(400)
    if (!updated.ok || (await updated.json())?.id !== accountId) return reply(502)
    const finish = await rpc('finish_owner_activation', { operation_id: operation })
    if (!finish.ok) return reply(finish.status === 429 ? 429 : 502)
    return reply((await finish.json()) === true ? 200 : 502)
  } catch {
    return reply(502)
  }
}
