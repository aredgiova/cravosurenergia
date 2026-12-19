import { createClient } from '../utils/supabase/client'
import { configured } from '../utils/supabase/config'
import type { AdminAction, PortalData, Profile, Lot, OwnershipChange } from './portal'
import { planTotal, type Payment, type Terms } from './finance'

export let db: ReturnType<typeof createClient> | null = null

// El cliente empieza a procesar el enlace de recuperación al crearse.
// Se inicia en el mismo turno en que el portal registra el observador de Auth.
export function startDatabase() {
  if (typeof window !== 'undefined' && configured) db ??= createClient()
}

// El servidor aplica RLS. La paginación evita truncar el histórico al llegar al límite de PostgREST.
async function all<T>(
  from: 'profiles' | 'payments' | 'lots',
  columns: string,
  order: string,
): Promise<T[]> {
  if (!db) throw new Error('Sin conexión')
  const rows: T[] = []
  for (let start = 0; ; start += 500) {
    const query =
      from === 'payments'
        ? db.rpc('lot_payments', {}, { get: true, count: 'exact' }).select(columns)
        : db.from(from).select(columns, { count: 'exact' })
    const page = await query
      .order(order, { ascending: from !== 'payments' })
      .order('id')
      .range(start, start + 499)
    if (page.error) throw page.error
    rows.push(...(page.data as unknown as T[]))
    if (page.count === null) throw new Error('No se pudo validar el número de registros.')
    if (rows.length >= page.count) return rows
    if (page.data.length < 500) throw new Error('Datos incompletos.')
  }
}

export async function getPrivate(): Promise<Omit<PortalData, 'updates'>> {
  if (!db) throw new Error('Sin conexión.')
  const [profiles, lots, payments, plan] = await Promise.all([
    all<Profile>('profiles', 'id,email,name,is_admin', 'email'),
    all<Lot>('lots', 'id,code,owner_id,ownership_version', 'code'),
    all<Payment>('payments', 'id,lot_id,amount,status,paid_on,reference', 'paid_on'),
    db.from('project_terms').select('initial,installment,installments').eq('id', 1).single<Terms>(),
  ])
  if (plan.error) throw plan.error
  planTotal(plan.data)
  return { profiles, lots, payments, terms: plan.data }
}

export async function getOwnershipHistory(
  lotId: string,
  signal: AbortSignal,
): Promise<OwnershipChange[]> {
  if (!db) throw new Error('Sin conexión.')
  const records: OwnershipChange[] = []
  for (let start = 0; ; start += 100) {
    const { data, error, count } = await db
      .from('lot_ownership_history')
      .select('lot_id,version,previous_owner_id,owner_id,changed_at,changed_by', { count: 'exact' })
      .eq('lot_id', lotId)
      .order('version', { ascending: false })
      .range(start, start + 99)
      .abortSignal(signal)
    if (error || !data || count === null || !data.length)
      throw new Error('No se pudo consultar la titularidad.')
    records.push(...data)
    if (records.length >= count) return records
    if (data.length < 100) throw new Error('Historial incompleto.')
  }
}

export async function writeAdmin(a: AdminAction) {
  if (!db) throw new Error('Sin conexión.')
  let result
  switch (a.type) {
    case 'lot':
      result = await db
        .from('lots')
        .insert({ code: a.code.trim().toUpperCase(), owner_id: a.owner_id })
        .select('id')
        .single()
      break
    case 'assign':
      result = await db.rpc('assign_lot_owner', {
        p_lot_id: a.lot_id,
        p_owner_id: a.owner_id,
        p_expected_version: a.expected_version,
      })
      if (!result.error && result.data !== a.lot_id)
        throw new Error('Actualice la ficha para comprobar el titular.')
      break
    case 'payment':
      result = await db
        .from('payments')
        .insert({
          lot_id: a.lot_id,
          amount: a.amount,
          reference: a.reference.trim(),
          paid_on: a.paid_on,
        })
        .select('id')
        .single()
      break
    case 'news':
      result = await db
        .from('project_updates')
        .insert({ title: a.title.trim(), body: a.body.trim(), stage: a.stage })
        .select('id')
        .single()
      break
    case 'status':
      result = await db
        .from('payments')
        .update({ status: a.status })
        .eq('id', a.id)
        .in('status', a.status === 'confirmed' ? ['pending'] : ['pending', 'confirmed'])
        .select('id')
        .single()
      break
  }
  if (!result.error) return
  if (result.error.code === '40001' || result.error.code === 'P0002')
    throw new Error(
      'La ficha del lote cambió. Cancele y actualice la información antes de volver a intentarlo.',
    )
  if (result.error.code === '42501')
    throw new Error('Se requiere una sesión de administración vigente con segundo factor.')
  if (result.error.code === '22023')
    throw new Error(
      'Elija una cuenta de propietario activa, verificada y diferente del titular actual.',
    )
  if (result.error.code === '23505')
    throw new Error(
      a.type === 'lot'
        ? 'Ya existe un lote con ese código. Búsquelo en Lotes para consultar su ficha.'
        : 'Ya existe un pago activo con esa referencia.',
    )
  if (result.error.code === '23514')
    throw new Error('Revise la fecha, los valores y el estado del movimiento.')
  throw new Error(
    'No se pudo verificar la operación. Actualice la información antes de reintentar.',
  )
}
