// linked-customers fix unit (L15-L4, handoff 76 §9.7): the cancel says each store-credit part returns «a
// su sucursal» only when the sale used another branch's credit and the rows say where each part came from.
import { describe, expect, it } from 'vitest'
import { usedOtherBranchStoreCredit } from '../saleCancelRefund.utils'

const row = (method: string, sourceTenantId?: string) => ({ method, ...(sourceTenantId ? { sourceTenantId } : {}) })

describe('usedOtherBranchStoreCredit', () => {
  it('true only for a store-credit row whose source is another branch', () => {
    expect(usedOtherBranchStoreCredit([row('STORE_CREDIT'), row('STORE_CREDIT', 'centro')], 'norte')).toBe(true)
    expect(usedOtherBranchStoreCredit([row('store_credit', 'centro')], 'norte')).toBe(true)
  })

  it('false without sources (GET /sales/:id today), with this branch as the source, or without store credit', () => {
    expect(usedOtherBranchStoreCredit([row('STORE_CREDIT')], 'norte')).toBe(false)
    expect(usedOtherBranchStoreCredit([row('STORE_CREDIT', 'norte')], 'norte')).toBe(false)
    expect(usedOtherBranchStoreCredit([row('CASH', 'centro')], 'norte')).toBe(false)
    expect(usedOtherBranchStoreCredit([], 'norte')).toBe(false)
    expect(usedOtherBranchStoreCredit(undefined, 'norte')).toBe(false)
  })

  it('without a session branch it cannot tell another branch: false', () => {
    expect(usedOtherBranchStoreCredit([row('STORE_CREDIT', 'centro')], null)).toBe(false)
  })
})
