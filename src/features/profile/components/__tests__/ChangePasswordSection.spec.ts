/**
 * D23 / AUTH-RRHH-15 — «Cambiar contraseña» in Mi perfil (handoff 51 §1).
 * POST /auth/password/change { currentPassword, newPassword } returns fresh
 * tokens for the same session; the old refresh tokens stop working, so the new
 * pair must be stored. Secrets never outlive a request.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'

const api = vi.hoisted(() => ({ changePassword: vi.fn() }))
vi.mock('../../api/password.api', () => ({ passwordApi: api }))

const auth = vi.hoisted(() => ({
  permissionCodes: ['read:Sale', 'validate:PriceOverride'],
  setSessionFromTokens: vi.fn(),
  setPermissionCodes: vi.fn(),
  fetchPermissions: vi.fn(async () => null),
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

import ChangePasswordSection from '../ChangePasswordSection.vue'

const rejection = (status: number, data: Record<string, unknown>) => ({ response: { status, data } })

function mountSection() {
  return mountWithUApp(ChangePasswordSection, { attachTo: document.body })
}

function input(wrapper: ReturnType<typeof mountSection>, testid: string) {
  return wrapper.get(`[data-testid="${testid}"] input, input[data-testid="${testid}"]`)
}

async function fill(wrapper: ReturnType<typeof mountSection>, current: string, next: string, confirm: string) {
  await wrapper.get('[data-testid="change-password-open"]').trigger('click')
  await flushPromises()
  await input(wrapper, 'change-password-current').setValue(current)
  await input(wrapper, 'change-password-new').setValue(next)
  await input(wrapper, 'change-password-confirm').setValue(confirm)
}

async function submit(wrapper: ReturnType<typeof mountSection>) {
  await wrapper.get('form[data-testid="change-password-form"]').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  api.changePassword.mockReset()
  auth.setSessionFromTokens.mockReset()
  auth.setPermissionCodes.mockReset()
  auth.fetchPermissions.mockClear()
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ChangePasswordSection', () => {
  it('asks for the current password, the new one and its confirmation', async () => {
    const w = mountSection()
    expect(w.text()).toContain('Contraseña')
    await w.get('[data-testid="change-password-open"]').trigger('click')
    await flushPromises()
    const labels = w.findAll('label').map((label) => label.text())
    expect(labels).toEqual(expect.arrayContaining(['Contraseña actual', 'Nueva contraseña', 'Confirma la nueva contraseña']))
    for (const testid of ['change-password-current', 'change-password-new', 'change-password-confirm']) {
      expect(input(w, testid).attributes('type')).toBe('password')
    }
  })

  it('applies the backend rule (at least 8 characters) before sending', async () => {
    const w = mountSection()
    await fill(w, 'actual-123', 'corta', 'corta')
    await submit(w)
    expect(api.changePassword).not.toHaveBeenCalled()
    expect(w.text()).toContain('La nueva contraseña debe tener al menos 8 caracteres.')
  })

  it('checks that the confirmation matches before sending', async () => {
    const w = mountSection()
    await fill(w, 'actual-123', 'nueva-segura-1', 'nueva-segura-2')
    await submit(w)
    expect(api.changePassword).not.toHaveBeenCalled()
    expect(w.text()).toContain('Las contraseñas no coinciden.')
  })

  it('stores the new tokens of the same session, keeps the permissions and clears the fields', async () => {
    api.changePassword.mockResolvedValue({ accessToken: 'access-new', refreshToken: 'refresh-new' })
    const w = mountSection()
    await fill(w, 'actual-123', 'nueva-segura-1', 'nueva-segura-1')
    await submit(w)
    expect(api.changePassword).toHaveBeenCalledWith({ currentPassword: 'actual-123', newPassword: 'nueva-segura-1' })
    expect(auth.setSessionFromTokens).toHaveBeenCalledWith('access-new', 'refresh-new')
    expect(auth.setPermissionCodes).toHaveBeenCalledWith(['read:Sale', 'validate:PriceOverride'])
    expect(auth.fetchPermissions).toHaveBeenCalled()
    expect(w.text()).toContain('Tu contraseña se cambió.')
    expect(w.find('[data-testid="change-password-form"]').exists()).toBe(false)
  })

  it('says the current password is wrong next to its field, clears the secrets and keeps the session', async () => {
    api.changePassword.mockRejectedValue(rejection(400, { code: 'CURRENT_PASSWORD_INVALID', message: 'La contraseña actual no es correcta.' }))
    const w = mountSection()
    await fill(w, 'equivocada', 'nueva-segura-1', 'nueva-segura-1')
    await submit(w)
    expect(w.get('[data-testid="change-password-current-error"]').text()).toBe('La contraseña actual no es correcta.')
    expect((input(w, 'change-password-current').element as HTMLInputElement).value).toBe('')
    expect((input(w, 'change-password-new').element as HTMLInputElement).value).toBe('')
    expect(auth.setSessionFromTokens).not.toHaveBeenCalled()
  })

  it('explains too many attempts with the wait in minutes', async () => {
    api.changePassword.mockRejectedValue(rejection(429, { code: 'OTP_RATE_LIMITED', retryAfter: 600 }))
    const w = mountSection()
    await fill(w, 'actual-123', 'nueva-segura-1', 'nueva-segura-1')
    await submit(w)
    expect(w.get('[data-testid="change-password-error"]').text())
      .toBe('Demasiados intentos. Intenta de nuevo en 10 minutos.')
  })
})
