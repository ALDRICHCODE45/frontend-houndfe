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

const api = vi.hoisted(() => ({ balances: vi.fn(), movements: vi.fn(), settle: vi.fn() }))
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
async function mountView() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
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
