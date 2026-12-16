// ODD move-user-customer T4 (doc 76 + backend 2cd79164..d3087167): a linked branch whose customer was
// moved is not chosen and is said in words, in the dialog row and in the result. Other reasons pinned.
import { describe, expect, it } from 'vitest'
import type { CustomerLinkedPreview } from '../../interfaces/customer-links.types'
import { buildCustomerApplyRows, customerApplyResultView } from '../customerLinkedApply'

const preview = (skipReason: CustomerLinkedPreview['branches'][number]['skipReason']): CustomerLinkedPreview => ({
  groupId: 'g',
  source: { values: { comments: 'a' }, redacted: [] },
  branches: [{ tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Prueba', token: null, skipReason, fields: {} }],
})
const rowFor = (reason: CustomerLinkedPreview['branches'][number]['skipReason']) =>
  buildCustomerApplyRows(preview(reason), { changes: ['comments'], after: { comments: 'b' } })[0]!

describe('CUSTOMER_MOVED in the linked-edit dialog', () => {
  it('the row is not selectable and says the customer moved away from there', () => {
    const row = rowFor('CUSTOMER_MOVED')
    expect(row.selectable).toBe(false)
    expect(row.reason).toBe('En Sucursal Norte este cliente se movió a otra sucursal: no se edita allí y se queda como está.')
  })
  it('pins the other reasons', () => {
    expect(rowFor('NOT_A_MEMBER').reason).toBe('No perteneces a Sucursal Norte: se queda como está.')
    expect(rowFor('TENANT_INACTIVE').reason).toBe('Sucursal Norte está inactiva: se queda como está.')
    expect(rowFor('NO_PERMISSION').reason).toBe('No tienes permiso para editar clientes en Sucursal Norte: se queda como está.')
    expect(rowFor(null).reason).toBeNull()
  })
  it('the apply result says it in words, never «Sin permiso»', () => {
    const view = customerApplyResultView({ tenantId: 'n', status: 'SKIPPED', reason: 'CUSTOMER_MOVED', code: null, fields: null }, 'Sucursal Norte')
    expect(view.badge).toBe('Se movió')
    expect(view.text).toBe('En Sucursal Norte este cliente se movió a otra sucursal; no se cambió allí.')
    expect(view.tone).toBe('neutral')
    const permission = customerApplyResultView({ tenantId: 'n', status: 'SKIPPED', reason: 'NO_PERMISSION', code: null, fields: null }, 'Sucursal Norte')
    expect(permission.badge).toBe('Sin permiso')
  })
})
