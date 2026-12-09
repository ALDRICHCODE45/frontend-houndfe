import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ReceiptLineEditor from '../ReceiptLineEditor.vue'
import { outsideLine } from '../../utils/receipt-form'
import type { LineStatus } from '../../utils/receipt-checklist'

const props = (status: LineStatus) => ({
  modelValue: { ...outsideLine(null), name: 'Acondicionador' }, index: 0, context: { userId: 'u', tenantId: 't', ready: true, canReadProduct: true },
  messages: {}, settings: null, fromOrder: false, mobile: true, expanded: false, status,
  costChange: { kind: 'unknown' as const, current: null, percent: null }, policy: '' as const, receiptPolicyLabel: 'La de la sucursal',
})
// N2: a phone card waiting for its first quantity is not tinted as a problem; after an attempt it is.
describe('receipt line card tint', () => {
  it('stays plain while the empty quantity is neutral, and tints once it is an error', () => {
    const stubs = { global: { stubs: { ReceiptQuantityStepper: true, ReceiptLineDetail: true, Icon: true } } }
    expect(mount(ReceiptLineEditor, { props: props({ kind: 'invalid', tone: 'neutral', label: 'Sin cantidad' }), ...stubs }).get('li').classes()).not.toContain('is-flagged')
    expect(mount(ReceiptLineEditor, { props: props({ kind: 'invalid', tone: 'danger', label: 'Falta cantidad' }), ...stubs }).get('li').classes()).toContain('is-flagged')
  })
})
