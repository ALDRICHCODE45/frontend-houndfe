import { describe, it, expect } from 'vitest'
import type { PaymentMethodResponse, PaymentMethodTableRow } from '../../interfaces/payment-method.types'
import {
  buildPaymentMethodDeactivateDescription,
  buildPaymentMethodPermanentDeleteDescription,
  buildPaymentMethodRowActions,
} from '../payment-method-actions.utils'

function makeRow(overrides: Partial<PaymentMethodResponse> = {}): PaymentMethodTableRow {
  return {
    id: 'pm-1',
    tenantId: 'tenant-1',
    name: 'Mercado Pago',
    category: 'transfer',
    subtitle: 'Link',
    isActive: true,
    createdAt: '2024-01-15T00:00:00.000Z',
    updatedAt: '2024-05-15T00:00:00.000Z',
    ...overrides,
  }
}

describe('buildPaymentMethodDeactivateDescription (sdd custom-payment-methods S3A, REQ-PM-004)', () => {
  it('returns the Spanish copy that mentions the method name (REQ-PM-004)', () => {
    const row = makeRow({ name: 'Mercado Pago', isActive: true })
    const desc = buildPaymentMethodDeactivateDescription(row, [row])
    expect(desc).toContain('Mercado Pago')
    expect(desc).toContain('Ya no aparecerá al cobrar')
  })

  it('renders the base copy without last-active escalation when other active rows exist', () => {
    const rows: PaymentMethodTableRow[] = [
      makeRow({ id: 'a', name: 'Mercado Pago', isActive: true }),
      makeRow({ id: 'b', name: 'SPEI', isActive: true }),
    ]
    const desc = buildPaymentMethodDeactivateDescription(rows[0]!, rows)
    expect(desc).toContain('Mercado Pago')
    expect(desc).toContain('Ya no aparecerá al cobrar')
    expect(desc).not.toContain('único método activo')
  })
})

describe('buildPaymentMethodRowActions (REQ-PM-005/006, ADMIN-SISTEMA-07/-17)', () => {
  const labels = (ctx: Parameters<typeof buildPaymentMethodRowActions>[0]) =>
    buildPaymentMethodRowActions(ctx).map((action) => action.label)

  it('returns no actions when canUpdate=true and canDelete=false: "Editar" alone would repeat the row click', () => {
    expect(buildPaymentMethodRowActions({ canUpdate: true, canDelete: false })).toEqual([])
    expect(buildPaymentMethodRowActions({ canUpdate: true, canDelete: false, isActive: false })).toEqual([])
  })

  it('returns an empty array when neither permission is held (no ⋮)', () => {
    expect(buildPaymentMethodRowActions({ canUpdate: false, canDelete: false })).toEqual([])
  })

  it('lists Editar, Desactivar… and Eliminar definitivamente… (last) for an active method with both permissions', () => {
    const actions = buildPaymentMethodRowActions({ canUpdate: true, canDelete: true, isActive: true })
    expect(actions.map((action) => action.key)).toEqual(['edit', 'delete', 'permanent-delete'])
    expect(actions.map((action) => action.label)).toEqual(['Editar', 'Desactivar…', 'Eliminar definitivamente…'])
    expect(actions[1]!.destructive).toBe(true)
    expect(actions[2]!.destructive).toBe(true)
  })

  it('lists Desactivar… and Eliminar definitivamente… without update permission', () => {
    expect(labels({ canUpdate: false, canDelete: true })).toEqual(['Desactivar…', 'Eliminar definitivamente…'])
  })

  it('drops Desactivar… but keeps Eliminar definitivamente… for an inactive method', () => {
    expect(labels({ canUpdate: true, canDelete: true, isActive: false })).toEqual([
      'Editar',
      'Eliminar definitivamente…',
    ])
    expect(labels({ canUpdate: false, canDelete: true, isActive: false })).toEqual(['Eliminar definitivamente…'])
  })

  // REQ-PM-005 — reactivation lives in the edit slideover's isActive toggle.
  it('does NOT offer a "Reactivar" entry (REQ-PM-005)', () => {
    const flat = labels({ canUpdate: true, canDelete: true, isActive: false })
    expect(flat).not.toContain('Reactivar')
    expect(flat).not.toContain('Activar')
  })
})

describe('buildPaymentMethodPermanentDeleteDescription (ADMIN-SISTEMA-17)', () => {
  it('names the method and warns it cannot be undone', () => {
    const desc = buildPaymentMethodPermanentDeleteDescription(makeRow({ name: 'Prueba' }))
    expect(desc).toContain('«Prueba»')
    expect(desc).toContain('no se puede deshacer')
  })
})
