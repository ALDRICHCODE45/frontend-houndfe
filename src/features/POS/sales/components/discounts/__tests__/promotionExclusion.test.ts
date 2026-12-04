// ODD pos-sale-ux-redesign T4i (handoff 44 §6): removing an automatic promotion with a reason,
// the draft's `excludedPromotions` list and «Volver a aplicar».
import { describe, expect, it } from 'vitest'
import { excludedPromotionLabel, isPromotionApplied, readExcludedPromotions } from '../saleDiscounts'
import {
  PROMOTION_REMOVAL_REASONS,
  canRemovePromotion,
  NO_PROMOTION_REMOVAL,
  promotionRemovalFlow,
  promotionRemovalErrorMessage,
  promotionRestoreErrorMessage,
} from '../promotionRemoval'

function axiosError(status: number, data: unknown) {
  return Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } })
}

describe('readExcludedPromotions (handoff 44 §6.4)', () => {
  it('reads every entry with its actor and reason, oldest first as sent', () => {
    const sale = {
      excludedPromotions: [
        {
          promotionId: 'p-1',
          title: 'Regalo de bienvenida',
          scope: 'ORDER',
          excludedBy: { id: 'u-1', name: 'Ana López' },
          reason: 'Cliente no aplica',
          excludedAt: '2026-12-05T16:31:02.118Z',
        },
        { promotionId: 'p-2', title: '3 × 2 en latas', scope: 'LINE', excludedBy: null, reason: null, excludedAt: null },
      ],
    }
    expect(readExcludedPromotions(sale)).toEqual([
      {
        promotionId: 'p-1',
        title: 'Regalo de bienvenida',
        scope: 'ORDER',
        excludedByName: 'Ana López',
        reason: 'Cliente no aplica',
      },
      { promotionId: 'p-2', title: '3 × 2 en latas', scope: 'LINE', excludedByName: null, reason: null },
    ])
  })

  it('an old draft without the field, a non-array or junk entries yield an empty list', () => {
    expect(readExcludedPromotions({ id: 's-1' })).toEqual([])
    expect(readExcludedPromotions({ excludedPromotions: null })).toEqual([])
    expect(readExcludedPromotions({ excludedPromotions: 'x' })).toEqual([])
    expect(readExcludedPromotions(null)).toEqual([])
    expect(readExcludedPromotions({ excludedPromotions: [null, 3, { title: 'sin id' }] })).toEqual([])
  })

  it('a promotion that can no longer be read (null title and scope) gets a fallback title', () => {
    const [entry] = readExcludedPromotions({
      excludedPromotions: [{ promotionId: 'p-9', title: null, scope: null, excludedBy: null, reason: null }],
    })
    expect(entry).toEqual({
      promotionId: 'p-9',
      title: 'Promoción sin nombre',
      scope: null,
      excludedByName: null,
      reason: null,
    })
  })
})

describe('excludedPromotionLabel', () => {
  it('«Quitada: {title} · por {name}: "{reason}"» when a person removed it', () => {
    expect(
      excludedPromotionLabel({
        promotionId: 'p-1',
        title: 'Regalo de bienvenida',
        scope: 'ORDER',
        excludedByName: 'Ana López',
        reason: 'Cliente no aplica',
      }),
    ).toBe('Quitada: Regalo de bienvenida · por Ana López: "Cliente no aplica"')
  })

  it('«Quitada antes: {title}» for inherited entries without actor or reason', () => {
    expect(
      excludedPromotionLabel({ promotionId: 'p-2', title: '3 × 2', scope: 'LINE', excludedByName: null, reason: null }),
    ).toBe('Quitada antes: 3 × 2')
  })
})

