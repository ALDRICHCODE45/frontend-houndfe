// D23 (handoff 51 §2–§3): the public password recovery calls.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { passwordRecoveryApi } from '../api/passwordRecovery.api'

vi.mock('@/core/shared/api/http', () => ({ http: { post: vi.fn() } }))

describe('passwordRecoveryApi', () => {
  beforeEach(() => vi.clearAllMocks())

  it('asks for a reset link with only the email', async () => {
    vi.mocked(http.post).mockResolvedValue({ status: 202, data: { message: 'x' } })

    await passwordRecoveryApi.requestReset('ana@ejemplo.com')

    expect(http.post).toHaveBeenCalledExactlyOnceWith('/auth/password/forgot', {
      email: 'ana@ejemplo.com',
    })
  })

  it('resets with the token from the link and the new password', async () => {
    vi.mocked(http.post).mockResolvedValue({ status: 204, data: '' })

    await passwordRecoveryApi.reset({ token: 'link-token', newPassword: 'nueva-clave-1' })

    expect(http.post).toHaveBeenCalledExactlyOnceWith('/auth/password/reset', {
      token: 'link-token',
      newPassword: 'nueva-clave-1',
    })
  })
})
