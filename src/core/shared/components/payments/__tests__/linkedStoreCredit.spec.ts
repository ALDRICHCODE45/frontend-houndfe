/**
 * linked-customers T3b (handoff 76 §9.7; Risk item 1, money): paying with store credit from several
 * linked branches. Sources come only from `linkedStoreCredit` (this branch first, then the others
 * in the server's order); the default fill takes this branch first; no part ever exceeds its
 * branch's available; the wire parts omit `sourceTenantId` for this branch (§9.7 «sin
 * sourceTenantId: como hoy») and carry it for the others; every refusal is read in words.
 */
import { describe, expect, it } from 'vitest'
import {
  fillStoreCreditSources,
  readLinkedStoreCreditError,
  storeCreditPartLabel,
  storeCreditSourceErrors,
  storeCreditSourceTenders,
  storeCreditSourcesOf,
  sumSourceParts,
} from '../linkedStoreCredit'

const linked = {
  totalAvailableCents: 52000,
  branches: [
    { tenantId: 'centro', name: 'Sucursal Centro', balanceCents: 35000, current: false },
    { tenantId: 'norte', name: 'Sucursal Norte', balanceCents: 17000, current: true },
    { tenantId: 'sur', name: 'Sucursal Sur', balanceCents: 0, current: false },
  ],
}

describe('storeCreditSourcesOf', () => {
  it('absent, null or malformed: null (the tender behaves exactly as on main)', () => {
    expect(storeCreditSourcesOf(undefined)).toBeNull()
    expect(storeCreditSourcesOf(null)).toBeNull()
    expect(storeCreditSourcesOf({ totalAvailableCents: 0, branches: [] })).toBeNull()
  })

  it('this branch first, then the others in the server order', () => {
    expect(storeCreditSourcesOf(linked)!.map((source) => source.tenantId)).toEqual(['norte', 'centro', 'sur'])
  })
})

describe('fillStoreCreditSources (default fill)', () => {
  const sources = storeCreditSourcesOf(linked)!

  it('takes this branch first, then the next ones, never more than each available', () => {
    expect(fillStoreCreditSources(10000, sources)).toEqual({ norte: 10000 })
    expect(fillStoreCreditSources(30000, sources)).toEqual({ norte: 17000, centro: 13000 })
    expect(fillStoreCreditSources(52000, sources)).toEqual({ norte: 17000, centro: 35000 })
  })

  it('never more than the sum of the availables (the rest is simply not covered)', () => {
    const parts = fillStoreCreditSources(90000, sources)
    expect(parts).toEqual({ norte: 17000, centro: 35000 })
    expect(sumSourceParts(parts)).toBe(52000)
  })

  it('zero or negative: nothing', () => {
    expect(fillStoreCreditSources(0, sources)).toEqual({})
    expect(fillStoreCreditSources(-5, sources)).toEqual({})
  })
})

describe('storeCreditSourceErrors', () => {
  const sources = storeCreditSourcesOf(linked)!

  it('a part above its branch available says that branch and its real available', () => {
    expect(storeCreditSourceErrors(sources, { norte: 17000, centro: 35001 })).toEqual({
      centro: 'Sucursal Centro tiene $350.00 disponibles.',
    })
    expect(storeCreditSourceErrors(sources, { norte: 17000 })).toEqual({})
  })
})

describe('storeCreditSourceTenders (wire parts, §9.7)', () => {
  const sources = storeCreditSourcesOf(linked)!

  it('this branch without sourceTenantId; others with it; zero parts dropped; sources order', () => {
    expect(storeCreditSourceTenders({ centro: 13000, norte: 17000, sur: 0 }, sources)).toEqual([
      { method: 'store_credit', amountCents: 17000 },
      { method: 'store_credit', amountCents: 13000, sourceTenantId: 'centro' },
    ])
  })

  it('only this branch: exactly the tender of main', () => {
    expect(storeCreditSourceTenders({ norte: 5000 }, sources)).toEqual([{ method: 'store_credit', amountCents: 5000 }])
  })

  it('a part of an unknown branch is never sent', () => {
    expect(storeCreditSourceTenders({ norte: 100, ghost: 500 }, sources)).toEqual([{ method: 'store_credit', amountCents: 100 }])
  })
})

describe('storeCreditPartLabel', () => {
  it('«Saldo a favor · Sucursal Centro $150.00»', () => {
    expect(storeCreditPartLabel('Sucursal Centro', 15000)).toBe('Saldo a favor · Sucursal Centro $150.00')
  })
})

describe('readLinkedStoreCreditError (refusals in words, never a retry)', () => {
  const sources = storeCreditSourcesOf(linked)!
  const http = (status: number, error: string, details?: Record<string, unknown>) => ({ response: { status, data: { error, ...(details ? { details } : {}) } } })

  it('422 STORE_CREDIT_INSUFFICIENT {tenantId, availableCents}: names the branch and its real available', () => {
    expect(readLinkedStoreCreditError(http(422, 'STORE_CREDIT_INSUFFICIENT', { tenantId: 'centro', availableCents: 9000 }), sources)).toEqual({
      code: 'STORE_CREDIT_INSUFFICIENT',
      tenantId: 'centro',
      availableCents: 9000,
      message: 'Sucursal Centro ya no tiene ese saldo a favor: tiene $90.00 disponibles. Ajusta el monto y vuelve a confirmar.',
    })
  })

  it('409 CONCURRENT_UPDATE_CONFLICT: nothing was charged, confirm again', () => {
    expect(readLinkedStoreCreditError(http(409, 'CONCURRENT_UPDATE_CONFLICT'), sources)).toMatchObject({
      code: 'CONCURRENT_UPDATE_CONFLICT',
      message: 'Otra operación usó el saldo a favor de este cliente al mismo tiempo. No se cobró nada: revisa los saldos y vuelve a confirmar.',
    })
  })

  it('the source refusals in words', () => {
    expect(readLinkedStoreCreditError(http(422, 'SHARED_STORE_CREDIT_DISABLED'), sources)?.message).toBe(
      'El saldo a favor compartido se apagó: ya solo puedes usar el saldo de esta sucursal. Ajusta el monto y vuelve a confirmar.',
    )
    expect(readLinkedStoreCreditError(http(422, 'STORE_CREDIT_SOURCE_NOT_LINKED', { tenantId: 'centro' }), sources)?.message).toBe(
      'Sucursal Centro ya no está vinculada con este cliente: quita esa parte y vuelve a confirmar.',
    )
    expect(readLinkedStoreCreditError(http(400, 'STORE_CREDIT_SOURCE_INVALID'), sources)?.message).toBe(
      'No se pudo usar el saldo de otra sucursal tal como se eligió. Revisa las sucursales y vuelve a confirmar.',
    )
    expect(readLinkedStoreCreditError(http(400, 'STORE_CREDIT_SOURCE_DUPLICATE'), sources)?.code).toBe('STORE_CREDIT_SOURCE_DUPLICATE')
  })

  it('a branch the sheet does not know reads generic; other errors are not linked refusals', () => {
    expect(readLinkedStoreCreditError(http(422, 'STORE_CREDIT_INSUFFICIENT', { tenantId: 'x', availableCents: 0 }), sources)?.message).toBe(
      'Una de las sucursales ya no tiene ese saldo a favor: tiene $0.00 disponibles. Ajusta el monto y vuelve a confirmar.',
    )
    expect(readLinkedStoreCreditError(http(422, 'PAYMENT_AMOUNT_INVALID'), sources)).toBeNull()
    expect(readLinkedStoreCreditError(new Error('net'), sources)).toBeNull()
  })
})
