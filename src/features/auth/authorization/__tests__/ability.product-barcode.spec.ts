import { afterEach, describe, expect, it } from 'vitest'
import { ability, resetAbility, updateAbilityFromPermissionCodes } from '../ability'
import type { AppAction } from '../../interfaces/auth.types'

afterEach(resetAbility)

// ODD barcode-assignment T2/T3 (handoff 65 §2): `update:ProductBarcode` («Asignar códigos de barras»)
// is its own subject. Without the registry entry parsePermissionCode returns null and the grant
// drops silently: the «Asignar a un producto» action and the quick load screen would never open.
describe('ProductBarcode permission registration (ODD barcode-assignment, S4)', () => {
  it('keeps update:ProductBarcode and grants only that rule, even beside a malformed sibling', () => {
    updateAbilityFromPermissionCodes(['update:ProductBarcode', 'malformed:ProductBarcode'])
    expect(ability.can('update', 'ProductBarcode')).toBe(true)
    expect(ability.rules).toEqual([{ action: 'update', subject: 'ProductBarcode' }])
  })

  it('grants no other verb on ProductBarcode and does not open the product itself', () => {
    updateAbilityFromPermissionCodes(['update:ProductBarcode'])
    for (const action of ['create', 'read', 'delete', 'batch_delete', 'validate', 'manage'] as AppAction[]) {
      expect(ability.can(action, 'ProductBarcode')).toBe(false)
    }
    expect(ability.can('update', 'Product')).toBe(false)
    expect(ability.can('read', 'Product')).toBe(false)
  })

  it('is not implied by manage:Product (separate subject); manage:all covers it', () => {
    updateAbilityFromPermissionCodes(['manage:Product'])
    expect(ability.can('update', 'ProductBarcode')).toBe(false)
    updateAbilityFromPermissionCodes(['manage:all'])
    expect(ability.can('update', 'ProductBarcode')).toBe(true)
  })
})
