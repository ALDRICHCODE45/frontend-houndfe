// F6 (S6): store-credit write errors speak of permissions, never roles.
import { describe, expect, it } from 'vitest'
import { storeCreditWriteErrorMessage } from '../storeCreditForm'

const forbidden = { isAxiosError: true, response: { status: 403, data: { error: 'INSUFFICIENT_PERMISSIONS' } } }

describe('storeCreditWriteErrorMessage — 403', () => {
  it.each(['adjust', 'payout'] as const)('%s: names the permission, not the role', (action) => {
    const message = storeCreditWriteErrorMessage(forbidden, action)
    expect(message).toMatch(/^No tienes permiso para /)
    expect(message).not.toMatch(/rol/i)
  })
})
