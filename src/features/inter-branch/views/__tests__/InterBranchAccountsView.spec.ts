// linked-customers T3a (handoff 76 §9.8): «Cuentas entre sucursales». Balances in the right direction
// («Sucursal Centro le debe $200.00 a Sucursal Norte», never the reverse), movements newest first with
// cursor paging and a sale link only when the sale is readable here, «Registrar liquidación» (record only,
// capped at the net, 422 and 403 in words), and the empty, loading and error states.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { InterBranchMovement } from '../../interfaces/interBranch.types'
import InterBranchAccountsView from '../InterBranchAccountsView.vue'

const api = vi.hoisted(() => ({ balances: vi.fn(), movements: vi.fn(), settle: vi.fn(), access: vi.fn() }))
vi.mock('../../api/interBranch.api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  interBranchApi: api,
}))
const settings = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/features/system/linked-customers-settings/api/linkedMoneySettings.api', () => ({
  linkedMoneySettingsApi: settings,
}))

const perms = vi.hoisted(() => ({ codes: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'norte',
    user: { id: 'user-1' },
    currentTenant: { id: 'norte', name: 'Sucursal Norte' },
    memberships: [{ id: 'norte', name: 'Sucursal Norte' }, { id: 'centro', name: 'Sucursal Centro' }],
    userCan: (action: string, subject: string) => perms.codes.has(`${action}:${subject}`),
  }),
}))

const CENTRO = { tenantId: 'centro', name: 'Sucursal Centro' }
const NORTE = { tenantId: 'norte', name: 'Sucursal Norte' }
const SUR = { tenantId: 'sur', name: 'Sucursal Sur' }
const BALANCE = { debtor: CENTRO, creditor: NORTE, netCents: 20000 }

const movement = (over: Partial<InterBranchMovement> = {}): InterBranchMovement => ({
  id: 'm-1', kind: 'USE', amountCents: 20000, debtor: CENTRO, creditor: NORTE,
  sale: { id: 's-1', folio: 'N-12' }, customer: { name: 'Prueba LC Ana' }, note: null,
  by: { id: 'u-1', name: 'Cajera Norte' }, at: '2026-12-12T16:00:00.000Z', ...over,
})

let wrapper: VueWrapper | undefined
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
async function mountView(queryClient = newClient()) {
  wrapper = mountWithUApp(InterBranchAccountsView, {
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } },
  })
  await flushPromises()
}
const q = (selector: string) => document.body.querySelector<HTMLElement>(selector)
const qa = (selector: string) => [...document.body.querySelectorAll<HTMLElement>(selector)]
const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
async function click(selector: string) {
  q(selector)!.click()
  await flushPromises()
}
async function type(selector: string, value: string) {
  const input = q(selector) as HTMLInputElement | HTMLTextAreaElement
  input.value = value
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new Event('blur'))
  await flushPromises()
}
const fail = (status: number, data: Record<string, unknown>) => Object.assign(new Error(String(status)), { response: { status, data } })

beforeEach(() => {
  document.body.innerHTML = ''
  perms.codes = new Set(['read:InterBranchBalance', 'create:InterBranchSettlement', 'read:Customer'])
  api.balances.mockReset().mockResolvedValue([BALANCE])
  api.movements.mockReset().mockResolvedValue({ items: [movement()], nextCursor: null })
  api.settle.mockReset()
  // L13-F1: without an answer of GET …/access the session check stays (as before).
  api.access.mockReset().mockRejectedValue(new Error('offline'))
  settings.get.mockReset().mockResolvedValue({ sharedStoreCredit: true, sharedCredit: false, updatedAt: null, updatedBy: null })
})
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
})

describe('balances', () => {
  it('reads «Sucursal Centro le debe $200.00 a Sucursal Norte», never the reverse', async () => {
    await mountView()
    expect(text('[data-testid="inter-branch-balance-sentence"]')).toBe('Sucursal Centro le debe $200.00 a Sucursal Norte')
    expect(text('[data-testid="inter-branch-balances"]')).not.toContain('Sucursal Norte le debe')
  })

  it('shows the empty state in words when no branch owes another', async () => {
    api.balances.mockResolvedValue([])
    api.movements.mockResolvedValue({ items: [], nextCursor: null })
    await mountView()
    expect(text('[data-testid="inter-branch-balances"]')).toContain('Ninguna sucursal le debe a otra')
  })

  it('says when shared store credit is off (nothing new will appear)', async () => {
    settings.get.mockResolvedValue({ sharedStoreCredit: false, sharedCredit: false, updatedAt: null, updatedBy: null })
    await mountView()
    expect(text('[data-testid="inter-branch-setting-note"]')).toContain('El saldo a favor compartido está apagado')
  })

  it('shows the error state with «Reintentar» when balances fail', async () => {
    api.balances.mockRejectedValueOnce(new Error('x'))
    await mountView()
    expect(text('[data-testid="inter-branch-balances"] [role="alert"]')).toContain('No se pudieron cargar los saldos')
    api.balances.mockResolvedValue([BALANCE])
    await click('[data-testid="inter-branch-balances"] [data-testid="empty-state-action"]')
    expect(text('[data-testid="inter-branch-balance-sentence"]')).toContain('le debe')
  })

  it('without read:InterBranchBalance shows the forbidden state and asks nothing', async () => {
    perms.codes = new Set(['read:Customer'])
    await mountView()
    expect(text('[data-testid="inter-branch-view"]')).toContain('No tienes acceso a las cuentas entre sucursales')
    expect(api.balances).not.toHaveBeenCalled()
  })
})

