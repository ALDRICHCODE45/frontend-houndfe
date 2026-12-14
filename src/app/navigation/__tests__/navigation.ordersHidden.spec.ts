import { describe, expect, it } from 'vitest'
import { navigationGroups, quickActions } from '../navigation.registry'

// The /pos/orders placeholder was removed: the route no longer exists (see
// router.spec.ts, where it falls to NotFound) and no navigation surface
// (sidebar, command palette, quick actions) links to it.
describe('orders navigation (removed)', () => {
  it('has no sidebar entry pointing at /pos/orders', () => {
    const targets = navigationGroups.flatMap((group) => group.children.map((child) => child.to))

    expect(targets.some((to) => to.startsWith('/pos/orders'))).toBe(false)
  })

  it('has no quick action pointing at /pos/orders', () => {
    expect(quickActions.some((action) => action.to.startsWith('/pos/orders'))).toBe(false)
  })

  it('keeps the neighbouring POS entries in order', () => {
    const pos = navigationGroups.find((group) => group.id === 'pos')

    // L13-F5: six entries, so «Clientes» keeps its place after «Productos».
    expect(pos?.children.slice(0, 6).map((child) => child.id)).toEqual([
      'pos-sales',
      'pos-orders',
      'pos-refunds',
      // linked-customers T3a: «Cuentas entre sucursales» sits right after «Reembolsos pendientes».
      'pos-inter-branch-accounts',
      'pos-products',
      'pos-customers',
    ])
  })
})
