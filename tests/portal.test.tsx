// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import Home from '../components/Portal'
import { getNews } from '../lib/news'
import { db, getPrivate } from '../lib/database'
import { pesos } from '../lib/finance'
import { Auth } from '../components/Auth'

const api = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  signUp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
}))
vi.mock('../lib/database', () => ({
  db: { auth: api },
  getPrivate: vi.fn(),
  writeAdmin: vi.fn(),
}))
vi.mock('../lib/news', () => ({ getNews: vi.fn().mockResolvedValue([]) }))
beforeEach(() => {
  window.history.replaceState(null, '', '/')
  window.scrollTo = vi.fn()
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  api.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})
describe('Portal de La Castellana', () => {
  it('muestra la publicación del servidor sin repetir la consulta ni cargar cuentas', () => {
    render(
      <Home
        initialNews={[
          {
            id: 'public',
            title: 'Avance de la red',
            body: 'Novedades de prueba',
            stage: 1,
            created_at: '2026-12-15T13:00:00Z',
          },
        ]}
      />,
    )
    expect(screen.getByText('Avance de la red')).toBeDefined()
    expect(getNews).not.toHaveBeenCalled()
    expect(getPrivate).not.toHaveBeenCalled()
  })
  it('muestra el plan general sin información privada y permite salir del ejemplo', async () => {
    render(<Home />)
    expect(screen.getByText('La Castellana')).toBeDefined()
    expect(getPrivate).not.toHaveBeenCalled()
    expect(screen.queryByText('Daniela Rojas')).toBeNull()
    fireEvent.click(screen.getByText(/Explorar una cuenta de ejemplo/))
    expect(screen.getByText('Lote A-12')).toBeDefined()
    fireEvent.click(screen.getByText('Ver mis pagos'))
    expect(screen.getByText('Historial de pagos')).toBeDefined()
    expect(
      screen.getByText(pesos(7700000).replaceAll('\u00a0', ' '), { exact: false }),
    ).toBeDefined()
    fireEvent.click(screen.getByText('Ver detalle de cuotas'))
    expect(screen.getByText('Cuota 14')).toBeDefined()
    fireEvent.click(screen.getAllByText('Salir del ejemplo')[0])
    expect(screen.queryByText('Lote A-12')).toBeNull()
  })
  it('la sesión privada se borra al salir y cada lote se consulta por separado', async () => {
    vi.mocked(getPrivate).mockResolvedValue({
      profiles: [{ name: 'Titular', email: 'ejemplo@example.invalid', is_admin: false, id: 'a' }],
      lots: [
        { code: '101', owner_id: 'a', id: '1' },
        { code: '102', owner_id: 'a', id: '2' },
      ],
      payments: [
        {
          amount: 500000,
          reference: 'PAGO-101',
          lot_id: '1',
          id: 'p1',
          status: 'confirmed',
          paid_on: '2026-03-15',
        },
      ],
    })
    render(<Home />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('SIGNED_IN', { user: { id: 'a' } }))
    await waitFor(() => screen.getByText('Ver mis pagos'))
    fireEvent.click(screen.getByText('Ver mis pagos'))
    expect(screen.getByText('PAGO-101')).toBeDefined()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } })
    expect(screen.queryByText('PAGO-101')).toBeNull()
    expect(screen.queryByText('Administración')).toBeNull()
    act(() => notify('SIGNED_OUT', null))
    expect(screen.queryByText('Lote 102')).toBeNull()
    expect(screen.queryByText('Titular')).toBeNull()
  })
  it('el registro manda únicamente nombre y credenciales, sin rol ni lote', async () => {
    api.signUp.mockResolvedValue({ data: { session: null }, error: null })
    render(<Auth mode="signup" close={vi.fn()} />)
    for (const [label, value] of [
      [/Nombre completo/, 'Propietaria de prueba'],
      [/Correo electrónico/, 'test@example.invalid'],
      [/^Contraseña/, 'solo-para-test-943'],
    ]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
    }
    fireEvent.click(screen.getByText('Crear cuenta'))
    await screen.findByText(/Revise su correo/)
    expect(api.signUp.mock.calls[0][0].options.data).toEqual({ name: 'Propietaria de prueba' })
    expect(api.signUp.mock.calls[0][0].options.emailRedirectTo).toBe(location.origin + '/')
    expect(db?.auth.signUp).toHaveBeenCalledTimes(1)
  })
  it('la recuperación retorna a la raíz del dominio donde se inició', async () => {
    api.resetPasswordForEmail.mockResolvedValue({ error: null })
    render(<Auth mode="forgot" close={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/Correo electrónico/), {
      target: { value: 'test@example.invalid' },
    })
    fireEvent.click(screen.getByText('Enviar enlace'))
    await screen.findByText(/Si existe una cuenta/)
    expect(api.resetPasswordForEmail).toHaveBeenCalledWith('test@example.invalid', {
      redirectTo: location.origin + '/',
    })
  })
  it('orienta al propietario si el enlace se abre sin el verificador local', () => {
    window.history.replaceState(null, '', '/?code=ejemplo')
    render(<Home />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', null))
    expect(screen.getByText(/mismo navegador/)).toBeDefined()
    expect(location.search).toBe('')
  })
})