describe('movements', () => {
  it('lists the movement sentence in the right direction, who and when', async () => {
    await mountView()
    const row = text('[data-testid="inter-branch-movement"]')
    expect(row).toContain('Sucursal Norte usó $200.00 del saldo a favor de Sucursal Centro')
    expect(row).toContain('Ahora Sucursal Centro le debe esto a Sucursal Norte.')
    expect(row).toContain('Prueba LC Ana')
    expect(row).toContain('Cajera Norte')
  })

  it('links the sale only when it belongs to this branch (the selling branch)', async () => {
    api.movements.mockResolvedValue({
      items: [movement(), movement({ id: 'm-2', debtor: NORTE, creditor: CENTRO, sale: { id: 's-2', folio: 'C-7' } })],
      nextCursor: null,
    })
    await mountView()
    const [here, there] = qa('[data-testid="inter-branch-movement"]')
    expect(here!.querySelector('a')?.getAttribute('href')).toBe('/pos/ventas/s-1')
    expect(there!.querySelector('a')).toBeNull()
    expect(there!.textContent).toContain('Venta C-7 de Sucursal Centro')
  })

  it('pages with the cursor («Cargar más»)', async () => {
    api.movements.mockResolvedValueOnce({ items: [movement()], nextCursor: 'c2' })
    api.movements.mockResolvedValueOnce({ items: [movement({ id: 'm-3', kind: 'SETTLEMENT', amountCents: 5000, sale: null, customer: null })], nextCursor: null })
    await mountView()
    await click('[data-testid="inter-branch-movements-more"]')
    expect(api.movements).toHaveBeenLastCalledWith({ cursor: 'c2', tenantId: null })
    expect(qa('[data-testid="inter-branch-movement"]')).toHaveLength(2)
    expect(text('[data-testid="inter-branch-movements"]')).toContain('Sucursal Centro le pagó $50.00 a Sucursal Norte')
    expect(text('[data-testid="inter-branch-movements"]')).toContain('−$50.00')
  })

  it('«Ver movimientos» of a pair shows only that pair', async () => {
    api.balances.mockResolvedValue([BALANCE, { debtor: SUR, creditor: NORTE, netCents: 100 }])
    api.movements.mockResolvedValue({
      items: [movement(), movement({ id: 'm-9', debtor: SUR, creditor: NORTE })],
      nextCursor: null,
    })
    await mountView()
    await click('[data-testid="inter-branch-balance"]:first-child [data-testid="inter-branch-balance-movements"]')
    expect(qa('[data-testid="inter-branch-movement"]')).toHaveLength(1)
    expect(text('[data-testid="inter-branch-pair-filter"]')).toContain('Sucursal Centro y Sucursal Norte')
  })

  it('shows the empty state when there are no movements', async () => {
    api.movements.mockResolvedValue({ items: [], nextCursor: null })
    await mountView()
    expect(text('[data-testid="inter-branch-movements"]')).toContain('Sin movimientos')
  })
})

