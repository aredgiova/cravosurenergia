// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Admin } from '../components/Admin'
import { Estimate, History, Plan } from '../components/Investment'
import { Documents, Help } from '../components/Resources'
import { inviteOwner } from '../lib/invitations'
import { emptyData } from '../lib/portal'

vi.mock('../lib/invitations', () => ({ inviteOwner: vi.fn() }))

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

function setup() {
  const save = vi.fn()
  const profiles = [
    { id: 'cuenta-prueba', email: 'existente@example.invalid', name: 'Ejemplo', is_admin: false },
  ]
  render(<Admin data={{ ...emptyData, profiles }} save={save} />)
  fireEvent.click(screen.getByRole('button', { name: 'Propietarios' }))
  const panel = within(screen.getByRole('region', { name: 'Invitar propietario' }))
  const name = panel.getByLabelText('Nombre completo')
  const email = panel.getByLabelText('Correo electrónico')
  const checkbox = panel.getByRole('checkbox') as HTMLInputElement
  const review = panel.getByRole('button', { name: 'Revisar invitación' }) as HTMLButtonElement
  return { save, name, email, checkbox, review }
}

function prepare(person = '  Sofía   Gómez ', address = 'Sofia@example.invalid') {
  const fields = setup()
  fireEvent.change(fields.name, { target: { value: person } })
  fireEvent.change(fields.email, { target: { value: address } })
  fireEvent.click(fields.checkbox)
  return fields
}

describe('Invitación de propietarios', () => {
  it('requiere verificar los datos de nuevo al cambiar el destinatario y permite cancelar', () => {
    const { email, checkbox, review } = prepare()
    fireEvent.change(email, { target: { value: 'otro@example.invalid' } })
    expect(checkbox.checked).toBe(false)
    expect(review.disabled).toBe(true)
    fireEvent.click(checkbox)
    fireEvent.click(review)
    expect(within(screen.getByRole('dialog')).getByText('otro@example.invalid')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(inviteOwner).not.toHaveBeenCalled()
  })

  it.each([
    ['1234', 'sofia@example.invalid', /nombre completo/],
    ['Sofía Gómez', 'sofia@example', /correo electrónico válido/],
    ['Sofía Gómez', 'EXISTENTE@example.invalid', /ya aparece en el directorio/],
  ])('rechaza los datos inválidos o duplicados de %s (%s)', (name, email, error) => {
    const { review } = prepare(name, email)
    fireEvent.click(review)
    expect(screen.getByRole('alert').textContent).toMatch(error)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(inviteOwner).not.toHaveBeenCalled()
  })

  it('solo envía nombre y correo tras la confirmación y deja la vinculación para después', async () => {
    vi.mocked(inviteOwner).mockResolvedValueOnce(undefined)
    const { save, review, email, checkbox } = prepare()
    fireEvent.click(review)
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText('Sofía Gómez')).toBeDefined()
    expect(dialog.getByText('sofia@example.invalid')).toBeDefined()
    expect(inviteOwner).not.toHaveBeenCalled()
    fireEvent.click(dialog.getByRole('button', { name: 'Enviar invitación' }))
    expect((await screen.findByRole('status')).textContent).toMatch(/actualice el directorio/)
    expect(vi.mocked(inviteOwner).mock.calls).toEqual([['Sofía Gómez', 'sofia@example.invalid']])
    expect(save).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect((email as HTMLInputElement).value).toBe('')
    expect(checkbox.checked).toBe(false)
  })

  it('muestra un fallo del envío sin presentar la invitación como exitosa', async () => {
    vi.mocked(inviteOwner).mockRejectedValueOnce(new Error('No se pudo enviar la invitación.'))
    const { review } = prepare()
    fireEvent.click(review)
    fireEvent.click(screen.getByRole('button', { name: 'Enviar invitación' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/No se pudo enviar/)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('dialog')).toBeDefined()
  })
})

describe('Información del portal con sesión iniciada', () => {
  const terms = { initial: 34_000, installment: 9_000, installments: 4 }

  it('el aviso de publicación especifica quién puede leer los comunicados', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Avances' }))
    expect(screen.getByText(/Solo las personas con sesión iniciada/)).toBeDefined()
  })

  it('el plan y el simulador se ajustan a las condiciones de la sesión', () => {
    render(
      <>
        <Plan terms={terms} onAccess={vi.fn()} />
        <Estimate terms={terms} />
      </>,
    )
    expect(screen.getByText('4 cuotas de')).toBeDefined()
    const slider = screen.getByRole('slider')
    expect(slider.getAttribute('max')).toBe('4')
    expect(screen.getAllByText(/70\.000/)).toHaveLength(2)
    fireEvent.change(slider, { target: { value: '2' } })
    fireEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByText(/18\.000/)).toBeDefined()
  })

  it('el historial muestra solamente las cuotas del plan recibido', () => {
    render(
      <History
        terms={terms}
        payments={[]}
        lot={{ id: 'a', code: 'PRUEBA', owner_id: 'test', ownership_version: 0 }}
        name="Titular"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de cuotas' }))
    expect(screen.getByText('Cuota 4')).toBeDefined()
    expect(screen.queryByText('Cuota 5')).toBeNull()
  })

  it('la ayuda usa los términos de la sesión y no conserva el plan previo al cambiar', () => {
    const { rerender } = render(<Help terms={terms} />)
    expect(screen.getByText(/70\.000/)).toBeDefined()
    rerender(<Help terms={{ initial: 20_000, installment: 6_000, installments: 2 }} />)
    expect(screen.queryByText(/70\.000/)).toBeNull()
    expect(screen.getByText(/32\.000/)).toBeDefined()
  })

  it('incluye únicamente los dos PDF generales en las rutas privadas', () => {
    const { container } = render(<Documents />)
    expect([...container.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))).toEqual([
      '/documentos/la-castellana.pdf',
      '/documentos/la-castellana.pdf',
      '/documentos/cravo-sur.pdf',
      '/documentos/cravo-sur.pdf',
    ])
    expect(screen.getAllByText('PDF · 1 página')).toHaveLength(2)
  })
})
