// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AdminMfa } from '../components/AdminMfa'

const mfa = vi.hoisted(() => ({
  listFactors: vi.fn(),
  enroll: vi.fn(),
  unenroll: vi.fn(),
  challengeAndVerify: vi.fn(),
}))
vi.mock('../lib/database', () => ({ db: { auth: { mfa } } }))

const pending = {
  id: 'pendiente',
  factor_type: 'totp',
  status: 'unverified',
  friendly_name: 'Cravo Sur Energía · Administración',
}
const ready = { ...pending, id: 'existente', status: 'verified' }
const fakeQr =
  'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#fff"/></svg>'
const success = { data: { user: { id: 'admin' } }, error: null }
const onVerified = vi.fn()
function factors(...all: (typeof pending)[]) {
  const totp = all.filter((factor) => factor.status === 'verified' && factor.factor_type === 'totp')
  return { data: { all, totp }, error: null }
}
function enrolled(qr_code: string) {
  return {
    data: {
      id: 'nuevo',
      type: 'totp',
      totp: { qr_code, secret: 'SECRETO_DE_PRUEBA', uri: 'NO_PUBLICAR' },
    },
    error: null,
  }
}
beforeEach(() => {
  mfa.listFactors.mockResolvedValue(factors())
  mfa.enroll.mockResolvedValue(enrolled(fakeQr))
  mfa.unenroll.mockResolvedValue({ data: { id: pending.id }, error: null })
  mfa.challengeAndVerify.mockResolvedValue(success)
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('Verificación en dos pasos de Administración', () => {
  it('requiere una acción explícita, muestra el QR local y conserva los ceros del código', async () => {
    render(<AdminMfa onVerified={onVerified} />)
    const button = await screen.findByRole('button', { name: 'Vincular aplicación' })
    expect(mfa.enroll).not.toHaveBeenCalled()
    expect(mfa.unenroll).not.toHaveBeenCalled()
    fireEvent.click(button)
    const qr = await screen.findByRole('img', { name: /Código QR/ })
    expect(qr.getAttribute('src')).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3Csvg/)
    expect(qr.getAttribute('src')).toContain('%23fff')
    expect(document.body.innerHTML).not.toMatch(/SECRETO_DE_PRUEBA|NO_PUBLICAR/)
    expect(mfa.enroll).toHaveBeenCalledExactlyOnceWith({
      factorType: 'totp',
      issuer: 'Cravo Sur Energía',
      friendlyName: pending.friendly_name,
    })
    const field = screen.getByLabelText('Código de 6 dígitos')
    const verify = screen.getByRole('button', { name: 'Verificar y entrar' })
    fireEvent.change(field, { target: { value: '01234' } })
    fireEvent.click(verify)
    expect(mfa.challengeAndVerify).not.toHaveBeenCalled()
    fireEvent.change(field, { target: { value: '012 345' } })
    fireEvent.click(verify)
    await waitFor(() => expect(onVerified).toHaveBeenCalledOnce())
    expect(mfa.challengeAndVerify).toHaveBeenCalledExactlyOnceWith({
      factorId: 'nuevo',
      code: '012345',
    })
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('permite reintentar un código sin crear un QR nuevo ni mostrar errores internos', async () => {
    mfa.listFactors.mockResolvedValue(factors(ready, pending))
    mfa.challengeAndVerify.mockResolvedValueOnce({
      data: null,
      error: { message: 'SECRETO_DE_PRUEBA' },
    })
    render(<AdminMfa onVerified={onVerified} />)
    const field = await screen.findByLabelText('Código de 6 dígitos')
    const button = screen.getByRole('button', { name: 'Verificar y entrar' })
    fireEvent.change(field, { target: { value: '123456' } })
    fireEvent.click(button)
    expect((await screen.findByRole('alert')).textContent).not.toContain('SECRETO_DE_PRUEBA')
    expect(onVerified).not.toHaveBeenCalled()
    expect((field as HTMLInputElement).value).toBe('')
    expect(screen.getByText(/perdió su dispositivo/)).toBeDefined()
    fireEvent.change(field, { target: { value: '234567' } })
    fireEvent.click(button)
    await waitFor(() => expect(onVerified).toHaveBeenCalledOnce())
    expect(mfa.challengeAndVerify).toHaveBeenLastCalledWith({ factorId: ready.id, code: '234567' })
    expect(mfa.enroll).not.toHaveBeenCalled()
    expect(mfa.unenroll).not.toHaveBeenCalled()
  })

  it('solo sustituye el factor TOTP pendiente propio cuando se solicita reiniciar', async () => {
    const otro = { ...pending, id: 'otro', friendly_name: 'Otra app' }
    mfa.listFactors.mockResolvedValue(factors(otro, pending))
    render(<AdminMfa onVerified={onVerified} />)
    const restart = await screen.findByRole('button', { name: 'Reiniciar vinculación' })
    expect(mfa.unenroll).not.toHaveBeenCalled()
    fireEvent.click(restart)
    await screen.findByRole('img')
    expect(mfa.unenroll).toHaveBeenCalledExactlyOnceWith({ factorId: pending.id })
    expect(mfa.enroll).toHaveBeenCalledOnce()
  })

  it('detecta una vinculación completada desde otra pestaña y la conserva', async () => {
    mfa.listFactors
      .mockResolvedValueOnce(factors(pending))
      .mockResolvedValue(factors({ ...pending, status: 'verified' }))
    render(<AdminMfa onVerified={onVerified} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Reiniciar vinculación' }))
    await screen.findByLabelText('Código de 6 dígitos')
    expect(mfa.enroll).not.toHaveBeenCalled()
    expect(mfa.unenroll).not.toHaveBeenCalled()
  })

  it('no crea duplicados si falla la limpieza de una vinculación anterior', async () => {
    mfa.listFactors.mockResolvedValue(factors(pending))
    mfa.unenroll.mockResolvedValue({ data: null, error: { message: 'NO_PUBLICAR' } })
    render(<AdminMfa onVerified={onVerified} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Reiniciar vinculación' }))
    expect((await screen.findByRole('alert')).textContent).not.toContain('NO_PUBLICAR')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await screen.findByRole('button', { name: 'Reiniciar vinculación' })
    expect(mfa.enroll).not.toHaveBeenCalled()
    expect(mfa.unenroll).toHaveBeenCalledOnce()
  })

  it('rechaza los QR remotos y no revela su dirección', async () => {
    mfa.enroll.mockResolvedValue(enrolled('https://example.invalid/qr'))
    render(<AdminMfa onVerified={onVerified} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Vincular aplicación' }))
    await screen.findByRole('alert')
    expect(screen.queryByRole('img')).toBeNull()
    expect(document.body.innerHTML).not.toContain('https://example.invalid/qr')
    expect(onVerified).not.toHaveBeenCalled()
  })
})
