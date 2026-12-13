import { describe, expect, it } from 'vitest'
import { customerQueryKeys, interBranchQueryKeys, linkedMoneySettingsQueryKeys } from '../query-keys'

// linked-customers T3a (handoff 76 §9.4, §9.8): the business switch and «Cuentas entre sucursales».
describe('linkedMoneySettingsQueryKeys', () => {
  it('is one key per session branch, outside the customers prefix', () => {
    expect(linkedMoneySettingsQueryKeys.detail('t1')).toEqual(['business-settings', 't1', 'linked-customers'])
    expect(linkedMoneySettingsQueryKeys.detail('t1').slice(0, 1)).not.toEqual(customerQueryKeys.paginated('t1').slice(0, 1))
  })
})

describe('interBranchQueryKeys', () => {
  it('nests balances and movements under one prefix, so a settlement refreshes both', () => {
    const all = interBranchQueryKeys.all('t1')
    expect(all).toEqual(['inter-branch', 't1'])
    expect(interBranchQueryKeys.balances('t1')).toEqual(['inter-branch', 't1', 'balances'])
    expect(interBranchQueryKeys.movements('t1', null)).toEqual(['inter-branch', 't1', 'movements', 'all'])
    expect(interBranchQueryKeys.movements('t1', 'centro')).toEqual(['inter-branch', 't1', 'movements', 'centro'])
    for (const key of [interBranchQueryKeys.balances('t1'), interBranchQueryKeys.movements('t1', 'x')]) {
      expect(key.slice(0, 2)).toEqual([...all])
    }
  })
})
