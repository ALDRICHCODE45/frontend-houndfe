// T5 (S4, handoff 37 §2.3): Envíos Perros «Económica con Recolección» cannot be bought in v1.
import { describe, expect, it } from 'vitest'
import { clockTime, optionPurchaseBlockReason } from '../posOrderFormat'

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

describe('clockTime (T4k: «Patricia Gómez · 13:58»)', () => {
  it('formats a timestamp as 24 h local time and refuses what it cannot read', () => {
    expect(clockTime(new Date(2026, 11, 4, 13, 58).toISOString())).toBe('13:58')
    expect(clockTime(new Date(2026, 11, 4, 9, 5).toISOString())).toBe('09:05')
    expect(clockTime('nope')).toBeNull()
    expect(clockTime(null)).toBeNull()
  })
})
