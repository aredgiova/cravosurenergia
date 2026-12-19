import { db } from './database'

export async function inviteOwner(name: string, email: string): Promise<void> {
  if (!db) throw new Error('No se pudo conectar con el servicio de invitaciones.')
  const { data, error } = await db.functions.invoke('invitar-propietario', {
    body: { name: name.trim(), email: email.trim().toLowerCase() },
  })
  if (!error && data?.sent === true) return
  const status = error?.context?.status
  if (status === 401 || status === 403)
    throw new Error('Se requiere una sesión de administración vigente.')
  if (status === 409) throw new Error('Esta cuenta ya existe o el correo está reservado.')
  if (status === 429) throw new Error('Espere unos minutos antes de volver a invitar.')
  if (status === 400) throw new Error('Revise el nombre y el correo del propietario.')
  throw new Error(
    'No se pudo confirmar el envío. Revise la configuración de correo antes de reintentar.',
  )
}
