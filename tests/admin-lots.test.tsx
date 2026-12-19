// @vitest-environment jsdom
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Admin } from '../components/Admin'
import { getOwnershipHistory } from '../lib/database'
import { inviteOwner } from '../lib/invitations'
import { type PortalData, type AdminAction } from '../lib/portal'

vi.mock('../lib/database', () => ({ getOwnershipHistory: vi.fn() }))
vi.mock('../lib/invitations', () => ({ inviteOwner: vi.fn() }))

const data: PortalData = {
  profiles: [
    { id: 'a', email: 'ana@example.invalid', name: 'Ana Díaz', is_admin: false },
    { id: 'b', email: 'leo@example.invalid', name: 'Leo Ruiz', is_admin: false },
    { id: 'admin', email: 'admin@example.invalid', name: 'Operador', is_admin: true },
  ],
  lots: [
    { id: 'x', code: 'A-1', owner_id: 'a', ownership_version: 3 },
    { id: 'y', code: 'A-10', owner_id: 'a', ownership_version: 0 },
    { id: 'z', code: 'B-2', owner_id: null, ownership_version: 0 },
  ],
  payments: [
    {
      id: 'p1',
      lot_id: 'x',
      paid_on: '2025-02-01',
      amount: 900,
      reference: 'REF-X',
      status: 'confirmed',
    },
    {
      id: 'p2',
      lot_id: 'y',
      paid_on: '2025-02-01',
      amount: 300,
      reference: 'REF-Y',
      status: 'confirmed',
    },
  ],
  terms: { initial: 1000, installment: 500, installments: 2 },
  updates: [],
}
const save = vi.fn<(a: AdminAction) => Promise<void>>()
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const click = (name: string | RegExp) => fireEvent.click(button(name))
const change = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } })
const dialog = () => within(screen.getByRole('dialog'))
const verify = () => fireEvent.click(screen.getByLabelText(/Verifiqué los documentos/))
const selectFirst = () => click(/^Lote A-1(?![0-9])/)

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  save.mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('abre el directorio de lotes y permite buscar por código, nombre, correo o falta de titular', () => {
  render(<Admin data={data} save={save} />)
  expect(button('Lotes').getAttribute('aria-pressed')).toBe('true')
  const search = screen.getByRole('searchbox')
  for (const term of ['diaz', 'ANA@EXAMPLE', 'a-1']) {
    change(search, term)
    expect(
      screen
        .getAllByRole('button', { name: /^Lote / })
        .map((b) => b.querySelector('strong')?.textContent),
    ).toEqual(['Lote A-1', 'Lote A-10'])
  }
  change(search, '')
  fireEvent.click(screen.getByLabelText('Solo sin titular'))
  expect(screen.getAllByRole('button', { name: /^Lote / })).toEqual([button(/^Lote B-2/)])
  expect(getOwnershipHistory).not.toHaveBeenCalled()
})

it('rechaza códigos vacíos o repetidos y crea un lote independiente tras revisar el código', async () => {
  render(<Admin data={data} save={save} />)
  click('Nuevo lote')
  const code = screen.getByLabelText('Código del lote')
  change(code, ' ')
  expect(button('Revisar código').disabled).toBe(true)
  change(code, ' a-1 ')
  click('Revisar código')
  expect(screen.getByRole('alert').textContent).toMatch(/ya existe/)
  change(code, ' b-8 ')
  click('Revisar código')
  expect(screen.getByRole('dialog').textContent).toContain('B-8')
  expect(save).not.toHaveBeenCalled()
  click('Registrar lote')
  await screen.findByRole('status')
  expect(save).toHaveBeenCalledExactlyOnceWith({ type: 'lot', code: 'B-8', owner_id: null })
  expect(inviteOwner).not.toHaveBeenCalled()
})

it('separa la invitación de la asignación y exige verificar otra vez al cambiar la cuenta', async () => {
  render(<Admin data={data} save={save} />)
  click(/^Lote B-2/)
  click('Asignar titular')
  click('Invitar a un propietario')
  expect(screen.getByRole('region', { name: 'Invitar propietario' })).toBeDefined()
  click('Lotes')
  click('Asignar titular')
  expect(screen.queryByRole('button', { name: /Operador/ })).toBeNull()
  click(/^Ana Díaz/)
  verify()
  click(/^Leo Ruiz/)
  expect(button('Revisar asignación').disabled).toBe(true)
  verify()
  click('Revisar asignación')
  expect(dialog().getByText('leo@example.invalid')).toBeDefined()
  expect(save).not.toHaveBeenCalled()
  click('Confirmar asignación')
  await screen.findByRole('status')
  expect(save).toHaveBeenCalledExactlyOnceWith({
    type: 'assign',
    lot_id: 'z',
    owner_id: 'b',
    expected_version: 0,
  })
  expect(inviteOwner).not.toHaveBeenCalled()
})

