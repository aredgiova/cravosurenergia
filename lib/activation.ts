import { createClient } from '@supabase/supabase-js'
import { configured, supabaseKey, supabaseUrl } from '../utils/supabase/config'

export async function confirmInvitation(tokenHash: string, password: string): Promise<void> {
  if (!configured || !/^([a-f0-9]{56}|[a-f0-9]{64})$/i.test(tokenHash))
    throw new Error('El enlace no es válido. Solicite una nueva invitación a la administración.')
  if (password.length < 12 || new TextEncoder().encode(password).length > 72)
    throw new Error('Use al menos 12 caracteres y un máximo de 72 bytes para la contraseña.')

  // Cliente aislado en memoria. Nunca guarda la sesión de activación en cookies ni en otras pestañas.
  const isolated = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'cravo-activation',
    },
  })
  const verification = await isolated.auth
    .verifyOtp({ token_hash: tokenHash, type: 'invite' })
    .catch(() => null)
  if (!verification || (verification.error && (verification.error.status ?? 0) >= 500))
    throw new Error(
      'No se pudo comprobar la invitación. Revise la conexión y vuelva a abrir el enlace.',
    )
  const { data, error } = verification
  if (error || !data.session)
    throw new Error('La invitación venció o ya fue utilizada. Contacte a la administración.')
  try {
    if (!data.user?.email_confirmed_at)
      throw new Error('No se pudo confirmar el correo. Contacte a la administración.')
    const result = await isolated.auth.updateUser({ password }).catch(() => null)
    if (!result || result.error)
      throw new Error(
        'No se pudo guardar su contraseña. Use «Olvidé mi contraseña» para elegir otra.',
      )
  } finally {
    // El cliente temporal no comparte almacenamiento con la cuenta principal.
    const logout = await isolated.auth.signOut({ scope: 'local' }).catch(() => null)
    if (!logout || logout.error)
      throw new Error(
        'No se pudo verificar el cierre de la sesión temporal. Cierre esta pestaña e ingrese desde el portal.',
      )
  }
}
