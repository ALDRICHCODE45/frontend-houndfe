// linked-customers T3a (handoff 76 §9.4; board 07 provisional): «Clientes vinculados» under Sistema. Two
// independent switch rows, both off by default, each with its consequence and an example in the
// correct direction; a confirm dialog before turning each one on or off (what changes, what does not);
// PUT only that switch; 403 NO_PERMISSION_IN_ALL_BRANCHES in words; read-only without the permission.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import LinkedCustomerMoneySettingsView from '../LinkedCustomerMoneySettingsView.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('../../api/linkedMoneySettings.api', () => ({ linkedMoneySettingsApi: api }))

const perms = vi.hoisted(() => ({ codes: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'centro',
    currentTenant: { id: 'centro', name: 'Sucursal Centro' },
    memberships: [{ id: 'norte', name: 'Sucursal Norte' }, { id: 'centro', name: 'Sucursal Centro' }],
    userCan: (action: string, subject: string) => perms.codes.has(`${action}:${subject}`),
  }),
}))

const OFF = { sharedStoreCredit: false, sharedCredit: false, updatedAt: null, updatedBy: null }

let wrapper: VueWrapper | undefined
let queryClient: QueryClient
async function mountView() {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  wrapper = mountWithUApp(LinkedCustomerMoneySettingsView, {
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } },
  })
  await flushPromises()
}
const q = (selector: string) => document.body.querySelector<HTMLElement>(selector)
const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
async function click(selector: string) {
  q(selector)!.click()
  await flushPromises()
}
const fail403 = (branches: unknown[]) =>
  Object.assign(new Error('403'), { response: { status: 403, data: { error: 'NO_PERMISSION_IN_ALL_BRANCHES', branches } } })

beforeEach(() => {
  document.body.innerHTML = ''
  perms.codes = new Set(['read:Customer', 'update:LinkedCustomerMoneySettings'])
  api.get.mockReset().mockResolvedValue(OFF)
  api.put.mockReset()
})
afterEach(() => {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
})

describe('LinkedCustomerMoneySettingsView — reading', () => {
  it('shows two independent switches, both off by default, with no checkbox', async () => {
    await mountView()
    const store = q('[data-testid="linked-money-switch-sharedStoreCredit"]')!
    const credit = q('[data-testid="linked-money-switch-sharedCredit"]')!
    expect(store.getAttribute('role')).toBe('switch')
    expect(store.getAttribute('aria-checked')).toBe('false')
    expect(credit.getAttribute('aria-checked')).toBe('false')
    expect(document.body.querySelector('input[type="checkbox"]')).toBeNull()
  })

  it('explains each switch with an example in the correct direction (source owes seller)', async () => {
    await mountView()
    expect(text('[data-testid="linked-money-example-sharedStoreCredit"]')).toBe(
      'Ejemplo: si el cliente usa en Sucursal Centro $200.00 de su saldo de Sucursal Norte, Sucursal Norte le debe $200.00 a Sucursal Centro.',
    )
    expect(text('[data-testid="linked-money-view"]')).not.toContain('Sucursal Centro le debe')
    expect(text('[data-testid="linked-money-example-sharedCredit"]')).toContain('le quedan $500.00 disponibles')
  })

  it('says switching moves no money', async () => {
    await mountView()
    expect(text('[data-testid="linked-money-view"]')).toContain('no mueve dinero')
  })

  it('shows an error state with «Reintentar» when the setting does not load', async () => {
    api.get.mockRejectedValueOnce(new Error('x'))
    await mountView()
    expect(q('[role="alert"]')?.textContent).toContain('No se pudo cargar el ajuste')
  })
})

