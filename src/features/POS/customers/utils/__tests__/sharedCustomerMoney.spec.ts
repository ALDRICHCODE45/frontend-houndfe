// linked-customers T3a (handoff 76 §9.6, §9.7): the words of the shared credit and the per-branch
// store credit on the customer page.
import { describe, expect, it } from 'vitest'
import type { CustomerCreditBlock, LinkedStoreCredit } from '../../interfaces/customer.types'
import { linkedStoreCreditView, otherBranchSaleText, sharedCreditView } from '../sharedCustomerMoney'

const credit = (over: Partial<CustomerCreditBlock> = {}): CustomerCreditBlock => ({
  enabled: true,
  limitCents: 200000,
  days: 30,
  note: null,
  openDebtCents: 50000,
  overdueDebtCents: 0,
  availableCents: 150000,
  source: 'BRANCH',
  shared: {
    openDebtCents: 150000,
    overdueDebtCents: 20000,
    availableCents: 50000,
    branches: [
      { tenantId: 'centro', name: 'Sucursal Centro', openDebtCents: 100000, overdueDebtCents: 20000 },
    ],
  },
  ...over,
})

describe('sharedCreditView (§9.6)', () => {
  it('shows the group debt and the available against THIS branch limit', () => {
    const view = sharedCreditView(credit(), 'Sucursal Norte')!
    expect(view.title).toBe('Deuda en todas las sucursales vinculadas')
    expect(view.debt).toBe('$1,500.00')
    expect(view.overdue).toBe('Vencido: $200.00')
    expect(view.available).toBe('Disponible: $500.00 de $2,000.00')
    expect(view.limitNote).toBe('Límite de esta sucursal')
    expect(view.term).toBe('Plazo: 30 días')
  })

  it('lists this branch first («Aquí», its own debt) and then each readable branch', () => {
    const rows = sharedCreditView(credit(), 'Sucursal Norte')!.rows
    expect(rows).toEqual([
      { key: 'here', name: 'Sucursal Norte', here: true, debt: '$500.00', overdue: null },
      { key: 'centro', name: 'Sucursal Centro', here: false, debt: '$1,000.00', overdue: 'Vencido: $200.00' },
    ])
  })

  it('names the unreadable branches «Otras sucursales»', () => {
    const shared = { ...credit().shared!, branches: [{ tenantId: null, name: 'Otras sucursales', openDebtCents: 100000, overdueDebtCents: 0 }] }
    const rows = sharedCreditView(credit({ shared }), 'Sucursal Norte')!.rows
    expect(rows[1]).toEqual({ key: 'others', name: 'Otras sucursales', here: false, debt: '$1,000.00', overdue: null })
  })

  it('says how much the group debt passes this branch limit', () => {
    const shared = { ...credit().shared!, openDebtCents: 230000, availableCents: -30000 }
    const view = sharedCreditView(credit({ shared }), 'Sucursal Norte')!
    expect(view.overLimit).toBe('La deuda total pasa el límite de esta sucursal por $300.00')
    expect(view.available).toBe('Disponible: $0.00 de $2,000.00')
  })

  it('without a limit or with credit off says so and shows no limit note', () => {
    expect(sharedCreditView(credit({ limitCents: null }), 'Aquí')!.available).toBe('Sin límite de crédito')
    expect(sharedCreditView(credit({ limitCents: null }), 'Aquí')!.limitNote).toBeNull()
    expect(sharedCreditView(credit({ enabled: false }), 'Aquí')!.available).toBe('Sin crédito')
  })

  it('is null when the block has no `shared` (the card stays exactly as before)', () => {
    expect(sharedCreditView(credit({ shared: undefined }), 'Sucursal Norte')).toBeNull()
  })
})

// L13-F4: the available is the server's (§9.6: this branch's limit − the group debt, computed there).
// The fixtures below make the server's value differ from limit − debt on purpose: the FE must show
// the server's, never recompute it; an unknown available reads «—», never $0.00.
describe('sharedCreditView — the available is the server\'s (L13-F4)', () => {
  it('shows the server available even when it differs from limit − debt', () => {
    // limit $2,000.00 − debt $1,500.00 would be $500.00; the server says $123.45.
    const shared = { ...credit().shared!, availableCents: 12345 }
    expect(sharedCreditView(credit({ shared }), 'Sucursal Norte')!.available).toBe('Disponible: $123.45 de $2,000.00')
  })

  it('an unknown available (null) reads «—», not $0.00, and claims no excess', () => {
    const shared = { ...credit().shared!, availableCents: null }
    const view = sharedCreditView(credit({ shared }), 'Sucursal Norte')!
    expect(view.available).toBe('Disponible: — de $2,000.00')
    expect(view.available).not.toContain('$0.00')
    expect(view.overLimit).toBeNull()
  })

  it('the excess over the limit comes from the server available, not from debt − limit', () => {
    // debt $1,500.00 is under the $2,000.00 limit, but the server says the group is $75.00 over.
    const shared = { ...credit().shared!, availableCents: -7500 }
    expect(sharedCreditView(credit({ shared }), 'Sucursal Norte')!.overLimit).toBe(
      'La deuda total pasa el límite de esta sucursal por $75.00',
    )
  })
})

describe('linkedStoreCreditView (§9.7)', () => {
  const linked: LinkedStoreCredit = {
    totalAvailableCents: 30000,
    branches: [
      { tenantId: 'norte', name: 'Sucursal Norte', balanceCents: 10000, current: true },
      { tenantId: 'centro', name: 'Sucursal Centro', balanceCents: 20000, current: false },
    ],
  }

  it('gives the usable total and one row per branch, the current one marked', () => {
    expect(linkedStoreCreditView(linked)).toEqual({
      total: '$300.00',
      rows: [
        { tenantId: 'norte', name: 'Sucursal Norte', amount: '$100.00', here: true },
        { tenantId: 'centro', name: 'Sucursal Centro', amount: '$200.00', here: false },
      ],
    })
  })

  it('puts the current branch first even if the server did not', () => {
    const view = linkedStoreCreditView({ ...linked, branches: [...linked.branches].reverse() })
    expect(view.rows.map((row) => row.tenantId)).toEqual(['norte', 'centro'])
  })
})

describe('otherBranchSaleText (§9.7 ledger)', () => {
  it('names the branch of a sale made in another branch', () => {
    expect(otherBranchSaleText({ id: 's', folio: 'N-12', branch: { tenantId: 'norte', name: 'Sucursal Norte' } })).toBe(
      'Venta N-12 de Sucursal Norte',
    )
  })

  it('is null for an own sale', () => {
    expect(otherBranchSaleText({ id: 's', folio: 'C-1' })).toBeNull()
    expect(otherBranchSaleText(null)).toBeNull()
  })
})
