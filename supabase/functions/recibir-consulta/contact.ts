// Esta validación se comparte entre el formulario y la función de recepción.
export const topics = {
  solar: 'Energía solar',
  baja: 'Redes de baja tensión',
  media: 'Redes de media tensión',
  alumbrado: 'Alumbrado vial',
  castellana: 'La Castellana',
  empresa: 'Información de la empresa',
  otro: 'Otra consulta',
} as const

export type Topic = keyof typeof topics
export function isTopic(value: unknown): value is Topic {
  return typeof value === 'string' && Object.hasOwn(topics, value)
}

export type Contact = {
  name: string
  email: string
  topic: Topic
  message: string
  consent: true
}

export function validateContact(input: unknown): Contact | null {
  if (typeof input !== 'object' || !input || Array.isArray(input)) return null
  const fields = input as Record<string, unknown>
  if (
    Object.keys(fields).some(
      (key) => !['name', 'email', 'topic', 'message', 'consent', 'website'].includes(key),
    ) ||
    (fields.website !== undefined && fields.website !== '') ||
    typeof fields.name !== 'string' ||
    typeof fields.email !== 'string' ||
    !isTopic(fields.topic) ||
    typeof fields.message !== 'string' ||
    fields.consent !== true
  )
    return null
  const name = fields.name.trim()
  const email = fields.email.trim().toLowerCase()
  const message = fields.message.replace(/\r\n?/g, '\n').trim()
  if (
    name.length < 2 ||
    name.length > 100 ||
    /[\u0000-\u001f\u007f]/.test(name) ||
    email.length > 254 ||
    !/^[a-z0-9.!#$%&'*+\/=^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email) ||
    message.length < 10 ||
    message.length > 2000 ||
    /[\u0000-\u0008\u000b-\u001f\u007f]/.test(message)
  )
    return null
  return { name, email, topic: fields.topic, message, consent: true }
}
