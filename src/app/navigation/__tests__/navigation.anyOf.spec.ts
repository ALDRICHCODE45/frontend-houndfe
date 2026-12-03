// navigation.anyOf.spec.ts — «any of» permission requirements (ODD shipping-support-policy T5, S6).
//
// A requirement is either one [action, subject] tuple (today's meaning, unchanged) or an array of
// tuples, which grants access when the identity holds ANY of them. Owner rule S6: access depends on
// permissions, never on roles. An empty any-of list fails closed.

import { describe, expect, it } from 'vitest'
import { buildCanAccess, canAccessMeta, filterAccessibleGroups, type CanAccess } from '../navigation.access'
import { navigationGroups } from '../navigation.registry'
import {
  resolveLandingDestination,
  resolveRememberedLandingPath,
  type LandingRouteMeta,
} from '../navigation.landing'
import type { NavGroup, PermissionRequirement } from '../navigation.types'

function canAccessWith(granted: Array<[string, string]>, isSuperAdmin = false): CanAccess {
  return buildCanAccess({
    isSuperAdmin,
    userCan: (action, subject) => granted.some(([a, s]) => a === action && s === subject),
  })
}

const SHIPPING_ANY_OF: PermissionRequirement = [
  ['read', 'ShippingSettings'],
  ['read', 'ShippingSupport'],
  ['manage', 'ShippingSupport'],
]

describe('buildCanAccess — any-of requirements', () => {
  it.each([
    ['read:ShippingSettings', [['read', 'ShippingSettings']]],
    ['read:ShippingSupport', [['read', 'ShippingSupport']]],
    ['manage:ShippingSupport', [['manage', 'ShippingSupport']]],
  ] as const)('allows an identity holding only %s', (_label, granted) => {
    expect(canAccessWith(granted as unknown as Array<[string, string]>)(SHIPPING_ANY_OF)).toBe(true)
  })

  it('denies an identity holding none of the listed permissions', () => {
    expect(canAccessWith([['read', 'DeliveryZone'], ['update', 'ShippingSettings']])(SHIPPING_ANY_OF)).toBe(false)
    expect(canAccessWith([])(SHIPPING_ANY_OF)).toBe(false)
  })

  it('fails closed on an empty any-of list', () => {
    expect(canAccessWith([['read', 'Sale']])([])).toBe(false)
  })

  it('keeps the super-admin gate in front of an any-of requirement', () => {
    const granted: Array<[string, string]> = [['read', 'ShippingSupport']]
    expect(canAccessWith(granted)(SHIPPING_ANY_OF, true)).toBe(false)
    expect(canAccessWith(granted, true)(SHIPPING_ANY_OF, true)).toBe(true)
  })

  it('keeps the single-tuple meaning unchanged (regression)', () => {
    const canAccess = canAccessWith([['read', 'Sale']])
    expect(canAccess(['read', 'Sale'])).toBe(true)
    expect(canAccess(['read', 'Product'])).toBe(false)
    expect(canAccess(['update', 'Sale'])).toBe(false)
    expect(canAccess(undefined)).toBe(true)
  })

  it('canAccessMeta honors both forms', () => {
    const canAccess = canAccessWith([['manage', 'ShippingSupport']])
    expect(canAccessMeta({ permission: SHIPPING_ANY_OF }, canAccess)).toBe(true)
    expect(canAccessMeta({ permission: ['read', 'ShippingSettings'] }, canAccess)).toBe(false)
    expect(canAccessMeta({ permission: [['read', 'Sale'], ['read', 'Product']] }, canAccess)).toBe(false)
  })
})

describe('filterAccessibleGroups — any-of nav entries', () => {
  const groups: NavGroup[] = [
    {
      id: 'g',
      label: 'G',
      icon: 'i-x',
      children: [
        { id: 'any', label: 'Any', icon: 'i-x', to: '/any', permission: [['read', 'Sale'], ['read', 'Product']] },
        { id: 'single', label: 'Single', icon: 'i-x', to: '/single', permission: ['read', 'Sale'] },
      ],
    },
  ]

  it('shows an any-of entry for any listed grant and strips its metadata', () => {
    const visible = filterAccessibleGroups(groups, canAccessWith([['read', 'Product']]))
    expect(visible[0]!.children).toEqual([{ id: 'any', label: 'Any', icon: 'i-x', to: '/any' }])
  })

  it('hides an any-of entry when no listed grant is held', () => {
    expect(filterAccessibleGroups(groups, canAccessWith([['read', 'Customer']]))).toEqual([])
  })
})

describe('registry — «Envíos» opens with settings OR support permissions', () => {
  function visibleIds(granted: Array<[string, string]>) {
    return filterAccessibleGroups(navigationGroups, canAccessWith(granted)).flatMap((group) =>
      group.children.map((child) => child.id),
    )
  }

  it('declares the any-of requirement on sistema-shipping', () => {
    const entry = navigationGroups.flatMap((g) => g.children).find((c) => c.id === 'sistema-shipping')
    expect(entry?.permission).toEqual(SHIPPING_ANY_OF)
  })

  it.each([
    [[['read', 'ShippingSettings']]],
    [[['read', 'ShippingSupport']]],
    [[['manage', 'ShippingSupport']]],
  ] as const)('is visible with %j', (granted) => {
    expect(visibleIds(granted as unknown as Array<[string, string]>)).toEqual(['sistema-shipping'])
  })

  it('is hidden without any shipping settings/support permission', () => {
    expect(visibleIds([['read', 'DeliveryZone']])).not.toContain('sistema-shipping')
    expect(visibleIds([])).toEqual([])
  })

  it.each([
    [['read', 'Sale'], 'pos-sales'],
    [['read', 'User'], 'admin-users'],
    [['validate', 'DeliveryZone'], 'sistema-zone-validations'],
    [['read', 'ChatbotSettings'], 'sistema-chatbot-settings'],
  ] as const)('single-tuple entries keep their exact gate (%j → %s)', (tuple, id) => {
    const all = navigationGroups.flatMap((g) => g.children)
    const entry = all.find((child) => child.id === id)
    expect(entry?.permission).toEqual(tuple)
    expect(visibleIds([[tuple[0], tuple[1]]])).toContain(id)
    expect(visibleIds([['read', 'ShippingSupport']])).not.toContain(id)
  })

  it('lands a support-only identity on /sistema/envios', () => {
    expect(resolveLandingDestination(canAccessWith([['read', 'ShippingSupport']]))).toBe('/sistema/envios')
    expect(resolveLandingDestination(canAccessWith([['manage', 'ShippingSupport']]))).toBe('/sistema/envios')
  })
})

describe('resolveRememberedLandingPath — any-of route meta', () => {
  const meta: LandingRouteMeta = { rememberAsLanding: true, permission: SHIPPING_ANY_OF }
  const resolve = (path: string) =>
    path === '/sistema/envios' ? { canonicalPath: path, meta, dynamicParams: [] } : null

  it('restores the remembered any-of route for any listed grant', () => {
    expect(resolveRememberedLandingPath('/sistema/envios', resolve, canAccessWith([['read', 'ShippingSupport']])))
      .toBe('/sistema/envios')
    expect(resolveRememberedLandingPath('/sistema/envios', resolve, canAccessWith([['read', 'ShippingSettings']])))
      .toBe('/sistema/envios')
  })

  it('rejects it when no listed grant is held', () => {
    expect(resolveRememberedLandingPath('/sistema/envios', resolve, canAccessWith([['read', 'Sale']]))).toBeNull()
  })
})
