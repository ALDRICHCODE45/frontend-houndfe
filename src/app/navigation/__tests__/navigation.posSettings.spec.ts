// «Punto de venta» sits in the Sistema group, gated by read:PosSettings (ODD pos-sale-ux-redesign T4h1).

import { describe, expect, it } from 'vitest'
import { navigationGroups, quickActions } from '../navigation.registry'
import { buildCanAccess, filterAccessibleGroups } from '../navigation.access'

const sistema = () => navigationGroups.find((group) => group.id === 'sistema')!

function visibleIds(granted: [string, string][]) {
  const canAccess = buildCanAccess({
    isSuperAdmin: false,
    userCan: (action, subject) => granted.some(([a, s]) => a === action && s === subject),
  })
  return filterAccessibleGroups(navigationGroups, canAccess).flatMap((group) =>
    group.children.map((child) => child.id),
  )
}

describe('navigation registry — Punto de venta', () => {
  it('adds the entry to Sistema with its path and permission', () => {
    expect(sistema().children.find((child) => child.id === 'sistema-pos-settings')).toEqual({
      id: 'sistema-pos-settings',
      label: 'Punto de venta',
      icon: 'i-lucide-store',
      to: '/sistema/punto-de-venta',
      permission: ['read', 'PosSettings'],
    })
  })

  it('shows it only with read:PosSettings (permissions, never roles)', () => {
    expect(visibleIds([['read', 'PosSettings']])).toEqual(['sistema-pos-settings'])
    expect(visibleIds([['update', 'PosSettings']])).toEqual([])
    expect(visibleIds([['validate', 'PriceOverride']])).toEqual([])
    expect(visibleIds([])).toEqual([])
  })

  it('adds no quick action', () => {
    expect(quickActions.some((action) => action.to.startsWith('/sistema/punto-de-venta'))).toBe(false)
  })
})
