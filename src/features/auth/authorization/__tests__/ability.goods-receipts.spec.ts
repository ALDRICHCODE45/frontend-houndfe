import { afterEach, describe, expect, it } from 'vitest'
import { ability, resetAbility, updateAbilityFromPermissionCodes } from '../ability'
import type { AppSubject } from '../../interfaces/auth.types'

afterEach(resetAbility)
describe('goods receipt permission registration (handoff 69 §6)', () => {
  it('admits every receiving grant separately, none implying another', () => {
    const subjects: AppSubject[] = ['ProcurementGoodsReceipt', 'ProcurementGoodsReceiptReversal', 'ProcurementOrderClosure', 'ProcurementReceivingSettings']
    updateAbilityFromPermissionCodes(['read:ProcurementGoodsReceipt', 'create:ProcurementGoodsReceiptReversal', 'create:ProcurementOrderClosure', 'read:ProcurementReceivingSettings'])
    expect(ability.can('read', subjects[0]!)).toBe(true)
    expect(ability.can('create', subjects[0]!)).toBe(false)
    expect(ability.can('update', subjects[0]!)).toBe(false)
    expect(ability.can('create', subjects[1]!)).toBe(true)
    expect(ability.can('create', subjects[2]!)).toBe(true)
    expect(ability.can('create', 'ProcurementOrderCancellation')).toBe(false)
    expect(ability.can('read', subjects[3]!)).toBe(true)
    expect(ability.can('update', subjects[3]!)).toBe(false)
  })
})