describe('LinkedCustomerMoneySettingsView — changing a switch', () => {
  it('asks first, then PUTs only that switch', async () => {
    api.put.mockResolvedValue({ ...OFF, sharedStoreCredit: true })
    await mountView()
    await click('[data-testid="linked-money-switch-sharedStoreCredit"]')
    expect(api.put).not.toHaveBeenCalled()
    const dialog = text('[data-testid="linked-money-confirm"]')
    expect(text('[role="dialog"] h2')).toBe('¿Prender el saldo a favor compartido?')
    expect(dialog).toContain('Qué cambia')
    expect(dialog).toContain('Qué no cambia')
    expect(dialog).toContain('si en Sucursal Centro se usa saldo de Sucursal Norte, Sucursal Norte le debe a Sucursal Centro')
    expect(dialog).toContain('Los saldos que ya existen se quedan en su sucursal: no se mueve ni se junta dinero.')
    await click('[data-testid="linked-money-confirm-submit"]')
    expect(api.put).toHaveBeenCalledWith({ sharedStoreCredit: true })
    expect(q('[data-testid="linked-money-switch-sharedStoreCredit"]')!.getAttribute('aria-checked')).toBe('true')
    expect(q('[data-testid="linked-money-switch-sharedCredit"]')!.getAttribute('aria-checked')).toBe('false')
    expect(text('[data-testid="linked-money-saved"]')).toBe('Guardado: saldo a favor compartido prendido.')
  })

  it('cancelling leaves the switch as it was and sends nothing', async () => {
    await mountView()
    await click('[data-testid="linked-money-switch-sharedCredit"]')
    await click('[data-testid="linked-money-confirm-cancel"]')
    expect(api.put).not.toHaveBeenCalled()
    expect(q('[data-testid="linked-money-switch-sharedCredit"]')!.getAttribute('aria-checked')).toBe('false')
  })

  it('asks before turning a switch off too', async () => {
    api.get.mockResolvedValue({ ...OFF, sharedCredit: true })
    api.put.mockResolvedValue(OFF)
    await mountView()
    await click('[data-testid="linked-money-switch-sharedCredit"]')
    expect(text('[role="dialog"] h2')).toBe('¿Apagar el crédito compartido?')
    await click('[data-testid="linked-money-confirm-submit"]')
    expect(api.put).toHaveBeenCalledWith({ sharedCredit: false })
  })

  it('403 NO_PERMISSION_IN_ALL_BRANCHES: says it in words in the dialog, nothing changes', async () => {
    api.put.mockRejectedValue(fail403([{ tenantId: 'norte', name: 'Sucursal Norte' }]))
    await mountView()
    await click('[data-testid="linked-money-switch-sharedStoreCredit"]')
    await click('[data-testid="linked-money-confirm-submit"]')
    expect(text('[data-testid="linked-money-confirm-error"]')).toBe(
      'No se guardó: para cambiar este ajuste necesitas el permiso «Cambiar si el crédito y el saldo a favor se comparten» en todas las sucursales activas. Te falta en Sucursal Norte.',
    )
    expect(q('[data-testid="linked-money-confirm-error"]')!.getAttribute('role')).toBe('alert')
    expect(q('[data-testid="linked-money-switch-sharedStoreCredit"]')!.getAttribute('aria-checked')).toBe('false')
  })
})

describe('LinkedCustomerMoneySettingsView — read only', () => {
  it('without update:LinkedCustomerMoneySettings the switches are disabled with the reason, and never ask', async () => {
    perms.codes = new Set(['read:Customer'])
    await mountView()
    const row = q('[data-testid="linked-money-switch-sharedStoreCredit"]')!
    expect(row.getAttribute('aria-disabled')).toBe('true')
    expect(text('[data-testid="linked-money-view"]')).toContain(
      'Solo lectura: para cambiarlo se necesita el permiso «Cambiar si el crédito y el saldo a favor se comparten» en todas las sucursales.',
    )
    await click('[data-testid="linked-money-switch-sharedStoreCredit"]')
    expect(q('[data-testid="linked-money-confirm"]')).toBeNull()
  })

  it('without read:Customer shows the forbidden state and asks nothing', async () => {
    perms.codes = new Set()
    await mountView()
    expect(text('[data-testid="linked-money-view"]')).toContain('No tienes acceso a este ajuste')
    expect(api.get).not.toHaveBeenCalled()
  })
})
