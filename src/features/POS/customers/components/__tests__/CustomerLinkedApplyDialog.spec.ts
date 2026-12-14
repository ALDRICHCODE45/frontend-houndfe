/**
 * linked-customers T4 (S2, S4, S5; board 05, handoff 76 §6): «¿Aplicar también en otras
 * sucursales?» for customers — antes → ahora, one selectable row per branch with the own-value
 * warning, disabled branches with the reason, «Ver detalle», the money note, the four preference
 * modes and the footer verbs; then the result per branch, where «Sin cambios» never counts as applied.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { CustomerLinkedPreview } from '../../interfaces/customer-links.types'
import { useCustomerLinkedApply, type CustomerLinkedApplyFlow } from '../../composables/useCustomerLinkedApply'
import CustomerLinkedApplyDialog from '../linked/CustomerLinkedApplyDialog.vue'

vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ add: vi.fn() }),
}))
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const api = vi.hoisted(() => ({ preview: vi.fn(), apply: vi.fn(), getPreference: vi.fn(), setPreference: vi.fn() }))
vi.mock('../../api/customer-links.api', async (importOriginal) => ({ ...(await importOriginal<object>()), customerLinksApi: api }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'u1' }, currentTenantId: 'centro' }),
}))

const preview: CustomerLinkedPreview = {
  groupId: 'g1',
  source: { values: { phone: { phoneCountryCode: '52', phone: '5512345678' }, comments: '…pide factura cada mes.' }, redacted: [] },
  branches: [
    {
      tenantId: 'norte', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Roberto', token: 'v1.n', skipReason: null,
      fields: {
        phone: { kind: 'value', value: { phoneCountryCode: '52', phone: '5512345678' }, sameAsSource: true },
        comments: { kind: 'value', value: 'Propias de Norte', sameAsSource: false },
      },
    },
    { tenantId: 'pon', name: 'Sucursal Poniente', access: 'NONE', customerId: null, customerName: 'Roberto', token: null, skipReason: 'NOT_A_MEMBER', fields: {} },
  ],
}

let flow: CustomerLinkedApplyFlow
let queryClient: QueryClient
const save = vi.fn(async () => true)

function mountDialog() {
  const Host = defineComponent({
    setup() {
      flow = useCustomerLinkedApply({ isLinked: () => true, currentBranchName: () => 'Sucursal Centro' })
      return () => h(CustomerLinkedApplyDialog, { flow })
    },
  })
  return mountWithUApp(Host, { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
}

const dialog = () => document.querySelector<HTMLElement>('[data-testid="customer-linked-apply-dialog"]')!
const buttonByText = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === text)
const branchRow = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[data-testid="customer-linked-apply-branch"]')].find((el) => el.textContent?.includes(name))!

async function openAsk() {
  mountDialog()
  const run = flow.run({
    customerId: 'c1',
    changes: ['phone', 'comments', 'creditEnabled'],
    after: { phone: { phoneCountryCode: '52', phone: '5581234400' }, comments: '…pide factura cada mes; entrega en sábado.' },
    save,
  })
  await flushPromises()
  return { run }
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  save.mockClear()
  api.preview.mockReset().mockResolvedValue(preview)
  api.getPreference.mockReset().mockResolvedValue({ applyMode: 'ASK' })
  api.setPreference.mockReset().mockImplementation(async (applyMode: string) => ({ applyMode }))
  api.apply.mockReset().mockResolvedValue([{ tenantId: 'norte', status: 'UNCHANGED' }])
})

afterEach(() => {
  document.body.innerHTML = ''
  queryClient.clear()
})

describe('CustomerLinkedApplyDialog · ask (board 05)', () => {
  it('says who is linked, the changes antes → ahora, never money, and keeps the header clear of ✕', async () => {
    await openAsk()
    expect(api.preview).toHaveBeenCalledWith('c1', ['phone', 'comments'])
    expect(document.body.textContent).toContain('¿Aplicar también en otras sucursales?')
    expect(document.body.textContent).toContain('Este cliente está vinculado en 2 sucursales más. Primero se guarda Sucursal Centro; después se aplica en las que elijas.')
    const changes = dialog().querySelector<HTMLElement>('[data-testid="customer-linked-apply-changes"]')!
    expect(changes.textContent).toContain('Teléfono')
    expect(changes.textContent).toContain('55 8123 4400')
    expect(changes.textContent).not.toContain('Crédito')
    expect(dialog().textContent).toContain('Saldos, crédito y ventas no cambian')
    const header = document.querySelector<HTMLElement>('[role="dialog"] [data-slot="header"]')!
    expect(header.className).toContain('shrink-0')
    expect(header.className).toContain('pe-14')
  })

  it('one row per branch: the own-value warning, and a disabled branch with its reason', async () => {
    await openAsk()
    expect(branchRow('Sucursal Norte').textContent).toContain('Sucursal Norte tiene un valor propio en «Notas»: Propias de Norte →')
    expect(branchRow('Sucursal Poniente').closest('[role="option"]')!.getAttribute('aria-disabled')).toBe('true')
    expect(branchRow('Sucursal Poniente').textContent).toContain('No perteneces a Sucursal Poniente: se queda como está.')
    expect(dialog().textContent).toContain('1 de 2 sucursales')
  })

  it('footer: «Guardar solo en Sucursal Centro» and one primary that follows the selection', async () => {
    await openAsk()
    expect(buttonByText('Guardar solo en Sucursal Centro')).toBeDefined()
    expect(buttonByText('Guardar y aplicar en 1 sucursal')).toBeDefined()
    branchRow('Sucursal Norte').click()
    await flushPromises()
    expect(buttonByText('Elige una sucursal')!.disabled).toBe(true)
  })

  it('«Ver detalle» excludes a single field for that branch', async () => {
    const { run } = await openAsk()
    buttonByText('Ver detalle de Sucursal Norte')!.click()
    await flushPromises()
    const detail = document.querySelector<HTMLElement>('[data-testid="customer-linked-apply-detail-norte"]')!
    const notes = [...detail.querySelectorAll<HTMLElement>('[role="switch"]')].find((el) => el.closest('[data-key]')?.getAttribute('data-key') === 'comments')!
    notes.click()
    await flushPromises()
    buttonByText('Guardar y aplicar en 1 sucursal')!.click()
    await run
    await flushPromises()
    expect(api.apply).toHaveBeenCalledWith('c1', { changes: ['phone', 'comments'], targets: [{ tenantId: 'norte', token: 'v1.n', excludeChanges: ['comments'] }] })
  })

  it('offers the four preference modes', async () => {
    await openAsk()
    const prefs = document.querySelector<HTMLElement>('[data-testid="customer-linked-apply-preference"]')!
    expect(prefs.querySelectorAll('[role="radio"]')).toHaveLength(4)
    expect(prefs.textContent).toContain('Cuando guardes un cliente vinculado')
    expect(prefs.textContent).toContain('Aplicar siempre en todas, salvo valores propios')
  })
})

describe('CustomerLinkedApplyDialog · result', () => {
  it('UNCHANGED is never counted as applied', async () => {
    const { run } = await openAsk()
    buttonByText('Guardar y aplicar en 1 sucursal')!.click()
    await run
    await flushPromises()
    const results = document.querySelector<HTMLElement>('[data-testid="customer-linked-apply-results"]')!
    expect(results.textContent).toContain('Sucursal Centro quedó guardado. Se aplicó en 0 de 2 sucursales; 1 ya tenía esos mismos valores.')
    expect(results.textContent).toContain('Sin cambios')
    expect(results.textContent).toContain('Omitido')
    expect(results.textContent).toContain('Cada cambio queda en el historial del cliente de su sucursal.')
    expect(buttonByText('Listo')).toBeDefined()
  })
})
