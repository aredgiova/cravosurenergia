import type { Payment, Terms } from './finance'

export const STAGES = [
  'Preparación',
  'Recaudo',
  'Contratación',
  'Ejecución de obra',
  'Cierre del proyecto',
] as const
export type Profile = { id: string; name: string; email: string; is_admin: boolean }
export type Lot = { id: string; code: string; owner_id: string }
export type News = { id: string; title: string; body: string; stage: number; created_at: string }
export type PortalData = {
  profiles: Profile[]
  lots: Lot[]
  payments: Payment[]
  updates: News[]
  terms: Terms | null
}
export type AdminAction =
  | { type: 'lot'; owner_id: string; code: string }
  | { type: 'payment'; lot_id: string; amount: number; reference: string; paid_on: string }
  | { type: 'status'; id: string; status: 'confirmed' | 'void' }
  | { type: 'news'; stage: number; title: string; body: string }
export const emptyData: PortalData = {
  profiles: [],
  lots: [],
  payments: [],
  updates: [],
  terms: null,
}
export type Page =
  'resumen' | 'inversion' | 'proyecto' | 'documentos' | 'ayuda' | 'administracion' | 'cuenta'
