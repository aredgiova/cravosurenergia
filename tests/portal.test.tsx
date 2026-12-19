// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import Home from '../components/Portal'
import { getNews } from '../lib/news'
import { getPrivate } from '../lib/database'
import { confirmInvitation } from '../lib/activation'
import { pesos } from '../lib/finance'
import { Auth } from '../components/Auth'

const api = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  mfa: { getAuthenticatorAssuranceLevel: vi.fn() },
  getSession: vi.fn(),
  signInWithPassword: vi.fn(),
  resetPasswordForEmail: vi.fn(),
}))
vi.mock('../components/AdminMfa', () => ({
  AdminMfa: ({ onVerified }: { onVerified: () => void }) => (
    <button onClick={onVerified}>Verificar código temporal</button>
  ),
}))
vi.mock('../components/Admin', () => ({
  Admin: () => <div>Acciones administrativas</div>,
}))
vi.mock('../lib/activation', () => ({ confirmInvitation: vi.fn() }))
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
  api.getSession.mockResolvedValue({ data: { session: null }, error: null })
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
  it('el antiguo enlace de registro abre el ingreso y explica quién crea las cuentas', async () => {
    window.history.replaceState(null, '', '/#registro')
    render(<Home />)
    const modal = within(await screen.findByRole('dialog', { name: 'Ingresar a mi cuenta' }))
    expect(modal.getByText(/Solo la administración/)).toBeDefined()
    expect(screen.queryByRole('button', { name: /Crear (una )?cuenta/i })).toBeNull()
    api.signInWithPassword.mockResolvedValueOnce({ error: null })
    fireEvent.change(modal.getByLabelText(/Correo electrónico/), {
      target: { value: 'usuario@example.invalid' },
    })
    fireEvent.change(modal.getByLabelText(/^Contraseña/), { target: { value: 'solo-prueba' } })
    fireEvent.click(modal.getByRole('button', { name: 'Ingresar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.signInWithPassword).toHaveBeenCalledWith({
      email: 'usuario@example.invalid',
      password: 'solo-prueba',
    })
  })
  it('exige el segundo factor para mostrar el panel y vuelve a bloquearlo si baja el nivel de la sesión', async () => {
    window.history.replaceState(null, '', '/#administracion')
    vi.mocked(getPrivate).mockResolvedValue({
      profiles: [{ name: 'Operador', email: 'admin@example.invalid', is_admin: true, id: 'admin' }],
      lots: [],
      payments: [],
    })
    const first = { data: { currentLevel: 'aal1' }, error: null }
    const second = { data: { currentLevel: 'aal2' }, error: null }
    api.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue(first)
    const session = { user: { id: 'admin' } }
    render(<Home />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', session))
    const verify = await screen.findByText('Verificar código temporal')
    expect(screen.queryByText('Acciones administrativas')).toBeNull()
    fireEvent.click(verify)
    await waitFor(() => expect(api.mfa.getAuthenticatorAssuranceLevel).toHaveBeenCalledTimes(2))
    expect(screen.queryByText('Acciones administrativas')).toBeNull()
    api.mfa.getAuthenticatorAssuranceLevel.mockResolvedValueOnce(second)
    fireEvent.click(verify)
    await screen.findByText('Acciones administrativas')
    act(() => notify('TOKEN_REFRESHED', session))
    await screen.findByText('Verificar código temporal')
    expect(screen.queryByText('Acciones administrativas')).toBeNull()
    act(() => notify('SIGNED_OUT', null))
    expect(screen.queryByText('Verificar código temporal')).toBeNull()
  })

  const token = 'abc12345'.repeat(7)
  const password = 'solo-para-prueba-882'
  function openInvitation() {
    window.history.replaceState(null, '', '/#activar=' + token)
    render(<Home />)
    expect(location.hash).toBe('')
    expect(document.body.textContent).not.toContain(token)
    expect(screen.queryByText('Confirmar mi ingreso')).toBeNull()
    return api.onAuthStateChange.mock.calls[0][0]
  }
  async function completeInvitation() {
    const notify = openInvitation()
    act(() => notify('INITIAL_SESSION', null))
    const modal = within(await screen.findByRole('dialog', { name: 'Confirmar mi ingreso' }))
    expect(confirmInvitation).not.toHaveBeenCalled()
    fireEvent.change(modal.getByLabelText(/^Nueva contraseña/), { target: { value: password } })
    fireEvent.change(modal.getByLabelText(/Repetir contraseña/), { target: { value: password } })
    return modal
  }

  it('espera la sesión inicial y una contraseña repetida antes de confirmar, sin iniciar sesión', async () => {
    vi.mocked(confirmInvitation).mockResolvedValueOnce()
    const modal = await completeInvitation()
    const confirm = modal.getByRole('button', { name: 'Confirmar mi ingreso' })
    fireEvent.change(modal.getByLabelText(/Repetir contraseña/), {
      target: { value: password + '0' },
    })
    fireEvent.click(confirm)
    expect(modal.getByRole('alert').textContent).toMatch(/no coinciden/)
    expect(confirmInvitation).not.toHaveBeenCalled()
    fireEvent.change(modal.getByLabelText(/Repetir contraseña/), { target: { value: password } })
    fireEvent.click(confirm)
    await modal.findByRole('heading', { name: 'Ingreso confirmado' })
    expect(modal.getByText('Ya puede ingresar con su correo y contraseña.')).toBeDefined()
    expect(confirmInvitation).toHaveBeenCalledExactlyOnceWith(token, password)
    expect(getPrivate).not.toHaveBeenCalled()
    expect(api.signInWithPassword).not.toHaveBeenCalled()
    fireEvent.click(modal.getByRole('button', { name: 'Ingresar' }))
    expect(modal.getByRole('heading', { name: 'Ingresar a mi cuenta' })).toBeDefined()
    expect((modal.getByLabelText(/^Contraseña/) as HTMLInputElement).value).toBe('')
  })

  it('permite corregir una contraseña de más de 72 bytes antes de usar el enlace', async () => {
    const modal = await completeInvitation()
    const submit = modal.getByRole('button', { name: 'Confirmar mi ingreso' })
    for (const field of [/^Nueva contraseña/, /Repetir contraseña/]) {
      fireEvent.change(modal.getByLabelText(field), { target: { value: 'ñ'.repeat(37) } })
    }
    fireEvent.click(submit)
    expect(modal.getByRole('alert').textContent).toMatch(/72 bytes/)
    expect(confirmInvitation).not.toHaveBeenCalled()
    for (const field of [/^Nueva contraseña/, /Repetir contraseña/]) {
      fireEvent.change(modal.getByLabelText(field), { target: { value: 'ñ'.repeat(36) } })
    }
    fireEvent.click(submit)
    await modal.findByRole('heading', { name: 'Ingreso confirmado' })
    expect(confirmInvitation).toHaveBeenCalledExactlyOnceWith(token, 'ñ'.repeat(36))
  })

  it('mantiene la sesión activa y pide volver a abrir la invitación tras salir', () => {
    const notify = openInvitation()
    act(() => notify('INITIAL_SESSION', { user: { id: 'otra-persona' } }))
    expect(screen.getByRole('alert').textContent).toMatch(/Cierre sesión/)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(confirmInvitation).not.toHaveBeenCalled()
  })

  it('no consume la invitación si apareció una sesión en otra pestaña', async () => {
    const modal = await completeInvitation()
    api.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'otra-persona' } } },
      error: null,
    })
    fireEvent.click(modal.getByRole('button', { name: 'Confirmar mi ingreso' }))
    expect((await modal.findByRole('alert')).textContent).toMatch(/Cierre sesión/)
    expect(confirmInvitation).not.toHaveBeenCalled()
  })

  it('retira un enlace mal formado de la dirección y descarta el código', () => {
    window.history.replaceState(null, '', '/#activar=incompleto')
    render(<Home />)
    expect(location.hash).toBe('')
    expect(screen.getByRole('alert').textContent).toMatch(/enlace de invitación está incompleto/)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(confirmInvitation).not.toHaveBeenCalled()
  })

  it('muestra el error de una invitación caducada y evita volver a enviarla', async () => {
    vi.mocked(confirmInvitation).mockRejectedValueOnce(new Error('La invitación ya venció.'))
    const modal = await completeInvitation()
    fireEvent.click(modal.getByRole('button', { name: 'Confirmar mi ingreso' }))
    expect((await modal.findByRole('alert')).textContent).toMatch(/ya venció/)
    expect(modal.queryByRole('button', { name: 'Confirmar mi ingreso' })).toBeNull()
    expect(confirmInvitation).toHaveBeenCalledOnce()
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