describe('isPromotionApplied (restore outcome, §6.3)', () => {
  it('finds the promotion on the order or on a line', () => {
    expect(isPromotionApplied({ appliedOrderPromotion: { promotionId: 'p-1' }, items: [] }, 'p-1')).toBe(true)
    expect(
      isPromotionApplied({ appliedOrderPromotion: null, items: [{ appliedPromotion: { promotionId: 'p-2' } }] }, 'p-2'),
    ).toBe(true)
    expect(isPromotionApplied({ appliedOrderPromotion: null, items: [{ promotionId: 'p-3' }] }, 'p-3')).toBe(true)
  })

  it('is false when the promotion did not come back', () => {
    expect(isPromotionApplied({ appliedOrderPromotion: null, items: [{ appliedPromotion: null }] }, 'p-1')).toBe(false)
    expect(isPromotionApplied(undefined, 'p-1')).toBe(false)
  })
})

describe('promotionRemoval helpers', () => {
  it('offers the three quick reasons', () => {
    expect(PROMOTION_REMOVAL_REASONS).toEqual(['Cliente no aplica', 'Error de captura', 'Autorizado por gerente'])
  })

  // T4g (L20, handoff 44 §6.2): the draft's `method` decides the ✕.
  it('MANUAL is always removable; AUTOMATIC needs delete:SalePromotion; null is not a promotion', () => {
    const denied = { canRemoveAutomatic: false }
    const allowed = { canRemoveAutomatic: true }
    expect(canRemovePromotion('p-1', 'MANUAL', denied)).toBe(true)
    expect(canRemovePromotion('p-1', 'AUTOMATIC', denied)).toBe(false)
    expect(canRemovePromotion('p-1', 'AUTOMATIC', allowed)).toBe(true)
    expect(canRemovePromotion('p-1', null, allowed)).toBe(false)
    expect(canRemovePromotion(null, 'MANUAL', allowed)).toBe(false)
  })

  it('a draft without `method` keeps the automatic rule (permission + reason)', () => {
    expect(canRemovePromotion('p-1', undefined, { canRemoveAutomatic: false })).toBe(false)
    expect(canRemovePromotion('p-1', undefined, { canRemoveAutomatic: true })).toBe(true)
    expect(promotionRemovalFlow('MANUAL')).toBe('opt-out')
    expect(promotionRemovalFlow('AUTOMATIC')).toBe('exclusion')
    expect(promotionRemovalFlow(undefined)).toBe('exclusion')
  })

  it('the default gate allows no automatic removal', () => {
    expect(NO_PROMOTION_REMOVAL).toEqual({ canRemoveAutomatic: false })
  })

  it('maps the removal errors to Spanish', () => {
    expect(promotionRemovalErrorMessage(axiosError(403, { error: 'INSUFFICIENT_PERMISSIONS' }))).toBe(
      'No tienes permiso para quitar promociones automáticas. Pide a un gerente que la quite.',
    )
    expect(promotionRemovalErrorMessage(axiosError(403, { message: 'Forbidden resource' }))).toBe(
      'No tienes permiso para quitar promociones automáticas. Pide a un gerente que la quite.',
    )
    expect(
      promotionRemovalErrorMessage(axiosError(422, { error: 'PROMOTION_EXCLUSION_REASON_REQUIRED' })),
    ).toBe('Escribe el motivo para quitar la promoción (de 3 a 200 caracteres).')
    expect(promotionRemovalErrorMessage(axiosError(422, { error: 'PROMOTION_NOT_FOUND' }))).toBe(
      'Esta promoción ya no existe. Actualiza la venta.',
    )
    expect(promotionRemovalErrorMessage(axiosError(400, { message: ['reason must be…'] }))).toBe(
      'Escribe el motivo para quitar la promoción (de 3 a 200 caracteres).',
    )
    expect(promotionRemovalErrorMessage(new Error('Network Error'))).toBe(
      'No se pudo quitar la promoción. Revisa tu conexión e intenta de nuevo.',
    )
  })

  it('maps the restore errors to Spanish', () => {
    expect(promotionRestoreErrorMessage(axiosError(403, { message: 'Forbidden resource' }))).toBe(
      'No tienes permiso para volver a aplicar promociones.',
    )
    expect(promotionRestoreErrorMessage(new Error('Network Error'))).toBe(
      'No se pudo volver a aplicar la promoción. Revisa tu conexión e intenta de nuevo.',
    )
  })
})
