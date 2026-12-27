// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import Portal from '../components/Portal'
import { getNews } from '../lib/news'
import { getPrivate, startDatabase } from '../lib/database'
import {
  confirmInvitation,
  finishActivation,
  closeActivation,
  requiresInitialKey,
  type Invitation,
} from '../lib/activation'
import { pesos, planTotal } from '../lib/finance'
import type { PortalData } from '../lib/portal'
import { Auth } from '../components/Auth'

const rawQuery = vi.hoisted(() => vi.fn())
const api = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  mfa: { getAuthenticatorAssuranceLevel: vi.fn() },
  getSession: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  exchangeCodeForSession: vi.fn(),
}))
vi.mock('../components/AdminMfa', () => ({
  AdminMfa: ({ onVerified }: { onVerified: () => void }) => (
    <button onClick={onVerified}>Verificar código temporal</button>
  ),
}))
vi.mock('../components/Admin', () => ({
  Admin: () => <div>Acciones administrativas</div>,
}))
vi.mock('../lib/activation', () => ({
  confirmInvitation: vi.fn(),
  finishActivation: vi.fn(),
  closeActivation: vi.fn(),
  requiresInitialKey: vi.fn(),
}))
vi.mock('../lib/database', () => ({
  db: { auth: api, from: rawQuery },
  startDatabase: vi.fn(),
  getPrivate: vi.fn(),
  writeAdmin: vi.fn(),
}))
vi.mock('../lib/news', () => ({ getNews: vi.fn() }))

const terms = { initial: 1300, installment: 210, installments: 3 }
const owner = {
  profiles: [
    { name: 'Titular privado', email: 'titular@example.invalid', is_admin: false, id: 'a' },
  ],
  lots: [
    { code: 'PRIV-01', owner_id: 'a', id: '1', ownership_version: 1 },
    { code: 'PRIV-02', owner_id: 'a', id: '2', ownership_version: 1 },
  ],
  payments: [
    {
      amount: 130,
      reference: 'ABONO-INTERNO',
      lot_id: '1',
      id: 'p1',
      status: 'confirmed',
      paid_on: '2026-03-15',
    },
  ],
  terms,
} satisfies Omit<PortalData, 'updates'>
const bulletin = {
  id: 'interno',
  title: 'Comunicado privado',
  body: 'Contenido exclusivo de los propietarios',
  stage: 2,
  created_at: '2026-03-16T13:00:00Z',
}

function expectPublicOnly() {
  const text = document.body.textContent
  expect(text).not.toMatch(
    /\$\s*\d|\bCOP\b|cuotas?|saldo por pagar|mis pagos|plan de pagos|historial de pagos|antes de pagar/i,
  )
  expect(text).not.toMatch(
    /estado del proyecto|etapa actual|etapa inicial|comunicados?|aviso de pago|canales autorizados/i,
  )
  expect(text).not.toMatch(
    /cuenta de ejemplo|historial de ejemplo|datos ficticios|salir del ejemplo|\bdemo\b/i,
  )
  expect(text).not.toMatch(/Titular privado|PRIV-0|ABONO-INTERNO|titular@example.invalid/)
  expect(text).not.toContain(bulletin.title)
  expect(text).not.toContain(bulletin.body)
  expect(document.querySelector('.shell, .notice, .sample, .milestones')).toBeNull()
}

function expectNoQueries() {
  expect(getNews).not.toHaveBeenCalled()
  // getPrivate reúne el perfil, las condiciones del plan, los lotes y los pagos.
  expect(getPrivate).not.toHaveBeenCalled()
  expect(rawQuery).not.toHaveBeenCalled()
  expect(api.mfa.getAuthenticatorAssuranceLevel).not.toHaveBeenCalled()
}

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  window.scrollTo = vi.fn()
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  vi.mocked(requiresInitialKey).mockResolvedValue(false)
  vi.mocked(finishActivation).mockResolvedValue(undefined)
  vi.mocked(closeActivation).mockResolvedValue(undefined)
  api.getSession.mockResolvedValue({ data: { session: null }, error: null })
  api.signOut.mockResolvedValue({ error: null })
  vi.mocked(getNews).mockResolvedValue([bulletin])
  vi.mocked(getPrivate).mockResolvedValue(owner)
  api.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})
