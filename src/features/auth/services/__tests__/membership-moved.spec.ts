import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  activeMembershipMoved,
  activeMembershipMovedRef,
  readMembershipMoved,
  reportMembershipMoved,
  setMembershipMovedHandler,
  setMembershipMovedLoader,
  settleMembershipMoved,
} from '../membership-moved'
import { authStorage } from '../auth-storage'
import { onSessionExpired } from '../session-events'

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

// Review R4-001 / R1-001: if the notice chunk cannot load, the session must not stay dead (tokens
// kept, no notice, every request 401 → refresh → 403): it ends as a failed refresh did before.
describe('membership-moved — the notice cannot load', () => {
  afterEach(() => {
    setMembershipMovedHandler(null)
    setMembershipMovedLoader(null)
    vi.restoreAllMocks()
  })

  it('clears the stored session and reports it expired', async () => {
    const clear = vi.spyOn(authStorage, 'clear')
    const expired = vi.fn()
    const stop = onSessionExpired(expired)
    setMembershipMovedLoader(() => Promise.reject(new Error('Failed to fetch dynamically imported module')))

    reportMembershipMoved({ tenantId: 'n', tenantName: null, roleNames: [], movedAt: null, movedByName: null })
    await vi.waitFor(() => expect(clear).toHaveBeenCalledOnce())

    expect(expired).toHaveBeenCalledWith('refresh-failed')
    expect(activeMembershipMoved()).toBeNull()
    stop()
  })
})

// Review R4-003: a later report with another destination (a chain of moves) updates the notice, so
// «Reintentar» goes to the branch the person is in now; the same destination is still dropped.
describe('membership-moved — a newer destination while the notice is open', () => {
  afterEach(() => setMembershipMovedHandler(null))

  it('updates the shown move without opening a second notice', () => {
    const handler = vi.fn()
    setMembershipMovedHandler(handler)
    const norte = { tenantId: 'norte', tenantName: 'Sucursal Norte', roleNames: [], movedAt: null, movedByName: null }
    const sur = { ...norte, tenantId: 'sur', tenantName: 'Sucursal Sur' }

    reportMembershipMoved(norte)
    reportMembershipMoved({ ...norte })
    expect(activeMembershipMovedRef.value).toEqual(norte)

    reportMembershipMoved(sur)

    expect(handler).toHaveBeenCalledOnce()
    expect(activeMembershipMoved()).toEqual(sur)
    expect(activeMembershipMovedRef.value).toEqual(sur)
  })
})
