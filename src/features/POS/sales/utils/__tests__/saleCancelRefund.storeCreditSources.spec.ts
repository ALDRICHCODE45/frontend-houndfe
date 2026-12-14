// linked-customers fix unit (L15-L4, handoff 76 §9.7): the cancel says each store-credit part returns «a
// su sucursal» only when the sale used another branch's credit and the rows say where each part came from.
// Fix 13 (backend fb1d54d7): the rows of GET /sales/:id carry `storeCreditSource` ({ tenantId,
// branchName } for another branch's part, `null` for this branch's).
import { describe, expect, it } from 'vitest'
import { usedOtherBranchStoreCredit } from '../saleCancelRefund.utils'

const row = (method: string, source?: { tenantId: string; branchName: string } | null) => ({
  method,
  ...(source !== undefined ? { storeCreditSource: source } : {}),
})
const NORTE = { tenantId: 'norte', branchName: 'Sucursal Norte' }

describe('usedOtherBranchStoreCredit', () => {
  it('true only for a store-credit row whose source is another branch', () => {
    expect(usedOtherBranchStoreCredit([row('STORE_CREDIT', null), row('STORE_CREDIT', NORTE)], 'centro')).toBe(true)
  })

  it('false without the key (older backend), with this branch (null) or as the source, or without store credit', () => {
    expect(usedOtherBranchStoreCredit([row('STORE_CREDIT')], 'centro')).toBe(false)
    expect(usedOtherBranchStoreCredit([row('STORE_CREDIT', null)], 'centro')).toBe(false)
    expect(usedOtherBranchStoreCredit([row('STORE_CREDIT', { tenantId: 'centro', branchName: 'Sucursal Centro' })], 'centro')).toBe(false)
    expect(usedOtherBranchStoreCredit([row('CASH', NORTE)], 'centro')).toBe(false)
    expect(usedOtherBranchStoreCredit([], 'centro')).toBe(false)
    expect(usedOtherBranchStoreCredit(undefined, 'centro')).toBe(false)
  })

  it('without a session branch it cannot tell another branch: false', () => {
    expect(usedOtherBranchStoreCredit([row('STORE_CREDIT', NORTE)], null)).toBe(false)
  })
})
