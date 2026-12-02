// T5 (S4, handoff 37 §2.3): Envíos Perros «Económica con Recolección» cannot be bought in v1.
import { describe, expect, it } from 'vitest'
import { optionPurchaseBlockReason } from '../posOrderFormat'

const base = { available: true, requiredAtPurchase: false }

describe('optionPurchaseBlockReason', () => {
  it('blocks an option whose pickup is required at purchase, with a reason', () => {
    const reason = optionPurchaseBlockReason({ pickup: { ...base, requiredAtPurchase: true } })
    expect(reason).toContain('recolección')
    expect(reason).toContain('Elige otra tarifa')
  })

  it('lets every other option through', () => {
    expect(optionPurchaseBlockReason({ pickup: base })).toBeNull()
    expect(optionPurchaseBlockReason({ pickup: { available: false, requiredAtPurchase: false } })).toBeNull()
    expect(optionPurchaseBlockReason({ pickup: null })).toBeNull()
  })
})
