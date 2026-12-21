import { db } from './database'

export type OwnerInvitation = { initialKey: string; renewed: boolean }

export async function inviteOwner(name: string, email: string): Promise<OwnerInvitation> {
  if (!db) throw new Error('No se pudo conectar con el servicio de invitaciones.')
  const { data, error } = await db.functions
    .invoke('invitar-propietario', {
      body: { name: name.trim(), email: email.trim().toLowerCase() },
    })
    .catch(() => {
      throw new Error('No se pudo confirmar la invitación. Revise su conexión antes de reintentar.')
    })
  if (
    !error &&
    typeof data?.initialKey === 'string' &&
    /^[A-Z0-9]{4}(?:-[A-Z0-9]{4}){4}$/.test(data.initialKey) &&
    ((data.sent === true && (data.renewed === undefined || data.renewed === false)) ||
      (data.sent === false && data.renewed === true))
  )
    return { initialKey: data.initialKey, renewed: data.renewed === true }
  const status = error?.context?.status
  if (status === 401 || status === 403)
    throw new Error('Se requiere una sesión de administración vigente con segundo factor.')
  if (status === 409) throw new Error('Esta cuenta ya existe o el correo está reservado.')
  if (status === 429) throw new Error('Espere unos minutos antes de volver a invitar.')
  if (status === 400) throw new Error('Revise el nombre y el correo del propietario.')
  throw new Error(
    'No se pudo confirmar la emisión de la clave inicial. Revise la cuenta antes de reintentar.',
  )
}
