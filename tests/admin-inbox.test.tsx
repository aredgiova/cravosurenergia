// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Admin } from '../components/Admin'
import { emptyData } from '../lib/portal'

const api = vi.hoisted(() => ({
  level: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  order: vi.fn(),
  range: vi.fn(),
  abortSignal: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  single: vi.fn(),
}))

vi.mock('../lib/database', () => ({
  db: { auth: { mfa: { getAuthenticatorAssuranceLevel: api.level } }, from: api.from },
}))
vi.mock('../lib/invitations', () => ({ inviteOwner: vi.fn() }))

const inquiry = {
  id: '1f490eec-3bd1-4add-9315-1a0d71361db5',
  name: 'Nombre de prueba',
  email: 'persona+prueba@example.invalid',
  topic: 'solar',
  message: 'Consulta <b>sin formato</b>',
  created_at: '2026-01-21T19:18:23.001Z',
  handled: false,
}
const first = { data: [inquiry], count: 1, error: null }
const noMfa = { data: { currentLevel: 'aal1' }, error: null }

beforeEach(() => {
  for (const method of [api.from, api.select, api.order, api.range, api.update, api.eq]) {
    method.mockReturnValue(api)
  }
  api.level.mockResolvedValue({ data: { currentLevel: 'aal2' }, error: null })
  api.abortSignal.mockResolvedValue(first)
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

function openInbox() {
  render(<Admin data={emptyData} save={vi.fn()} />)
  expect(api.level).not.toHaveBeenCalled()
  expect(api.from).not.toHaveBeenCalled()
  click('Consultas')
}

async function showInquiry() {
  openInbox()
  const sender = await screen.findByText(inquiry.name)
  fireEvent.click(sender.closest('summary')!)
}

describe('Bandeja de consultas', () => {
  it('consulta al abrir, muestra texto plano y permite responder solo al remitente', async () => {
    await showInquiry()
    expect(api.from).toHaveBeenCalledWith('contact_messages')
    expect(api.order).toHaveBeenNthCalledWith(1, 'created_at', { ascending: false })
    expect(api.order).toHaveBeenNthCalledWith(2, 'id', { ascending: false })
    expect(screen.getByText('Energía solar')).toBeDefined()
    expect(screen.getByText(inquiry.message).childElementCount).toBe(0)
    expect(screen.getByRole('link', { name: 'Responder por correo' }).getAttribute('href')).toBe(
      'mailto:persona%2Bprueba@example.invalid',
    )
    const signal = api.abortSignal.mock.calls[0][0]
    click('Avances')
    expect(signal.aborted).toBe(true)
    expect(screen.queryByText(inquiry.message)).toBeNull()
  })

  it.each([
    'a@example.invalid?subject=texto',
    'a@example.invalid,b@example.invalid',
    'a%0D%0A@example.invalid',
  ])('omite el enlace si la dirección es dudosa (%s)', async (email) => {
    api.abortSignal.mockResolvedValueOnce({ ...first, data: [{ ...inquiry, email }] })
    await showInquiry()
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('Revise la dirección antes de responder.')).toBeDefined()
  })

  it('exige segundo factor antes de leer y permite recargar la bandeja vacía', async () => {
    api.level.mockResolvedValueOnce(noMfa)
    api.abortSignal.mockResolvedValueOnce({ data: [], count: 0, error: null })
    openInbox()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Verifique su sesión/)
    expect(api.from).not.toHaveBeenCalled()
    click('Recargar')
    expect(await screen.findByText('Aún no hay consultas.')).toBeDefined()
    expect(api.level).toHaveBeenCalledTimes(2)
  })

  it('pide una página por vez y retira los datos anteriores si falla la recarga', async () => {
    const page = { ...first, count: 11 }
    api.abortSignal
      .mockResolvedValueOnce(page)
      .mockResolvedValueOnce({ ...page, data: [{ ...inquiry, name: 'Última consulta' }] })
      .mockResolvedValueOnce(page)
      .mockRejectedValueOnce(new Error('detalle interno'))
    openInbox()
    await screen.findByText('Página 1 de 2')
    expect(api.range).toHaveBeenLastCalledWith(0, 9)
    click('Siguiente')
    await screen.findByText('Última consulta')
    expect(api.range).toHaveBeenLastCalledWith(10, 19)
    expect(screen.queryByText(inquiry.name)).toBeNull()
    click('Anterior')
    await screen.findByText(inquiry.name)
    expect(api.range).toHaveBeenLastCalledWith(0, 9)
    click('Recargar')
    expect((await screen.findByRole('alert')).textContent).not.toContain('detalle interno')
    expect(screen.queryByText(inquiry.name)).toBeNull()
  })

  it('actualiza solo el estado de la consulta seleccionada en ambos sentidos', async () => {
    api.single
      .mockResolvedValueOnce({ data: { id: inquiry.id, handled: true }, error: null })
      .mockResolvedValueOnce({ data: { id: inquiry.id, handled: false }, error: null })
    await showInquiry()
    click('Marcar atendida')
    await screen.findByText('Atendida')
    expect(api.update).toHaveBeenLastCalledWith({ handled: true })
    expect(api.eq).toHaveBeenCalledWith('id', inquiry.id)
    expect(api.eq).toHaveBeenLastCalledWith('handled', false)
    click('Marcar pendiente')
    await screen.findByText('Pendiente')
    expect(api.update).toHaveBeenLastCalledWith({ handled: false })
    expect(api.eq).toHaveBeenLastCalledWith('handled', true)
    expect(api.level).toHaveBeenCalledTimes(3)
  })

  it('oculta los mensajes y cancela la escritura si se pierde el segundo factor', async () => {
    await showInquiry()
    api.level.mockResolvedValueOnce(noMfa)
    click('Marcar atendida')
    await screen.findByRole('alert')
    expect(screen.queryByText(inquiry.message)).toBeNull()
    expect(api.update).not.toHaveBeenCalled()
  })

  it('conserva el estado si el servidor no confirma el cambio', async () => {
    api.single.mockResolvedValueOnce({ data: null, error: { message: 'detalle interno' } })
    await showInquiry()
    click('Marcar atendida')
    expect((await screen.findByRole('alert')).textContent).not.toContain('detalle interno')
    expect(screen.getByText('Pendiente')).toBeDefined()
  })
})
