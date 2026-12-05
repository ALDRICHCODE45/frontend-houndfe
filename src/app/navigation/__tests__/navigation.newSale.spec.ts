/**
 * ROLES-06 — «Nueva venta» opens a draft (POST /sales/drafts requires
 * create:Sale), so its shortcut uses the same permission as its route.
 */
import { describe, expect, it } from 'vitest'
import { quickActions } from '../navigation.registry'

describe('Nueva venta shortcut', () => {
  it('is gated by create:Sale, the permission its endpoint requires', () => {
    expect(quickActions.find((action) => action.id === 'new-sale')?.permission).toEqual(['create', 'Sale'])
  })
})
