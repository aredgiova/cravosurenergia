// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import AboutPage from '../app/nosotros/page'
import ContactPage from '../app/contacto/page'

const settings = vi.hoisted(() => ({
  configured: true,
  supabaseUrl: 'https://example.invalid',
  supabaseKey: 'publishable-test-only',
}))
vi.mock('../utils/supabase/config', () => settings)
const send = vi.fn<typeof fetch>()
const email = 'contacto@cravosurenergia.com'
const message = 'Quisiera información para un proyecto en Yopal.'

beforeEach(() => {
  settings.configured = true
  vi.stubGlobal('fetch', send.mockReset())
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function openContact(tema?: string | string[]) {
  render(await ContactPage({ searchParams: Promise.resolve({ tema }) }))
  return screen.getByRole<HTMLSelectElement>('combobox', { name: /Tema de la consulta/ })
}

function fillForm() {
  const name = screen.getByRole<HTMLInputElement>('textbox', { name: 'Nombre y apellido' })
  const address = screen.getByRole<HTMLInputElement>('textbox', { name: 'Correo electrónico' })
  const text = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Mensaje' })
  const consent = screen.getByRole<HTMLInputElement>('checkbox', { name: /Autorizo a Cravo Sur/ })
  fireEvent.change(name, { target: { value: '  Luz Pérez  ' } })
  fireEvent.change(address, { target: { value: 'LUZ@example.invalid' } })
  fireEvent.change(text, { target: { value: message } })
  fireEvent.click(consent)
  return { name, address, text, consent, form: name.form! }
}

function expectNav(current: string) {
  const menu = within(screen.getByRole('navigation', { name: 'Navegación del sitio' }))
  expect(menu.getByRole('link', { name: current, current: 'page' })).toBeDefined()
  expect(menu.getByRole('link', { name: 'Nosotros' }).getAttribute('href')).toBe('/nosotros/')
  expect(menu.getByRole('link', { name: 'Contacto' }).getAttribute('href')).toBe('/contacto/')
  expect(screen.getByRole('link', { name: 'Portal de propietarios' }).getAttribute('href')).toBe(
    '/#ingresar',
  )
}

describe('Nosotros', () => {
  it('enlaza los cuatro servicios con el tema correcto del formulario y presenta el origen de la empresa', () => {
    render(<AboutPage />)
    expectNav('Nosotros')
    expect(screen.getByRole('heading', { name: 'Cravo Sur Energía', level: 1 })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Hablemos de su proyecto' }).getAttribute('href')).toBe(
      '/contacto/',
    )
    expect(screen.getByRole('link', { name: 'Conocer La Castellana' }).getAttribute('href')).toBe(
      '/#la-castellana',
    )
    const services = {
      solar: 'energía solar',
      baja: 'redes de baja tensión',
      media: 'redes de media tensión',
      alumbrado: 'alumbrado vial',
    }
    for (const [key, label] of Object.entries(services)) {
      const link = screen.getByRole('link', { name: 'Consultar sobre ' + label })
      expect(link.getAttribute('href')).toBe('/contacto/?tema=' + key)
    }
    expect(send).not.toHaveBeenCalled()
  })
})

describe('Contacto', () => {
  it('ofrece el correo público y abre el aviso sin enviar ni marcar la autorización', async () => {
    await openContact()
    expectNav('Contacto')
    expect(screen.getByText(email)).toBeDefined()
    const consent = screen.getByRole<HTMLInputElement>('checkbox')
    expect(consent.required).toBe(true)
    expect(consent.checked).toBe(false)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Aviso de privacidad' }))
    const notice = within(screen.getByRole('dialog', { name: 'Aviso de privacidad' }))
    expect(notice.getByText(/CRAVO SUR ENERGIA S.A.S/)).toBeDefined()
    expect(notice.getByText(/Solo la administración/)).toBeDefined()
    expect(notice.getByText(/revocarla/).textContent).toContain('Otra consulta')
    fireEvent.click(notice.getByRole('button', { name: 'Cerrar aviso' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(consent.checked).toBe(false)
    expect(send).not.toHaveBeenCalled()
  })

  it.each(['solar', 'baja', 'media', 'alumbrado', 'castellana', 'empresa', 'otro'])(
    'preselecciona el tema %s sin enviar información',
    async (topic) => {
      expect((await openContact(topic)).value).toBe(topic)
      expect(send).not.toHaveBeenCalled()
    },
  )

  it.each([
    { tema: undefined },
    { tema: 'desconocido' },
    { tema: 'constructor' },
    { tema: ['solar', 'media'] },
  ])('requiere elegir un tema si falta, es desconocido o se repite (caso %#)', async ({ tema }) => {
    const topic = await openContact(tema)
    expect(topic.required).toBe(true)
    expect(topic.value).toBe('')
    expect(topic.validity.valueMissing).toBe(true)
    expect(send).not.toHaveBeenCalled()
  })

  it('impide enviar sin autorización, con correo incorrecto o con un mensaje insuficiente', async () => {
    await openContact('media')
    const { consent, address, text, form } = fillForm()
    fireEvent.click(consent)
    fireEvent.submit(form)
    expect(screen.getByRole('alert').textContent).toMatch(/autorice/)
    fireEvent.click(consent)
    fireEvent.change(address, { target: { value: 'correo-invalido' } })
    expect(address.validity.typeMismatch).toBe(true)
    fireEvent.submit(form)
    fireEvent.change(address, { target: { value: 'luz@example.invalid' } })
    fireEvent.change(text, { target: { value: 'Hola' } })
    fireEvent.submit(form)
    expect(screen.getByRole('alert').textContent).toMatch(/10 caracteres/)
    expect(send).not.toHaveBeenCalled()
  })

  it('respeta el cambio de tema, evita duplicados al enviar y permite escribir otra consulta', async () => {
    const response = Promise.withResolvers<Response>()
    send.mockReturnValueOnce(response.promise)
    const topic = await openContact('solar')
    fireEvent.change(topic, { target: { value: 'baja' } })
    const { form } = fillForm()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar consulta' }))
    expect(form.getAttribute('aria-busy')).toBe('true')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Enviando/ }).disabled).toBe(true)
    fireEvent.submit(form)
    expect(send).toHaveBeenCalledOnce()
    const [url, init] = send.mock.calls[0]
    expect(url).toBe(settings.supabaseUrl + '/functions/v1/recibir-consulta')
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error' })
    expect(init?.headers).toEqual({
      apikey: settings.supabaseKey,
      'Content-Type': 'application/json',
    })
    expect(JSON.parse(String(init?.body))).toEqual({
      name: 'Luz Pérez',
      email: 'luz@example.invalid',
      topic: 'baja',
      message,
      consent: true,
    })
    response.resolve(Response.json({ received: true }, { status: 201 }))
    const confirmation = await screen.findByRole('heading', { name: 'Recibimos su consulta' })
    expect(document.activeElement).toBe(confirmation)
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar otra consulta' }))
    const name = screen.getByRole<HTMLInputElement>('textbox', { name: 'Nombre y apellido' })
    await waitFor(() => expect(document.activeElement).toBe(name))
    expect(name.value).toBe('')
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Mensaje' }).value).toBe('')
    expect(screen.getByRole<HTMLInputElement>('checkbox').checked).toBe(false)
    expect(send).toHaveBeenCalledOnce()
  })

  it.each([
    ['límite de envíos', 429, false],
    ['servicio no disponible', 503, false],
    ['respuesta sin confirmación', 201, false],
    ['estado incorrecto', 200, true],
    ['conexión interrumpida', 0, false],
  ] as const)(
    'conserva el formulario y permite reintentar ante %s',
    async (_, status, received) => {
      if (status) send.mockResolvedValueOnce(Response.json({ received }, { status }))
      else send.mockRejectedValueOnce(new Error('Detalle interno'))
      const topic = await openContact('alumbrado')
      const { address, text, consent } = fillForm()
      const submit = screen.getByRole<HTMLButtonElement>('button', { name: 'Enviar consulta' })
      fireEvent.click(submit)
      const alert = await screen.findByRole('alert')
      expect(alert.textContent).toMatch(
        status === 429 ? /límite de envíos/ : /No pudimos confirmar/,
      )
      expect(alert.textContent).not.toContain('Detalle interno')
      expect(topic.value).toBe('alumbrado')
      expect(address.value).toBe('LUZ@example.invalid')
      expect(text.value).toBe(message)
      expect(consent.checked).toBe(true)
      expect(submit.disabled).toBe(false)
      expect(send).toHaveBeenCalledOnce()
      send.mockResolvedValueOnce(Response.json({ received: true }, { status: 201 }))
      fireEvent.click(submit)
      await screen.findByRole('heading', { name: 'Recibimos su consulta' })
      expect(screen.queryByRole('alert')).toBeNull()
      expect(send).toHaveBeenCalledTimes(2)
    },
  )

  it('si falta la configuración, conserva el mensaje sin intentar contactar otro servidor', async () => {
    settings.configured = false
    await openContact('empresa')
    const { text, form } = fillForm()
    fireEvent.submit(form)
    expect((await screen.findByRole('alert')).textContent).toMatch(/No pudimos confirmar/)
    expect(text.value).toBe(message)
    expect(send).not.toHaveBeenCalled()
  })
})
