import { afterEach, describe, expect, it } from 'vitest'
import { ability, resetAbility, updateAbilityFromPermissionCodes } from '../ability'
import type { AppSubject } from '../../interfaces/auth.types'

afterEach(resetAbility)

// ODD shipping-support-policy T2 (S6): read/manage:ShippingSupport are their own permissions; no role
// and no other shipping subject implies them.
describe('ShippingSupport permission registration (ODD shipping-support-policy T2)', () => {
  const subject: AppSubject = 'ShippingSupport'

  it('admits read:ShippingSupport without granting manage', () => {
    updateAbilityFromPermissionCodes(['read:ShippingSupport'])
    expect(ability.can('read', subject)).toBe(true)
    expect(ability.can('manage', subject)).toBe(false)
    expect(ability.can('update', subject)).toBe(false)
    expect(ability.rules).toEqual([{ action: 'read', subject: 'ShippingSupport' }])
  })

  it('manage:ShippingSupport implies read (the tab opens for a manager)', () => {
    updateAbilityFromPermissionCodes(['manage:ShippingSupport'])
    expect(ability.can('manage', subject)).toBe(true)
    expect(ability.can('read', subject)).toBe(true)
  })

  it('is not inherited from the shipping settings, the charge adjustment or shipments', () => {
    updateAbilityFromPermissionCodes([
      'read:ShippingSettings', 'update:ShippingSettings', 'update:ShippingCharge', 'manage:Shipment', 'manage:DeliveryZone',
    ])
    expect(ability.can('read', subject)).toBe(false)
    expect(ability.can('manage', subject)).toBe(false)
  })

  it('keeps the well-formed grant beside malformed siblings', () => {
    updateAbilityFromPermissionCodes([
      'read:ShippingSupport', 'read:ShippingSupport:extra', 'authorize:ShippingSupport', 'manage:ShippingSupports',
    ])
    expect(ability.can('read', subject)).toBe(true)
    expect(ability.can('manage', subject)).toBe(false)
    expect(ability.rules).toHaveLength(1)
  })

  it('revokes the grant when the permission list changes', () => {
    updateAbilityFromPermissionCodes(['manage:ShippingSupport'])
    updateAbilityFromPermissionCodes(['read:ShippingSettings'])
    expect(ability.can('read', subject)).toBe(false)
  })
})
