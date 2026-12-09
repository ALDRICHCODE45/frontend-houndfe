import { afterEach, describe, expect, it } from 'vitest'
import { ability, resetAbility, updateAbilityFromPermissionCodes } from '../ability'

afterEach(resetAbility)
// Handoff 71 §7: send, receive, cancel and resolve are new verbs; none implies another.
describe('branch transfer permission registration', () => {
  it('admits the new verbs on BranchTransfer and the settings grants, separately', () => {
    updateAbilityFromPermissionCodes(['read:BranchTransfer', 'send:BranchTransfer', 'resolve:BranchTransfer', 'read:BranchTransferSettings'])
    expect(ability.can('read', 'BranchTransfer')).toBe(true)
    expect(ability.can('send', 'BranchTransfer')).toBe(true)
    expect(ability.can('resolve', 'BranchTransfer')).toBe(true)
    expect(ability.can('receive', 'BranchTransfer')).toBe(false)
    expect(ability.can('cancel', 'BranchTransfer')).toBe(false)
    expect(ability.can('create', 'BranchTransfer')).toBe(false)
    expect(ability.can('read', 'BranchTransferSettings')).toBe(true)
    expect(ability.can('update', 'BranchTransferSettings')).toBe(false)
  })
  it('grants cancel only on the subject of the code (the parser does not scope verbs to subjects)', () => {
    // Documented fact: any registered verb parses on any registered subject; the backend decides which pairs exist.
    // A cancel:BranchTransfer grant never leaks to another subject.
    updateAbilityFromPermissionCodes(['cancel:BranchTransfer'])
    expect(ability.can('cancel', 'BranchTransfer')).toBe(true)
    expect(ability.can('cancel', 'Shipment')).toBe(false)
    expect(ability.can('cancel', 'ProcurementPurchaseOrder')).toBe(false)
    updateAbilityFromPermissionCodes(['cancel:Shipment'])
    expect(ability.can('cancel', 'Shipment')).toBe(true)
  })
  it('admits receive, cancel, create and update:BranchTransferSettings', () => {
    updateAbilityFromPermissionCodes(['receive:BranchTransfer', 'cancel:BranchTransfer', 'create:BranchTransfer', 'update:BranchTransferSettings'])
    expect(ability.can('receive', 'BranchTransfer')).toBe(true)
    expect(ability.can('cancel', 'BranchTransfer')).toBe(true)
    expect(ability.can('create', 'BranchTransfer')).toBe(true)
    expect(ability.can('update', 'BranchTransferSettings')).toBe(true)
    expect(ability.can('send', 'BranchTransfer')).toBe(false)
  })
})
