import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  readMembershipMoved,
  reportMembershipMoved,
  setMembershipMovedHandler,
  settleMembershipMoved,
} from '../membership-moved'

const moved = (data: unknown, status = 403) => ({ response: { status, data } })

describe('membership-moved', () => {
  afterEach(() => setMembershipMovedHandler(null))

  it('reads the destination of a 403 MEMBERSHIP_MOVED and nothing else', () => {
    expect(
      readMembershipMoved(moved({ code: 'MEMBERSHIP_MOVED', movedTo: { tenantId: 'n', name: 'Sucursal Norte' }, movedBy: { name: 'Luis' } })),
    ).toEqual({ tenantId: 'n', tenantName: 'Sucursal Norte', movedAt: null, movedByName: 'Luis' })
    expect(readMembershipMoved(moved({ code: 'INSUFFICIENT_PERMISSIONS' }))).toBeNull()
    expect(readMembershipMoved(moved({ code: 'MEMBERSHIP_MOVED', movedTo: {} }))).toBeNull()
    expect(readMembershipMoved(moved({ code: 'MEMBERSHIP_MOVED', movedTo: { tenantId: 'n' } }, 401))).toBeNull()
    expect(readMembershipMoved(new Error('Network Error'))).toBeNull()
  })

  it('shows one notice for many 403s until it is settled', () => {
    const handler = vi.fn()
    setMembershipMovedHandler(handler)
    const info = { tenantId: 'n', tenantName: null, movedAt: null, movedByName: null }

    reportMembershipMoved(info)
    reportMembershipMoved(info)
    expect(handler).toHaveBeenCalledOnce()

    settleMembershipMoved()
    reportMembershipMoved(info)
    expect(handler).toHaveBeenCalledTimes(2)
  })
})
