// «Pedidos» sits under POS right after Ventas, gated by read:Sale (ODD pos-orders-shipping T4b, S11).

import { describe, expect, it } from 'vitest'
import { navigationGroups, ORDERS_PATH, quickActions } from '../navigation.registry'
import { buildCanAccess, filterAccessibleGroups } from '../navigation.access'

const pos = () => navigationGroups.find((group) => group.id === 'pos')!

function visibleIds(granted: [string, string][]) {
  const canAccess = buildCanAccess({
    isSuperAdmin: false,
    userCan: (action, subject) => granted.some(([a, s]) => a === action && s === subject),
  })
  return filterAccessibleGroups(navigationGroups, canAccess).flatMap((group) =>
    group.children.map((child) => child.id),
  )
}

describe('navigation registry — Pedidos', () => {
  it('is the POS entry right after Ventas, with read:Sale', () => {
    const children = pos().children
    const index = children.findIndex((child) => child.id === 'pos-sales')
    expect(children[index + 1]).toEqual({
      id: 'pos-orders',
      label: 'Pedidos',
      icon: 'i-lucide-package-open',
      to: '/pos/pedidos',
      permission: ['read', 'Sale'],
    })
    expect(ORDERS_PATH).toBe('/pos/pedidos')
  })

  it('shows with read:Sale next to Ventas and hides without it', () => {
    expect(visibleIds([['read', 'Sale']])).toEqual(['pos-sales', 'pos-orders'])
    expect(visibleIds([['read', 'Backorder']])).not.toContain('pos-orders')
  })

  it('does not collide with «Pedidos por reposición» and adds no quick action', () => {
    const backorders = pos().children.find((child) => child.id === 'pos-backorders')!
    expect(backorders.to).not.toBe(ORDERS_PATH)
    expect(quickActions.some((action) => action.to === ORDERS_PATH)).toBe(false)
  })
})