describe('«Registrar liquidación»', () => {
  async function openDialog() {
    await mountView()
    await click('[data-testid="inter-branch-balance-settle"]')
  }

  it('says it only records and does not move money, with the debt in the right direction', async () => {
    await openDialog()
    const dialog = text('[data-testid="inter-branch-settle-dialog"]')
    expect(dialog).toContain('Hoy Sucursal Centro le debe $200.00 a Sucursal Norte.')
    expect(dialog).toContain('Esto solo deja registrado el pago entre sucursales: no mueve dinero de ninguna caja ni saldo a favor de clientes.')
    expect(text('[role="dialog"] h2')).toBe('Registrar liquidación')
  })

  it('caps the amount at the net and blocks the submit with the reason', async () => {
    await openDialog()
    await type('input[data-testid="inter-branch-settle-amount"]', '300')
    expect(text('[data-testid="inter-branch-settle-dialog"]')).toContain('No puede pasar de $200.00, lo que Sucursal Centro le debe hoy a Sucursal Norte.')
    await click('[data-testid="inter-branch-settle-submit"]')
    expect(api.settle).not.toHaveBeenCalled()
  })

  it('records debtor → creditor with the amount and note, and says what is still owed', async () => {
    api.settle.mockResolvedValue({ movement: movement({ kind: 'SETTLEMENT', amountCents: 15000 }), netCents: 5000 })
    await openDialog()
    await type('input[data-testid="inter-branch-settle-amount"]', '150')
    await type('[data-testid="inter-branch-settle-note"]', 'Transferencia 12 dic')
    await click('[data-testid="inter-branch-settle-submit"]')
    expect(api.settle).toHaveBeenCalledWith({ debtorTenantId: 'centro', creditorTenantId: 'norte', amountCents: 15000, note: 'Transferencia 12 dic' })
    expect(text('[data-testid="inter-branch-settled"]')).toBe(
      'Se registró: Sucursal Centro le pagó $150.00 a Sucursal Norte. Todavía le debe $50.00.',
    )
  })

  it('422 SETTLEMENT_EXCEEDS_BALANCE is said in words, in the right direction', async () => {
    api.settle.mockRejectedValue(fail(422, { error: 'SETTLEMENT_EXCEEDS_BALANCE', netCents: 5000, details: { netCents: 5000 } }))
    await openDialog()
    await click('[data-testid="inter-branch-settle-submit"]')
    expect(text('[data-testid="inter-branch-settle-error"]')).toBe(
      'No se registró: hoy Sucursal Centro le debe $50.00 a Sucursal Norte y el monto pasa de eso. Revisa el monto.',
    )
  })

  it('403 names the permission and both branches', async () => {
    api.settle.mockRejectedValue(fail(403, { error: 'INSUFFICIENT_PERMISSIONS' }))
    await openDialog()
    await click('[data-testid="inter-branch-settle-submit"]')
    expect(text('[data-testid="inter-branch-settle-error"]')).toBe(
      'No se registró: necesitas el permiso «Registrar liquidaciones entre sucursales» en Sucursal Centro o en Sucursal Norte.',
    )
  })
})

