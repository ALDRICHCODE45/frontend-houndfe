// linked-customers T3a (handoff 76 §9.4, §9.8): «Cuentas entre sucursales» in POS (next to «Reembolsos
// pendientes»: money owed that comes from sales) gated by read:InterBranchBalance, and «Clientes
// vinculados» in Configuración for whoever can change the switch or read the report (permissions, never
// roles). Read-only viewers reach the setting from the report; cashiers see neither.
import { describe, expect, it } from 'vitest'
import { navigationGroups, quickActions } from '../navigation.registry'
import { buildCanAccess, filterAccessibleGroups } from '../navigation.access'

const group = (id: string) => navigationGroups.find((entry) => entry.id === id)!

function visibleIds(granted: [string, string][]) {
  const canAccess = buildCanAccess({
    isSuperAdmin: false,
    userCan: (action, subject) => granted.some(([a, s]) => a === action && s === subject),
  })
  return filterAccessibleGroups(navigationGroups, canAccess).flatMap((entry) => entry.children.map((child) => child.id))
}

describe('navigation — linked customer money', () => {
  it('adds «Cuentas entre sucursales» to POS right after «Reembolsos pendientes»', () => {
    const ids = group('pos').children.map((child) => child.id)
    expect(ids.indexOf('pos-inter-branch-accounts')).toBe(ids.indexOf('pos-refunds') + 1)
    expect(group('pos').children.find((child) => child.id === 'pos-inter-branch-accounts')).toEqual({
      id: 'pos-inter-branch-accounts',
      label: 'Cuentas entre sucursales',
      icon: 'i-lucide-scale',
      to: '/pos/cuentas-entre-sucursales',
      permission: ['read', 'InterBranchBalance'],
    })
  })

  it('adds «Clientes vinculados» to Configuración', () => {
    expect(group('sistema').children.find((child) => child.id === 'sistema-linked-customers')).toEqual({
      id: 'sistema-linked-customers',
      label: 'Clientes vinculados',
      icon: 'i-lucide-link',
      to: '/sistema/clientes-vinculados',
      permission: [
        ['update', 'LinkedCustomerMoneySettings'],
        ['read', 'InterBranchBalance'],
      ],
    })
  })

  it('shows each only with its permission', () => {
    expect(visibleIds([['read', 'InterBranchBalance']])).toEqual(['pos-inter-branch-accounts', 'sistema-linked-customers'])
    expect(visibleIds([['update', 'LinkedCustomerMoneySettings']])).toEqual(['sistema-linked-customers'])
    expect(visibleIds([['create', 'InterBranchSettlement']])).toEqual([])
    // «Clientes vinculados» is hidden without both permissions and shown with either.
    expect(visibleIds([])).not.toContain('sistema-linked-customers')
    // A cashier with read:Customer sees neither.
    expect(visibleIds([['read', 'Customer']])).toEqual(['pos-customers'])
  })

  it('adds no quick action', () => {
    expect(quickActions.some((action) => action.to.includes('cuentas-entre-sucursales') || action.to.includes('clientes-vinculados'))).toBe(false)
  })
})
