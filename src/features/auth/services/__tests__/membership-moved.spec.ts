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
    ).toEqual({ tenantId: 'n', tenantName: 'Sucursal Norte', roleNames: [], movedAt: null, movedByName: 'Luis' })
    expect(readMembershipMoved(moved({ code: 'INSUFFICIENT_PERMISSIONS' }))).toBeNull()
    expect(readMembershipMoved(moved({ code: 'MEMBERSHIP_MOVED', movedTo: {} }))).toBeNull()
    expect(readMembershipMoved(moved({ code: 'MEMBERSHIP_MOVED' }))).toBeNull()
    expect(readMembershipMoved(moved({ code: 'MEMBERSHIP_MOVED', movedTo: { tenantId: 'n' } }, 401))).toBeNull()
    expect(readMembershipMoved(new Error('Network Error'))).toBeNull()
  })

  // Backend decision 2026-12-15: movedTo.roleNames[] for «Aquí puedes: …».
  it('reads the roles the person has in the destination', () => {
    expect(
      readMembershipMoved(moved({ code: 'MEMBERSHIP_MOVED', movedTo: { tenantId: 'n', name: 'Sucursal Norte', roleNames: ['Cajero', 3, 'Vendedor'] } }))?.roleNames,
    ).toEqual(['Cajero', 'Vendedor'])
  })

  // Backend decision 2026-12-15: `movedTo: null` = the person is in no branch any more.
  it('movedTo: null is a move to nowhere (tenantId null), not an ordinary 403', () => {
    expect(readMembershipMoved(moved({ code: 'MEMBERSHIP_MOVED', movedTo: null, movedBy: { name: 'Luis' } }))).toEqual({
      tenantId: null,
      tenantName: null,
      roleNames: [],
      movedAt: null,
      movedByName: 'Luis',
    })
  })

  it('shows one notice for many 403s until it is settled', () => {
    const handler = vi.fn()
    setMembershipMovedHandler(handler)
    const info = { tenantId: 'n', tenantName: null, roleNames: [], movedAt: null, movedByName: null }

    reportMembershipMoved(info)
    reportMembershipMoved(info)
    expect(handler).toHaveBeenCalledOnce()

    settleMembershipMoved()
    reportMembershipMoved(info)
    expect(handler).toHaveBeenCalledTimes(2)
  })
})
