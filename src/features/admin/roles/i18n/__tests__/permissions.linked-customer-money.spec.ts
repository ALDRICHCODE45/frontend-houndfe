import { describe, expect, it } from 'vitest'
import { getPermissionDescription, getPermissionLabel, getPermissionModule, getSubjectArea, getSubjectLabel } from '../permissions'

// linked-customers T3a (handoff 76 §8, §9.4, §9.8): the three phase-5 keys reach the role editor in
// Spanish, never as raw English keys, next to the customer money they govern.
describe('linked-customer money permissions in the role editor', () => {
  it.each([
    ['LinkedCustomerMoneySettings', 'Crédito y saldo a favor compartidos', 'customers'],
    ['InterBranchBalance', 'Cuentas entre sucursales', 'inter-branch-accounts'],
    ['InterBranchSettlement', 'Liquidaciones entre sucursales', 'inter-branch-accounts'],
  ])('names %s «%s» in «Ventas y clientes»', (subject, label, module) => {
    expect(getSubjectLabel(subject)).toBe(label)
    expect(getSubjectArea(subject).id).toBe('sales')
    expect(getPermissionModule(subject).id).toBe(module)
  })

  it.each([
    ['LinkedCustomerMoneySettings', 'update', 'Cambiar si el crédito y el saldo a favor se comparten'],
    ['InterBranchBalance', 'read', 'Ver lo que se deben las sucursales'],
    ['InterBranchSettlement', 'create', 'Registrar liquidaciones entre sucursales'],
  ])('labels %s:%s «%s» with a description', (subject, action, label) => {
    expect(getPermissionLabel(subject, action)).toBe(label)
    expect(getPermissionDescription(subject, action)).not.toBe('')
  })

  it('says the switch needs the permission in every branch and moves no money', () => {
    const text = getPermissionDescription('LinkedCustomerMoneySettings', 'update')
    expect(text).toMatch(/todas las sucursales/)
    expect(text).toMatch(/no mueve/)
  })

  it('says a settlement only records, it does not move money', () => {
    expect(getPermissionDescription('InterBranchSettlement', 'create')).toMatch(/no mueve/)
  })
})
