/**
 * linked-products T6 (S4, S6): an already-saved edit (images button, variant modal session) reads
 * «Ahora no» / «Aplicar en N sucursales»; a SKU_TAKEN / BARCODE_TAKEN result offers «Aplicar sin el
 * SKU» / «Aplicar sin el código» for that branch only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { LinkedPreview } from '../../interfaces/product-links.types'
import { useLinkedApply, type LinkedApplyFlow } from '../../composables/useLinkedApply'
import ProductLinkedApplyDialog from '../ProductLinkedApplyDialog.vue'

vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ add: vi.fn() }),
}))
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const api = vi.hoisted(() => ({ preview: vi.fn(), apply: vi.fn(), getPreference: vi.fn(), setPreference: vi.fn() }))
vi.mock('../../api/product-links.api', () => ({ productLinksApi: api }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'u1' }, currentTenantId: 'centro' }),
}))

const changes = ['variant:k1:sku', 'variant:k1:barcode', 'variant:k1:minQuantity']
const preview: LinkedPreview = {
  groupId: 'g1',
  source: { values: { 'variant:k1:sku': 'S-NEW', 'variant:k1:barcode': '750', 'variant:k1:minQuantity': 3 }, redacted: [] },
  branches: [
    {
      tenantId: 'norte',
      name: 'Norte',
      productId: 'p-n',
      access: 'EDIT',
      token: 'v1.n',
      skipReason: null,
      fields: Object.fromEntries(changes.map((key) => [key, { kind: 'value' as const, value: null, sameAsSource: false }])),
    },
    {
      tenantId: 'sur',
      name: 'Sur',
      productId: 'p-s',
      access: 'EDIT',
      token: 'v1.s',
      skipReason: null,
      fields: Object.fromEntries(changes.map((key) => [key, { kind: 'value' as const, value: null, sameAsSource: false }])),
    },
  ],
}

let flow: LinkedApplyFlow
let queryClient: QueryClient

function mountDialog() {
  const Host = defineComponent({
    setup() {
      flow = useLinkedApply({ productId: () => 'p1', isLinked: () => true, currentBranchName: () => 'Centro', canReadCost: () => true })
      return () => h(ProductLinkedApplyDialog, { flow })
    },
  })
  return mountWithUApp(Host, { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
}

const buttonByText = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === text)

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  api.preview.mockReset().mockResolvedValue(preview)
  api.getPreference.mockReset().mockResolvedValue({ applyMode: 'ASK' })
  api.setPreference.mockReset().mockImplementation(async (applyMode: string) => ({ applyMode }))
  api.apply.mockReset().mockResolvedValueOnce([
    { tenantId: 'norte', status: 'SKIPPED', reason: 'SKU_TAKEN', code: null, message: null, fields: null },
    { tenantId: 'sur', status: 'SKIPPED', reason: 'BARCODE_TAKEN', code: null, message: null, fields: null },
  ])
})

afterEach(() => {
  document.body.innerHTML = ''
  queryClient.clear()
})

describe('ProductLinkedApplyDialog · T6', () => {
  it('an already-saved edit reads «Ahora no» / «Aplicar en N sucursales»', async () => {
    mountDialog()
    void flow.run({ changes, title: '¿Aplicar los cambios de Chico también en otras sucursales?', applyVerb: 'Aplicar en' })
    await flushPromises()
    expect(document.body.textContent).toContain('¿Aplicar los cambios de Chico también en otras sucursales?')
    expect(buttonByText('Ahora no')).toBeDefined()
    expect(buttonByText('Aplicar en 2 sucursales')).toBeDefined()
  })

  it('SKU_TAKEN offers «Aplicar sin el SKU» and BARCODE_TAKEN «Aplicar sin el código», for that branch only', async () => {
    mountDialog()
    const run = flow.run({ changes, applyVerb: 'Aplicar en' })
    await flushPromises()
    buttonByText('Aplicar en 2 sucursales')!.click()
    await run
    await flushPromises()
    expect(buttonByText('Aplicar sin el SKU')).toBeDefined()
    expect(buttonByText('Aplicar sin el código')).toBeDefined()

    api.apply.mockResolvedValueOnce([
      { tenantId: 'norte', status: 'APPLIED', applied: ['variant:k1:barcode', 'variant:k1:minQuantity'], excluded: ['variant:k1:sku'], warnings: [] },
    ])
    buttonByText('Aplicar sin el SKU')!.click()
    await flushPromises()
    expect(api.apply).toHaveBeenLastCalledWith('p1', {
      changes,
      targets: [{ tenantId: 'norte', excludeChanges: ['variant:k1:sku'] }],
    })
    const norte = document.querySelector<HTMLElement>('[data-testid="linked-apply-result"][data-tenant="norte"]')!
    expect(norte.textContent).toContain('Aplicado')
    expect(buttonByText('Aplicar sin el SKU')).toBeUndefined()
    expect(buttonByText('Aplicar sin el código')).toBeDefined()
  })

  it('an already-saved edit without a known «antes» shows only «Ahora» (no «1 imagen → 1 imagen»)', async () => {
    mountDialog()
    void flow.run({ changes, applyVerb: 'Aplicar en' })
    await flushPromises()
    const table = document.querySelector<HTMLElement>('[data-testid="linked-apply-changes"]')!
    expect(table.querySelector('thead')!.textContent).not.toContain('Antes')
    expect(table.textContent).not.toContain('→')
    expect(table.textContent).toContain('S-NEW')
  })

  it('UNCHANGED is not counted as applied: the summary says they already had those values', async () => {
    api.apply.mockReset().mockResolvedValueOnce([
      { tenantId: 'norte', status: 'UNCHANGED' },
      { tenantId: 'sur', status: 'UNCHANGED' },
    ])
    mountDialog()
    const run = flow.run({ changes, applyVerb: 'Aplicar en' })
    await flushPromises()
    buttonByText('Aplicar en 2 sucursales')!.click()
    await run
    await flushPromises()
    const results = document.querySelector<HTMLElement>('[data-testid="linked-apply-results"]')!
    expect(results.textContent).toContain('Centro ya estaba guardado. Se aplicó en 0 de 2 sucursales; 2 ya tenían esos mismos valores.')
  })
})