function prepareTransfer() {
  selectFirst()
  click('Cambiar titular')
  expect(screen.queryByRole('button', { name: /^(Ana Díaz|Operador)/ })).toBeNull()
  click(/^Leo Ruiz/)
  verify()
  click('Revisar asignación')
}

it('permite cancelar, traslada solo el lote elegido y abre sus pagos sin mezclar los del mismo vendedor', async () => {
  const { rerender } = render(<Admin data={data} save={save} />)
  prepareTransfer()
  expect(dialog().getByText('ana@example.invalid')).toBeDefined()
  expect(dialog().getByText('leo@example.invalid')).toBeDefined()
  fireEvent.click(dialog().getByRole('button', { name: 'Cancelar' }))
  expect(save).not.toHaveBeenCalled()
  click('Revisar asignación')
  click('Confirmar cambio')
  await screen.findByRole('status')
  expect(save).toHaveBeenCalledExactlyOnceWith({
    type: 'assign',
    lot_id: 'x',
    owner_id: 'b',
    expected_version: 3,
  })
  const lots = data.lots.map((lot) =>
    lot.id === 'x' ? { ...lot, owner_id: 'b', ownership_version: 4 } : lot,
  )
  rerender(<Admin data={{ ...data, lots }} save={save} />)
  const card = within(screen.getByRole('region', { name: 'Lote A-1' }))
  expect(card.getByText('Leo Ruiz')).toBeDefined()
  expect(button(/^Lote A-10/).textContent).toContain('Ana Díaz')
  click('Ver pagos')
  for (const name of ['Lote', 'Filtrar movimientos por lote']) {
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name }).value).toBe('x')
  }
  expect(screen.getByText(/REF-X/)).toBeDefined()
  expect(screen.queryByText(/REF-Y/)).toBeNull()
})

it('avisa de un conflicto sin anunciar un traslado exitoso ni volver a intentarlo', async () => {
  save.mockRejectedValueOnce(new Error('La ficha del lote cambió.'))
  render(<Admin data={data} save={save} />)
  prepareTransfer()
  click('Confirmar cambio')
  expect((await dialog().findByRole('alert')).textContent).toMatch(/ficha del lote cambió/)
  expect(screen.queryByRole('status')).toBeNull()
  expect(save).toHaveBeenCalledTimes(1)
})

it('consulta la cadena de titulares bajo demanda y cierra la consulta al cambiar de lote', async () => {
  vi.mocked(getOwnershipHistory).mockResolvedValueOnce([
    {
      lot_id: 'x',
      version: 3,
      previous_owner_id: 'b',
      owner_id: 'a',
      changed_by: 'admin',
      changed_at: '2025-05-04T18:35:00Z',
    },
  ])
  render(<Admin data={data} save={save} />)
  selectFirst()
  expect(getOwnershipHistory).not.toHaveBeenCalled()
  click('Historial de titulares')
  const history = await screen.findByRole('list')
  expect(history.textContent).toMatch(/Leo Ruiz.*Ana Díaz.*Operador/)
  const [[id, signal]] = vi.mocked(getOwnershipHistory).mock.calls
  expect(id).toBe('x')
  click(/^Lote A-10/)
  expect(signal.aborted).toBe(true)
  expect(screen.queryByRole('list')).toBeNull()
})

it('registra manualmente el abono en el lote elegido con la fecha original del extracto', async () => {
  render(<Admin data={data} save={save} />)
  selectFirst()
  click('Ver pagos')
  change(screen.getByLabelText('Fecha de pago'), '2025-01-18')
  change(screen.getByLabelText('Valor en pesos'), '350')
  change(screen.getByLabelText('Referencia bancaria'), ' REF-MANUAL ')
  click('Registrar pago')
  expect((await screen.findByRole('status')).textContent).toMatch(/en revisión.*A-1/)
  expect(save).toHaveBeenCalledExactlyOnceWith({
    type: 'payment',
    lot_id: 'x',
    paid_on: '2025-01-18',
    amount: 350,
    reference: 'REF-MANUAL',
  })
})
