// ODD owner-decisions-permissions review R3-002: the tenant prefix other features invalidate
// (a driver handover received into a till) must keep matching every cash slot of that tenant.
import { describe, expect, it } from 'vitest'
import { QueryClient } from '@tanstack/vue-query'
import { cashQueryKeys } from '../cashQueryKeys'

const scope = (tenantId: string) => ({ tenantId, userId: 'u-1', permissionFingerprint: 'fp', generation: 1 })

describe('cashQueryKeys.tenantPrefix', () => {
  it('is a strict prefix of the session detail and the principal prefix of the same tenant', () => {
    const prefix = cashQueryKeys.tenantPrefix('t-1')
    const detail = cashQueryKeys.sessionDetail(scope('t-1'), 's-1')
    expect(detail.slice(0, prefix.length)).toEqual([...prefix])
    expect(cashQueryKeys.principalPrefix(scope('t-1')).slice(0, prefix.length)).toEqual([...prefix])
  })

  it('invalidates the tenant\'s session detail and never another tenant\'s', async () => {
    const client = new QueryClient()
    client.setQueryData(cashQueryKeys.sessionDetail(scope('t-1'), 's-1'), { ok: 1 })
    client.setQueryData(cashQueryKeys.sessionDetail(scope('t-2'), 's-1'), { ok: 2 })
    await client.invalidateQueries({ queryKey: cashQueryKeys.tenantPrefix('t-1') })
    expect(client.getQueryState(cashQueryKeys.sessionDetail(scope('t-1'), 's-1'))?.isInvalidated).toBe(true)
    expect(client.getQueryState(cashQueryKeys.sessionDetail(scope('t-2'), 's-1'))?.isInvalidated).toBe(false)
  })
})
