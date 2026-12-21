import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { configured, supabaseKey, supabaseUrl } from '../utils/supabase/config'

export type InvitationProof = string | { access_token: string; refresh_token: string }

export type Invitation = {
  client: SupabaseClient
  email: string
  needsKey: boolean
}

export async function requiresInitialKey(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.rpc('owner_activation_required')
  if (error || typeof data !== 'boolean')
    throw new Error('No se pudo comprobar si su cuenta requiere una clave inicial.')
  return data
}

export async function closeActivation(client: SupabaseClient) {
  const result = await client.auth.signOut({ scope: 'local' }).catch(() => null)
  if (!result || result.error)
    throw new Error(
      'No se pudo verificar el cierre de la sesión. Cierre esta pestaña y vuelva a ingresar.',
    )
}

export async function confirmInvitation(proof: InvitationProof): Promise<Invitation> {
  if (
    !configured ||
    (typeof proof === 'string'
      ? !/^([a-f0-9]{56}|[a-f0-9]{64})$/i.test(proof)
      : !proof.access_token || !proof.refresh_token)
  )
    throw new Error('El enlace no es válido. Solicite una nueva invitación a la administración.')

  // La sesión del enlace no se comparte con otras pestañas ni se guarda en cookies.
  const client = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'cravo-activation',
    },
  })
  // La plantilla de marca usa TokenHash. El correo estándar redirige
  // tras verificar el enlace y entrega una sesión en el fragmento de la URL.
  const result = await (
    typeof proof === 'string'
      ? client.auth.verifyOtp({ token_hash: proof, type: 'invite' })
      : client.auth.setSession(proof)
  ).catch(() => null)
  if (!result || (result.error && (result.error.status ?? 0) >= 500))
    throw new Error(
      'No se pudo comprobar la invitación. Revise la conexión y vuelva a abrir el enlace.',
    )
  const { data, error } = result
  if (error || !data.session)
    throw new Error(
      'La invitación venció o ya fue utilizada. Si confirmó su correo, use «Olvidé mi contraseña». En otro caso, solicite una nueva invitación.',
    )
  try {
    if (!data.user?.email_confirmed_at || !data.user.email)
      throw new Error('No se pudo confirmar el correo. Contacte a la administración.')
    const needsKey = await requiresInitialKey(client)
    if (!needsKey && typeof proof !== 'string') {
      const check = await client.rpc('reserved_admin_setup')
      if (check.error || check.data !== true)
        throw new Error('Esta cuenta no tiene una invitación pendiente. Ingrese desde el portal.')
    }
    return { client, email: data.user.email, needsKey }
  } catch (err) {
    await closeActivation(client)
    throw err
  }
}

export function initialKeyError(initialKey: string, password: string) {
  const normalize = (s: string) => s.replace(/[\s-]/g, '').toUpperCase()
  const key = normalize(initialKey)
  if (!/^[A-HJ-NP-Z2-9]{20}$/.test(key))
    return 'Revise los 20 caracteres de la clave que le entregó la administración.'
  if (normalize(password) === key)
    return 'Elija una contraseña personal diferente de la clave inicial.'
  return ''
}

export async function finishActivation(
  client: SupabaseClient,
  password: string,
  initialKey: string | null,
) {
  if (
    Array.from(password).length < 12 ||
    !password.trim() ||
    new TextEncoder().encode(password).length > 72
  )
    throw new Error('Use al menos 12 caracteres y un máximo de 72 bytes para la contraseña.')
  if (initialKey === null) {
    // Solo la invitación reservada al primer administrador sigue este flujo.
    const result = await client.auth.updateUser({ password })
    if (result.error)
      throw new Error('No se pudo guardar la contraseña. Elija otra o use «Olvidé mi contraseña».')
    return
  }
  const invalid = initialKeyError(initialKey, password)
  if (invalid) throw new Error(invalid)
  const { data, error } = await client.functions.invoke('cambiar-clave-inicial', {
    body: { initialKey, password },
  })
  if (!error && data?.changed === true) return
  const status = error?.context?.status
  if (status === 422)
    throw new Error(
      'La clave no es válida o caducó. Revísela o pida una nueva a la administración. Tras varios intentos, espere 15 minutos.',
    )
  if (status === 401 || status === 403)
    throw new Error('La sesión venció. Use «Olvidé mi contraseña» para retomar la activación.')
  if (status === 400)
    throw new Error(
      'Revise la clave inicial y elija otra contraseña. Espere un minuto antes de reintentar.',
    )
  if (status === 429) throw new Error('Espere unos minutos antes de volver a intentarlo.')
  throw new Error(
    'No se pudo comprobar el cambio. Intente ingresar con su contraseña personal o use «Olvidé mi contraseña» para continuar.',
  )
}
