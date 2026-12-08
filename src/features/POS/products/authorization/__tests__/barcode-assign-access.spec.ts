import { afterEach, describe, expect, it } from 'vitest'
import { ability, resetAbility, updateAbilityFromPermissionCodes } from '@/features/auth/authorization/ability'
import { canAssignBarcodes } from '../barcode-assign-access'

afterEach(resetAbility)

const can = (action: Parameters<typeof ability.can>[0], subject: Parameters<typeof ability.can>[1]) =>
  ability.can(action, subject)

// ODD barcode-assignment S4 (handoff 65 §2): assigning needs read:Product AND
// (update:ProductBarcode OR update:Product). Decided from permissions, never by role.
describe('canAssignBarcodes', () => {
  it.each([
    [['read:Product', 'update:ProductBarcode'], true],
    [['read:Product', 'update:Product'], true],
    [['manage:Product'], true],
    [['manage:all'], true],
    [['update:ProductBarcode'], false],
    [['update:Product'], false],
    [['read:Product'], false],
    [['read:Product', 'create:Product'], false],
    [[], false],
  ])('%j → %s', (codes, expected) => {
    updateAbilityFromPermissionCodes(codes)
    expect(canAssignBarcodes(can)).toBe(expected)
  })
})