describe('Portal de La Castellana', () => {
  it('la portada ofrece los dos PDF públicos y permite ingresar sin cargar información privada', async () => {
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', null))
    expect(screen.getByRole('heading', { name: 'La Castellana', level: 1 })).toBeDefined()
    const links = Array.from(document.querySelectorAll('a[href$=".pdf"]'), (a) =>
      a.getAttribute('href'),
    )
    expect(new Set(links)).toEqual(
      new Set(['/documentos/la-castellana.pdf', '/documentos/cravo-sur.pdf']),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Portal de propietarios' }))
    await screen.findByRole('dialog', { name: 'Ingresar a mi cuenta' })
    expectPublicOnly()
    expectNoQueries()
  })

  it('el menú de la portada solo enlaza secciones públicas y permite salir con Escape', () => {
    render(<Portal />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }))
    const close = screen.getByRole('button', { name: 'Cerrar menú', expanded: true })
    const menu = screen.getByRole('navigation', { name: 'Navegación del sitio' })
    expect(close.getAttribute('aria-controls')).toBe(menu.id)
    expect(
      within(menu)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['#inicio', '#la-castellana', '#ubicacion', '/nosotros/', '/contacto/'])
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Abrir menú', expanded: false })).toBe(
      document.activeElement,
    )
    expectPublicOnly()
    expectNoQueries()
  })

  it('abre el visor local solo al pedirlo y lo descarga al cerrar sin consultar el portal', () => {
    render(<Portal />)
    const href = screen.getByRole('link', { name: 'Recorrido en 3D' }).getAttribute('href')
    expect(href).toBe('#recorrido-3d')
    const section = document.getElementById('recorrido-3d')!
    const viewer = () => section.querySelector('iframe')
    expect(viewer()).toBeNull()
    for (const [name, query] of [
      ['Explorar en 3D', ''],
      ['Buscar lote', '?buscar=1'],
      ['Recorrer etapa 1', '?etapa=1'],
      ['Recorrer etapa 2', '?etapa=2'],
    ]) {
      fireEvent.click(within(section).getByRole('link', { name }))
      expect(viewer()?.getAttribute('src')).toBe('/recorrido-castellana/index.html' + query)
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar recorrido en 3D' }))
      expect(viewer()).toBeNull()
    }
    expectPublicOnly()
    expectNoQueries()
  })

  it('cambia las imágenes y recorre el plano completo sin solicitar datos de cuenta', () => {
    render(<Portal />)
    for (const title of ['El regreso a casa', 'Cravo Sur Energía', 'La Castellana']) {
      fireEvent.click(screen.getByRole('button', { name: 'Imagen siguiente' }))
      expect(screen.getByRole('heading', { name: title, level: 1 })).toBeDefined()
      expectPublicOnly()
    }
    fireEvent.click(screen.getByRole('button', { name: 'Recorrer el plano' }))
    const tour = screen.getByRole('dialog', { name: 'Recorrido por La Castellana' })
    const guide = within(tour)
    expect(guide.getByRole('heading', { name: 'Vista general' })).toBeDefined()
    fireEvent.click(guide.getByRole('button', { name: 'Comenzar' }))
    for (const title of ['Glorieta occidental', 'Corredor central', 'Glorieta oriental']) {
      expect(guide.getByRole('heading', { name: title })).toBeDefined()
      expectPublicOnly()
      fireEvent.keyDown(tour, { key: 'ArrowRight' })
    }
    expect(guide.getByRole('heading', { name: 'Vista general' })).toBeDefined()
    fireEvent.click(guide.getByRole('button', { name: 'Cerrar recorrido' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expectNoQueries()
  })

  it.each([
    '',
    '#inicio',
    '#recorrido-3d',
    '#inversion',
    '#proyecto',
    '#ayuda',
    '#documentos',
    '#resumen',
    '#cuenta',
    '#administracion',
    '#registro',
    '#ingresar',
  ])('sin sesión, /%s no muestra ni solicita información del portal', async (hash) => {
    window.history.replaceState(null, '', '/' + hash)
    render(<Portal />)
    expectPublicOnly()
    expectNoQueries()
    const notify = api.onAuthStateChange.mock.calls[0][0]
    await act(async () => notify('INITIAL_SESSION', null))
    if (['#cuenta', '#administracion', '#registro', '#ingresar'].includes(hash)) {
      await screen.findByRole('dialog', { name: 'Ingresar a mi cuenta' })
    }
    expectPublicOnly()
    expectNoQueries()
  })

  it('si ya existe sesión, la portada espera a que el propietario decida volver a su portal', async () => {
    window.history.replaceState(null, '', '/#inicio')
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    await act(async () => notify('INITIAL_SESSION', { user: { id: 'a' } }))
    expectPublicOnly()
    expectNoQueries()
    fireEvent.click(screen.getByRole('button', { name: 'Volver a mi portal' }))
    await screen.findByText('Hola, Titular')
    expect(location.hash).toBe('#resumen')
    expect(getPrivate).toHaveBeenCalledOnce()
    expect(getNews).toHaveBeenCalledOnce()
  })

  it('al acreditar la sesión usa las condiciones privadas y separa los pagos por lote', async () => {
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', null))
    expectNoQueries()
    act(() => notify('SIGNED_IN', { user: { id: 'a' } }))
    await screen.findByText('Hola, Titular')
    expect(getPrivate).toHaveBeenCalledOnce()
    expect(getNews).toHaveBeenCalledOnce()
    expect(screen.getByText('Lote PRIV-01')).toBeDefined()
    expect(screen.getByText('Etapa actual')).toBeDefined()
    expect(screen.getByText(bulletin.title)).toBeDefined()
    const balance = planTotal(terms) - owner.payments[0].amount
    expect(document.body.textContent).toContain(pesos(balance))
    fireEvent.click(screen.getByText('Ver mis pagos'))
    expect(screen.getByText('ABONO-INTERNO')).toBeDefined()
    expect(document.body.textContent).toContain(pesos(terms.initial))
    expect(document.body.textContent).toContain(pesos(terms.installment))
    fireEvent.click(screen.getByText('Ver detalle de cuotas'))
    expect(screen.getByText('Cuota 3')).toBeDefined()
    expect(screen.queryByText('Cuota 4')).toBeNull()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } })
    expect(screen.queryByText('ABONO-INTERNO')).toBeNull()
    expect(screen.getByText('Lote PRIV-02')).toBeDefined()
    expect(screen.queryByText('Administración')).toBeNull()
    act(() => notify('SIGNED_OUT', null))
    expect(location.hash).toBe('#inicio')
    expectPublicOnly()
  })

  it('al volver al portal retira el lote desvinculado y pide elegir otro antes de mostrar su saldo', async () => {
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', { user: { id: 'a' } }))
    fireEvent.click(await screen.findByText('Ver mis pagos'))
    expect(screen.getByText('ABONO-INTERNO')).toBeDefined()
    expect(getPrivate).toHaveBeenCalledOnce()
    vi.mocked(getPrivate).mockResolvedValue({
      ...owner,
      lots: [owner.lots[1]],
      payments: [{ ...owner.payments[0], lot_id: '2', reference: 'ABONO-SEGUNDO' }],
    })
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(getPrivate).toHaveBeenCalledTimes(2)
    expect(getNews).toHaveBeenCalledOnce()
    expect(screen.getByText(/ya no está vinculado a su cuenta/)).toBeDefined()
    expect(document.body.textContent).not.toMatch(
      /PRIV-01|ABONO-INTERNO|ABONO-SEGUNDO|Saldo por pagar/,
    )
    const select = screen.getByRole('combobox') as HTMLSelectElement
    expect(select.value).toBe('')
    fireEvent.change(select, { target: { value: '2' } })
    expect(screen.getByText('Lote PRIV-02')).toBeDefined()
    expect(screen.getByText('ABONO-SEGUNDO')).toBeDefined()
    expect(screen.queryByText(/ya no está vinculado/)).toBeNull()
  })

  it('el comprador ve fecha, valor y estado del abono anterior sin la referencia bancaria', async () => {
    window.history.replaceState(null, '', '/#inversion')
    vi.mocked(getPrivate).mockResolvedValueOnce({
      ...owner,
      payments: [{ ...owner.payments[0], reference: null }],
    })
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', { user: { id: 'a' } }))
    const cell = await screen.findByText('Referencia reservada')
    const row = cell.closest('tr')!
    expect(row.cells[0].textContent).toBe('15 de marzo de 2026')
    expect(row.cells[2].textContent).toBe(pesos(130))
    expect(row.cells[3].textContent).toBe('Confirmado')
    expect(screen.getByText(/se actualizan manualmente|carga los abonos manualmente/)).toBeDefined()
    expect(document.body.textContent).not.toContain('ABONO-INTERNO')
  })

  it('la actualización manual retira el último lote y sus abonos sin duplicar la lectura al volver al foco', async () => {
    window.history.replaceState(null, '', '/#inversion')
    vi.mocked(getPrivate).mockResolvedValueOnce({ ...owner, lots: [owner.lots[0]] })
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', { user: { id: 'a' } }))
    await screen.findByText('ABONO-INTERNO')
    let resolve!: (data: Awaited<ReturnType<typeof getPrivate>>) => void
    vi.mocked(getPrivate).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar información' }))
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
      resolve({ ...owner, lots: [], payments: [] })
    })
    expect(getPrivate).toHaveBeenCalledTimes(2)
    expect(screen.getByText(/ya no está vinculado/)).toBeDefined()
    expect(document.body.textContent).not.toMatch(/PRIV-01|ABONO-INTERNO|Saldo por pagar/)
    expect(screen.queryByRole('button', { name: 'Imprimir estado de cuenta' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Mi cuenta' }))
    expect(document.body.textContent).not.toContain('PRIV-01')
    expect(screen.getByText(/No tiene lotes vinculados actualmente/)).toBeDefined()
  })

  it('revalida periódicamente solo en una pestaña visible y deja de hacerlo al salir', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', { user: { id: 'a' } }))
    await screen.findByText('Lote PRIV-01')
    expect(getPrivate).toHaveBeenCalledOnce()
    visibility.mockReturnValue('hidden')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(getPrivate).toHaveBeenCalledOnce()
    visibility.mockReturnValue('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(getPrivate).toHaveBeenCalledTimes(2)
    vi.mocked(getPrivate).mockResolvedValue({ ...owner, lots: [], payments: [] })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(getPrivate).toHaveBeenCalledTimes(3)
    expect(screen.queryByText('Lote PRIV-01')).toBeNull()
    expect(screen.getByText(/ya no está vinculado/)).toBeDefined()
    expect(screen.queryByRole('combobox')).toBeNull()
    act(() => notify('SIGNED_OUT', null))
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(getPrivate).toHaveBeenCalledTimes(3)
    expectPublicOnly()
  })

  it('oculta la información si falla la comprobación y conserva la selección al reintentar', async () => {
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', { user: { id: 'a' } }))
    fireEvent.change(await screen.findByRole('combobox'), { target: { value: '2' } })
    expect(screen.getByText('Lote PRIV-02')).toBeDefined()
    vi.mocked(getPrivate).mockRejectedValueOnce(new Error('Sin conexión'))
    window.dispatchEvent(new Event('focus'))
    expect((await screen.findByRole('alert')).textContent).toMatch(/No se pudo verificar/)
    expect(document.body.textContent).not.toMatch(
      /PRIV-0|Saldo por pagar|Titular privado|Comunicado privado/,
    )
    fireEvent.click(screen.getByText('Reintentar'))
    await screen.findByText('Lote PRIV-02')
    expect(screen.queryByText('Lote PRIV-01')).toBeNull()
  })

  it('en Ayuda se encuentra cómo solicitar el cambio sin entregar la cuenta del titular', async () => {
    window.history.replaceState(null, '', '/#ayuda')
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', { user: { id: 'a' } }))
    const search = await screen.findByRole('searchbox')
    fireEvent.change(search, { target: { value: 'cambio de propietario' } })
    const question = screen.getByText('¿Cómo solicito un cambio de titular del lote?')
    fireEvent.click(question)
    const answer = question.closest('details')?.textContent
    expect(answer).toContain('Comuníquese con la administración')
    expect(answer).toContain('Cada titular debe usar su propia cuenta')
    expect(answer).toContain('No comparta su contraseña')
    fireEvent.change(search, { target: { value: 'abonos anteriores' } })
    const history = screen.getByText(/El historial de pagos se conserva con el lote/).textContent
    expect(history).toContain('las fechas, los valores y el estado de los abonos anteriores')
    expect(history).toContain('Las referencias bancarias del titular anterior permanecen privadas')
    fireEvent.change(search, { target: { value: 'banco' } })
    const manual = screen.getByText(/registra los abonos manualmente/).textContent
    expect(manual).toContain('el pago puede tardar')
    expect(manual).toContain('la fecha del abono en el banco')
  })

  it('al cerrar sesión desaparecen los comunicados y no se recuperan con el historial', async () => {
    window.history.replaceState(null, '', '/#proyecto')
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', { user: { id: 'a' } }))
    await screen.findByText(bulletin.body)
    expect(screen.getByText(bulletin.title)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    await waitFor(() => expect(location.hash).toBe('#inicio'))
    expect(api.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expectPublicOnly()
    vi.clearAllMocks()
    window.history.replaceState(null, '', '/#proyecto')
    fireEvent.popState(window)
    expectPublicOnly()
    expectNoQueries()
  })

  it('ignora la respuesta de comunicados si llega después de cerrar la sesión', async () => {
    let deliver!: (updates: (typeof bulletin)[]) => void
    vi.mocked(getNews).mockReturnValueOnce(
      new Promise((resolve) => {
        deliver = resolve
      }),
    )
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', { user: { id: 'a' } }))
    await screen.findByText('Hola, Titular')
    expect(getNews).toHaveBeenCalledOnce()
    act(() => notify('SIGNED_OUT', null))
    await act(async () => deliver([bulletin]))
    expectPublicOnly()
  })

  it('no presenta información financiera ni comunicados si faltan las condiciones de la cuenta', async () => {
    vi.mocked(getPrivate).mockResolvedValueOnce({ ...owner, terms: null })
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', { user: { id: 'a' } }))
    await screen.findByText(/No se pudo verificar la cuenta/)
    expect(screen.queryByText('Estado del proyecto')).toBeNull()
    expect(screen.queryByText(bulletin.title)).toBeNull()
    expect(document.body.textContent).not.toMatch(/\$\s*\d|PRIV-01|ABONO-INTERNO/)
  })

  it('el antiguo enlace de registro abre el ingreso y explica quién crea las cuentas', async () => {
    window.history.replaceState(null, '', '/#registro')
    render(<Portal />)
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
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    window.history.replaceState(null, '', '/#administracion')
    vi.mocked(getPrivate).mockResolvedValue({
      profiles: [{ name: 'Operador', email: 'admin@example.invalid', is_admin: true, id: 'admin' }],
      lots: [],
      payments: [],
      terms,
    })
    const first = { data: { currentLevel: 'aal1' }, error: null }
    const second = { data: { currentLevel: 'aal2' }, error: null }
    api.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue(first)
    const session = { user: { id: 'admin' } }
    render(<Portal />)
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
    const previousCalls = vi.mocked(getPrivate).mock.calls.length
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(getPrivate).toHaveBeenCalledTimes(previousCalls)
    expect(screen.getByText('Acciones administrativas')).toBeDefined()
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
    render(<Portal />)
    expect(location.hash).toBe('')
    expect(document.body.textContent).not.toContain(token)
    expect(screen.queryByText('Confirmar mi ingreso')).toBeNull()
    return api.onAuthStateChange.mock.calls[0][0]
  }
  const initialKey = 'ABCD-EFGH-JKLM-NPQR-STUV'
  const isolated = {} as Invitation['client']
  it('retira la sesión de invitación estándar y la conserva solo para el formulario aislado', async () => {
    window.history.replaceState(
      null,
      '',
      '/#access_token=sesion-prueba&refresh_token=renovar-prueba&type=invite',
    )
    vi.mocked(confirmInvitation).mockResolvedValueOnce({
      client: isolated,
      email: 'nuevo@example.invalid',
      needsKey: true,
    })
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    expect(location.hash).toBe('')
    act(() => notify('INITIAL_SESSION', null))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar mi correo' }))
    await screen.findByLabelText(/^Clave inicial/)
    expect(confirmInvitation).toHaveBeenCalledExactlyOnceWith({
      access_token: 'sesion-prueba',
      refresh_token: 'renovar-prueba',
    })
    expectNoQueries()
  })
  async function inviteDialog() {
    const notify = openInvitation()
    act(() => notify('INITIAL_SESSION', null))
    const modal = within(await screen.findByRole('dialog', { name: 'Confirmar mi ingreso' }))
    expect(confirmInvitation).not.toHaveBeenCalled()
    expect(modal.queryByLabelText(/^Nueva contraseña/)).toBeNull()
    return modal
  }
  async function completeInvitation(needsKey = true) {
    vi.mocked(confirmInvitation).mockResolvedValueOnce({
      client: isolated,
      needsKey,
      email: 'nuevo@example.invalid',
    })
    const modal = await inviteDialog()
    fireEvent.click(modal.getByRole('button', { name: 'Confirmar mi correo' }))
    await modal.findByText(/Correo confirmado/)
    expect(confirmInvitation).toHaveBeenCalledExactlyOnceWith(token)
    if (needsKey)
      fireEvent.change(modal.getByLabelText(/^Clave inicial/), { target: { value: initialKey } })
    else expect(modal.queryByLabelText(/^Clave inicial/)).toBeNull()
    fireEvent.change(modal.getByLabelText(/^Nueva contraseña/), { target: { value: password } })
    fireEvent.change(modal.getByLabelText(/Repetir contraseña/), { target: { value: password } })
    return modal
  }

  it('exige confirmar correo, clave inicial y contraseña repetida antes de ingresar', async () => {
    const modal = await completeInvitation()
    const confirm = modal.getByRole('button', { name: 'Guardar contraseña' })
    fireEvent.change(modal.getByLabelText(/Repetir contraseña/), {
      target: { value: password + '0' },
    })
    fireEvent.click(confirm)
    expect(modal.getByRole('alert').textContent).toMatch(/no coinciden/)
    expect(finishActivation).not.toHaveBeenCalled()
    fireEvent.change(modal.getByLabelText(/Repetir contraseña/), { target: { value: password } })
    fireEvent.click(confirm)
    await modal.findByRole('heading', { name: 'Ingreso confirmado' }, { timeout: 3000 })
    expect(modal.getByText('Ya puede ingresar con su correo y contraseña.')).toBeDefined()
    expect(finishActivation).toHaveBeenCalledExactlyOnceWith(isolated, password, initialKey)
    expect(closeActivation).toHaveBeenCalledExactlyOnceWith(isolated)
    expectNoQueries()
    expect(api.signInWithPassword).not.toHaveBeenCalled()
    fireEvent.click(modal.getByRole('button', { name: 'Ingresar' }))
    expect(modal.getByRole('heading', { name: 'Ingresar a mi cuenta' })).toBeDefined()
    expect((modal.getByLabelText(/^Contraseña/) as HTMLInputElement).value).toBe('')
  })

  it('permite corregir una clave errónea sin volver a consumir el enlace y cierra al salir', async () => {
    const modal = await completeInvitation()
    vi.mocked(finishActivation).mockRejectedValueOnce(new Error('Revise su clave inicial.'))
    fireEvent.click(modal.getByRole('button', { name: 'Guardar contraseña' }))
    expect((await modal.findByRole('alert')).textContent).toContain('Revise su clave')
    expect(modal.getByLabelText(/^Clave inicial/)).toBeDefined()
    expect(confirmInvitation).toHaveBeenCalledOnce()
    expectNoQueries()
    fireEvent.click(modal.getByRole('button', { name: 'Cerrar' }))
    expect(closeActivation).toHaveBeenCalledExactlyOnceWith(isolated)
  })

  it('permite corregir una contraseña de más de 72 bytes en la invitación administrativa', async () => {
    const modal = await completeInvitation(false)
    const submit = modal.getByRole('button', { name: 'Guardar contraseña' })
    for (const field of [/^Nueva contraseña/, /Repetir contraseña/]) {
      fireEvent.change(modal.getByLabelText(field), { target: { value: 'ñ'.repeat(37) } })
    }
    fireEvent.click(submit)
    expect(modal.getByRole('alert').textContent).toMatch(/72 bytes/)
    expect(finishActivation).not.toHaveBeenCalled()
    for (const field of [/^Nueva contraseña/, /Repetir contraseña/]) {
      fireEvent.change(modal.getByLabelText(field), { target: { value: 'ñ'.repeat(36) } })
    }
    fireEvent.click(submit)
    await modal.findByRole('heading', { name: 'Ingreso confirmado' }, { timeout: 3000 })
    expect(finishActivation).toHaveBeenCalledExactlyOnceWith(isolated, 'ñ'.repeat(36), null)
  })

  it.each(['INITIAL_SESSION', 'PASSWORD_RECOVERY', 'SIGNED_IN'])(
    'una sesión %s pendiente exige clave antes de consultar el portal',
    async (event) => {
      vi.mocked(requiresInitialKey).mockResolvedValueOnce(true)
      render(<Portal />)
      const notify = api.onAuthStateChange.mock.calls[0][0]
      act(() => notify(event, { user: { id: 'a' } }))
      const modal = within(await screen.findByRole('dialog', { name: 'Cambiar clave inicial' }))
      expect(modal.getByLabelText(/^Clave inicial/)).toBeDefined()
      expectNoQueries()
      fireEvent.click(modal.getByRole('button', { name: 'Cerrar' }))
      expect(api.signOut).toHaveBeenCalledWith({ scope: 'local' })
      expectNoQueries()
    },
  )

  it('si falla la comprobación de activación no monta el portal privado', async () => {
    vi.mocked(requiresInitialKey).mockRejectedValueOnce(new Error('sin conexión'))
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', { user: { id: 'a' } }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/verificar la activación/)
    expectNoQueries()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await screen.findByText('Hola, Titular')
  })

  it('mantiene la sesión activa y pide volver a abrir la invitación tras salir', () => {
    const notify = openInvitation()
    act(() => notify('INITIAL_SESSION', { user: { id: 'otra-persona' } }))
    expect(screen.getByRole('alert').textContent).toMatch(/Cierre sesión/)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(confirmInvitation).not.toHaveBeenCalled()
  })

  it('no consume la invitación si apareció una sesión en otra pestaña', async () => {
    const modal = await inviteDialog()
    api.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'otra-persona' } } },
      error: null,
    })
    fireEvent.click(modal.getByRole('button', { name: 'Confirmar mi correo' }))
    expect((await modal.findByRole('alert')).textContent).toMatch(/Cierre sesión/)
    expect(confirmInvitation).not.toHaveBeenCalled()
  })

  it('retira un enlace mal formado de la dirección y descarta el código', () => {
    window.history.replaceState(null, '', '/#activar=incompleto')
    render(<Portal />)
    expect(location.hash).toBe('')
    expect(screen.getByRole('alert').textContent).toMatch(/enlace de invitación está incompleto/)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(confirmInvitation).not.toHaveBeenCalled()
  })

  it('muestra el error de una invitación caducada y evita volver a enviarla', async () => {
    vi.mocked(confirmInvitation).mockRejectedValueOnce(new Error('La invitación ya venció.'))
    const modal = await inviteDialog()
    fireEvent.click(modal.getByRole('button', { name: 'Confirmar mi correo' }))
    expect((await modal.findByRole('alert')).textContent).toMatch(/ya venció/)
    expect(modal.queryByRole('button', { name: 'Confirmar mi correo' })).toBeNull()
    expect(confirmInvitation).toHaveBeenCalledOnce()
  })
  it('registra la recuperación al iniciar el cliente y mantiene el diálogo al restaurar la sesión', async () => {
    window.history.replaceState(null, '', '/?code=ejemplo')
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    expect(startDatabase).toHaveBeenCalledBefore(api.onAuthStateChange)
    const session = { user: { id: 'a' } }
    await act(async () => {
      notify('PASSWORD_RECOVERY', session)
      notify('INITIAL_SESSION', session)
    })
    await screen.findByRole('dialog', { name: 'Nueva contraseña' })
    expect(screen.getByRole('button', { name: 'Guardar contraseña' })).toBeDefined()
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
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', null))
    expect(screen.getByText(/mismo navegador/)).toBeDefined()
    expect(location.search).toBe('')
  })
  it('retira el error de enlace usado y deja iniciar otra recuperación', async () => {
    window.history.replaceState(
      null,
      '',
      '/#error=access_denied&error_code=otp_expired&error_description=ejemplo',
    )
    render(<Portal />)
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toMatch(/venció o ya se utilizó/)
    expect(location.hash).toBe('')
    fireEvent.click(within(alert).getByRole('button', { name: 'Recuperar contraseña' }))
    await screen.findByRole('dialog', { name: 'Recuperar contraseña' })
    expect(api.resetPasswordForEmail).not.toHaveBeenCalled()
    expectNoQueries()
  })
  it('solo canjea el código del retorno PKCE y nunca abre una dirección pegada', async () => {
    window.history.replaceState(null, '', '/#recuperar')
    render(<Portal />)
    const notify = api.onAuthStateChange.mock.calls[0][0]
    act(() => notify('INITIAL_SESSION', null))
    const modal = within(await screen.findByRole('dialog', { name: 'Recuperar contraseña' }))
    api.resetPasswordForEmail.mockResolvedValueOnce({ error: null })
    fireEvent.change(modal.getByLabelText(/Correo electrónico/), {
      target: { value: 'cuenta@example.invalid' },
    })
    fireEvent.click(modal.getByText('Enviar enlace'))
    fireEvent.click(await modal.findByText('El enlace no abrió el portal'))
    const field = modal.getByLabelText('Dirección de retorno o código') as HTMLInputElement
    const next = modal.getByRole('button', { name: 'Continuar recuperación' })
    const code = 'a8b56c10-549e-4063-943c-8bbf3b7ec6a1'
    for (const value of [
      'http://localhost:3000/#error=access_denied&error_code=otp_expired',
      'https://example.invalid/?code=' + code,
      'http://localhost:3000/?code=' + code + '&code=' + code,
      'http://localhost:3000/#access_token=ejemplo&type=invite',
      'https://www.cravosurenergia.com/#activar=' + token,
    ]) {
      fireEvent.change(field, { target: { value } })
      fireEvent.click(next)
      expect(field.value).toBe('')
      expect(modal.getByRole('alert')).toBeDefined()
    }
    expect(api.exchangeCodeForSession).not.toHaveBeenCalled()
    api.exchangeCodeForSession.mockResolvedValueOnce({ error: { code: 'missing_verifier' } })
    fireEvent.change(field, { target: { value: 'http://localhost:3000/?code=' + code } })
    fireEvent.click(next)
    await modal.findByText(/No se pudo validar el código/)
    expect(api.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith(code)
    expect(location.hash).toBe('#recuperar')
    expectNoQueries()
    api.exchangeCodeForSession.mockImplementationOnce(async () => {
      const session = { user: { id: 'a' } }
      notify('PASSWORD_RECOVERY', session)
      return { data: { session }, error: null }
    })
    fireEvent.change(field, { target: { value: 'http://localhost:3000/?code=' + code } })
    fireEvent.click(next)
    await screen.findByRole('dialog', { name: 'Nueva contraseña' })
    expect(location.href).not.toContain(code)
  })
})