// linked-customers fix unit (L13-F1, handoff 76 §9.8): the access signal opens the report (not the
// session branch's permission) and «Registrar liquidación» shows only for pairs whose debtor or
// creditor is in `canSettleIn`; the server stays the authority (its 403 is still said in words).
describe('access signal (GET /inter-branch/store-credit/access)', () => {
  const SUR_NORTE = { debtor: SUR, creditor: NORTE, netCents: 7000 }

  it('canRead true opens the report although the session branch lacks read:InterBranchBalance', async () => {
    perms.codes = new Set(['read:Customer'])
    api.access.mockResolvedValue({ canRead: true, readableTenantIds: ['centro'], canSettleIn: [] })
    await mountView()
    expect(text('[data-testid="inter-branch-balance-sentence"]')).toBe('Sucursal Centro le debe $200.00 a Sucursal Norte')
    expect(text('[data-testid="inter-branch-view"]')).not.toContain('No tienes acceso')
  })

  it('canRead false shows the forbidden state although the session branch has the permission', async () => {
    api.access.mockResolvedValue({ canRead: false, readableTenantIds: [], canSettleIn: ['norte'] })
    await mountView()
    expect(text('[data-testid="inter-branch-view"]')).toContain('No tienes acceso a las cuentas entre sucursales')
  })

  it('«Registrar liquidación» only on pairs whose debtor or creditor is in canSettleIn', async () => {
    api.balances.mockResolvedValue([BALANCE, SUR_NORTE])
    api.access.mockResolvedValue({ canRead: true, readableTenantIds: ['norte', 'centro'], canSettleIn: ['centro'] })
    await mountView()
    const rows = qa('[data-testid="inter-branch-balance"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.querySelector('[data-testid="inter-branch-balance-settle"]')).not.toBeNull()
    expect(rows[1]!.querySelector('[data-testid="inter-branch-balance-settle"]')).toBeNull()
  })

  it('the creditor alone in canSettleIn is enough', async () => {
    api.access.mockResolvedValue({ canRead: true, readableTenantIds: ['norte'], canSettleIn: ['norte'] })
    await mountView()
    expect(q('[data-testid="inter-branch-balance-settle"]')).not.toBeNull()
  })

  it('an empty canSettleIn hides it everywhere', async () => {
    api.access.mockResolvedValue({ canRead: true, readableTenantIds: ['norte'], canSettleIn: [] })
    await mountView()
    expect(q('[data-testid="inter-branch-balance-settle"]')).toBeNull()
  })

  // S6 (handoff 76 §9.8): a permission changed mid-session is seen when the report opens again; the
  // menu may keep its session answer, the view asks every time it opens.
  it('opening the view asks again (no session-long answer for the report)', async () => {
    const client = newClient()
    api.access.mockResolvedValue({ canRead: true, readableTenantIds: ['norte'], canSettleIn: [] })
    await mountView(client)
    expect(api.access).toHaveBeenCalledTimes(1)
    expect(text('[data-testid="inter-branch-view"]')).not.toContain('No tienes acceso')
    wrapper?.vm.$root?.$?.appContext.app.unmount()
    document.body.innerHTML = ''

    api.access.mockResolvedValue({ canRead: false, readableTenantIds: [], canSettleIn: [] })
    await mountView(client)
    expect(api.access).toHaveBeenCalledTimes(2)
    expect(text('[data-testid="inter-branch-view"]')).toContain('No tienes acceso a las cuentas entre sucursales')
  })

  it('without the signal (failed) it shows as before and the server decides (403 in words)', async () => {
    api.settle.mockRejectedValue(fail(403, { error: 'INSUFFICIENT_PERMISSIONS' }))
    await mountView()
    await click('[data-testid="inter-branch-balance-settle"]')
    await click('[data-testid="inter-branch-settle-submit"]')
    expect(text('[data-testid="inter-branch-settle-error"]')).toContain('necesitas el permiso')
  })
})

// L13-F2: after 422 SETTLEMENT_EXCEEDS_BALANCE the dialog takes the server's current net: «Hasta $…»
// and the cap follow it (never the stale net the list had).
describe('«Registrar liquidación» after the server says less is owed (L13-F2)', () => {
  it('refreshes «Hasta» and the cap from the 422 netCents', async () => {
    api.settle.mockRejectedValueOnce(fail(422, { error: 'SETTLEMENT_EXCEEDS_BALANCE', netCents: 5000, details: { netCents: 5000 } }))
    await mountView()
    await click('[data-testid="inter-branch-balance-settle"]')
    expect(text('[data-testid="inter-branch-settle-dialog"]')).toContain('Hasta $200.00.')
    await click('[data-testid="inter-branch-settle-submit"]')
    const dialog = text('[data-testid="inter-branch-settle-dialog"]')
    expect(dialog).toContain('Hoy Sucursal Centro le debe $50.00 a Sucursal Norte.')
    await type('input[data-testid="inter-branch-settle-amount"]', '50')
    expect(text('[data-testid="inter-branch-settle-dialog"]')).toContain('Hasta $50.00.')
    await type('input[data-testid="inter-branch-settle-amount"]', '60')
    expect(text('[data-testid="inter-branch-settle-dialog"]')).toContain('No puede pasar de $50.00')
    api.settle.mockResolvedValue({ movement: null, netCents: 0 })
    await type('input[data-testid="inter-branch-settle-amount"]', '50')
    await click('[data-testid="inter-branch-settle-submit"]')
    expect(api.settle).toHaveBeenLastCalledWith(expect.objectContaining({ amountCents: 5000 }))
  })

  it('a 422 that says nothing is owed any more blocks the submit', async () => {
    api.settle.mockRejectedValueOnce(fail(422, { error: 'SETTLEMENT_EXCEEDS_BALANCE', netCents: 0, details: { netCents: 0 } }))
    await mountView()
    await click('[data-testid="inter-branch-balance-settle"]')
    await click('[data-testid="inter-branch-settle-submit"]')
    expect(text('[data-testid="inter-branch-settle-error"]')).toBe('No se registró: hoy Sucursal Centro no le debe nada a Sucursal Norte.')
    await click('[data-testid="inter-branch-settle-submit"]')
    expect(api.settle).toHaveBeenCalledTimes(1)
  })
})

// L13-F3: a settle answer without a readable `netCents` never reads «Ya no le debe nada».
describe('settle answer without netCents (L13-F3)', () => {
  it('says what was recorded in neutral words and reloads the balances', async () => {
    api.settle.mockResolvedValue({ movement: null, netCents: null })
    await mountView()
    const balanceReads = api.balances.mock.calls.length
    await click('[data-testid="inter-branch-balance-settle"]')
    await type('input[data-testid="inter-branch-settle-amount"]', '150')
    await click('[data-testid="inter-branch-settle-submit"]')
    const said = text('[data-testid="inter-branch-settled"]')
    expect(said).toBe('Se registró: Sucursal Centro le pagó $150.00 a Sucursal Norte. Revisa arriba lo que queda pendiente.')
    expect(said).not.toContain('Ya no le debe nada')
    expect(api.balances.mock.calls.length).toBeGreaterThan(balanceReads)
  })
})
