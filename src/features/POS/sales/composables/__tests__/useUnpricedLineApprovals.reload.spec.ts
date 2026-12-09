// Browser recheck N8: a held approval (PIN kept only in memory, by design) vanished on reload and the
// line silently went back to «Sin precio en catálogo». A PIN-free marker per draft and line now lives in
// sessionStorage, so after a reload the line can say the authorization was lost and must be asked again.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { effectScope, nextTick, ref, type EffectScope } from 'vue'
import { useUnpricedLineApprovals, HELD_APPROVALS_STORAGE_KEY } from '../useUnpricedLineApprovals'
import type { Sale, SaleItem } from '../../interfaces/sale.types'

const PIN = '4821'

function line(id: string, extra: Partial<SaleItem> = {}): SaleItem {
  return { id, productId: 'p', variantId: null, productName: 'Collar', variantName: null, quantity: 1, unitPriceCents: 0, unitPriceCurrency: 'MXN', ...extra }
}
function sale(items: SaleItem[]): Sale {
  return { id: 'sale-1', userId: 'u', status: 'DRAFT', items, createdAt: '2026-12-09T10:00:00Z', updatedAt: '2026-12-09T10:00:00Z' } as Sale
}

let scopes: EffectScope[] = []
function start(drafts = ref<Sale[]>([sale([line('item-1')])])) {
  const scope = effectScope()
  scopes.push(scope)
  const api = scope.run(() => useUnpricedLineApprovals(drafts))!
  return { api, drafts, scope }
}

beforeEach(() => sessionStorage.clear())
afterEach(() => {
  scopes.forEach((scope) => scope.stop())
  scopes = []
})

describe('useUnpricedLineApprovals — held approvals across a reload (recheck N8)', () => {
  it('keeps only a PIN-free marker of the held line', () => {
    const { api } = start()
    api.hold('sale-1', 'item-1', { approverUserId: 'mgr-1', pin: PIN }, 'Gerente Uno', 'Muestra')
    const stored = sessionStorage.getItem(HELD_APPROVALS_STORAGE_KEY) ?? ''
    expect(JSON.parse(stored)).toEqual({ 'sale-1': ['item-1'] })
    expect(stored).not.toContain(PIN)
    expect(stored).not.toContain('mgr-1')
    expect(stored).not.toContain('Gerente')
  })

  it('after a reload the line says its authorization was lost, until it is asked again', async () => {
    start().api.hold('sale-1', 'item-1', { approverUserId: 'mgr-1', pin: PIN }, 'Gerente Uno')
    scopes.forEach((scope) => scope.stop())

    const { api } = start()
    await nextTick()
    const item = line('item-1')
    expect(api.lineState('sale-1', item).kind).toBe('unpriced')
    expect(api.approvalLost('sale-1', 'item-1')).toBe(true)

    api.hold('sale-1', 'item-1', { approverUserId: 'mgr-1', pin: PIN }, 'Gerente Uno')
    expect(api.approvalLost('sale-1', 'item-1')).toBe(false)
  })

  it('a withdrawn approval leaves no marker behind', () => {
    const { api } = start()
    api.hold('sale-1', 'item-1', { approverUserId: 'mgr-1', pin: PIN }, 'Gerente Uno')
    api.withdraw('sale-1', 'item-1')
    expect(JSON.parse(sessionStorage.getItem(HELD_APPROVALS_STORAGE_KEY) ?? '{}')).toEqual({})
  })

  it('a lost marker goes once the line no longer needs an approval', async () => {
    start().api.hold('sale-1', 'item-1', { approverUserId: 'mgr-1', pin: PIN }, 'Gerente Uno')
    scopes.forEach((scope) => scope.stop())
    const { api, drafts } = start()
    drafts.value = [sale([line('item-1', { unitPriceCents: 5000 })])]
    await nextTick()
    expect(api.approvalLost('sale-1', 'item-1')).toBe(false)
  })
})
