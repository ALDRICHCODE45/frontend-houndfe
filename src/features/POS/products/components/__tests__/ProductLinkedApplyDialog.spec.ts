/**
 * linked-products T4 (S4, S6; artboard 04): «¿Aplicar también en otras sucursales?» — the changes
 * with antes → ahora, one selectable row per branch with its live count, the own-value warning,
 * disabled branches with their reason, «Ver detalle» to exclude a key, the stock note, the
 * preference and the footer verbs; then the result per branch.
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

const preview: LinkedPreview = {
  groupId: 'g1',
  source: { values: { priceCents: 68900, purchaseCost: { mode: 'NET', netCents: 51200, grossCents: 0 }, minQuantity: 5 }, redacted: [] },
  branches: [
    {
      tenantId: 'norte',
      name: 'Norte',
      productId: 'p-n',
      access: 'EDIT',
      token: 'v1.n',
      skipReason: null,
      fields: {
        priceCents: { kind: 'value', value: 72000, sameAsSource: false },
        purchaseCost: { kind: 'redacted' },
        minQuantity: { kind: 'value', value: 5, sameAsSource: true },
      },
    },
    {
      tenantId: 'sur',
      name: 'Sur',
      productId: 'p-s',
      access: 'EDIT',
      token: 'v1.s',
      skipReason: null,
      fields: {
        priceCents: { kind: 'value', value: 68900, sameAsSource: true },
        purchaseCost: { kind: 'value', value: { mode: 'NET', netCents: 51200, grossCents: 0 }, sameAsSource: true },
        minQuantity: { kind: 'value', value: 5, sameAsSource: true },
      },
    },
    { tenantId: 'pon', name: 'Poniente', productId: null, access: 'NONE', token: null, skipReason: 'NOT_A_MEMBER', fields: {} },
  ],
}

let flow: LinkedApplyFlow
let queryClient: QueryClient
const save = vi.fn(async () => true)

function mountDialog() {
  const Host = defineComponent({
    setup() {
      flow = useLinkedApply({
        productId: () => 'p1',
        isLinked: () => true,
        currentBranchName: () => 'Centro',
        canReadCost: () => true,
      })
      return () => h(ProductLinkedApplyDialog, { flow })
    },
  })
  return mountWithUApp(Host, { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
}

const dialog = () => document.querySelector<HTMLElement>('[data-testid="linked-apply-dialog"]')!
const buttonByText = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === text)
const branchRow = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[data-testid="linked-apply-branch"]')].find((el) => el.textContent?.includes(name))!

async function openAsk() {
  mountDialog()
  const run = flow.run({
    changes: ['priceCents', 'purchaseCost', 'minQuantity'],
    after: { priceCents: 74900, purchaseCost: { mode: 'NET', netCents: 54000, grossCents: null }, minQuantity: 8 },
    save,
  })
  await flushPromises()
  // Wrapped: an async function returning the pending run would wait for it.
  return { run }
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  save.mockClear()
  api.preview.mockReset().mockResolvedValue(preview)
  api.getPreference.mockReset().mockResolvedValue({ applyMode: 'ASK' })
  api.setPreference.mockReset().mockImplementation(async (applyMode: string) => ({ applyMode }))
  api.apply.mockReset().mockResolvedValue([
    { tenantId: 'norte', status: 'APPLIED', applied: ['priceCents', 'minQuantity'], excluded: ['purchaseCost'], warnings: [] },
    { tenantId: 'sur', status: 'FAILED' },
  ])
})

afterEach(() => {
  document.body.innerHTML = ''
  queryClient.clear()
})

describe('ProductLinkedApplyDialog · ask', () => {
  it('the header never shrinks under a long body and leaves room for ✕ (390px live audit)', async () => {
    await openAsk()
    const header = document.querySelector<HTMLElement>('[role="dialog"] [data-slot="header"]')!
    expect(header.className).toContain('shrink-0')
    expect(header.className).toContain('pe-14')
  })

  it('shows the changes with antes → ahora and the stock note', async () => {
    await openAsk()
    expect(document.body.textContent).toContain('¿Aplicar también en otras sucursales?')
    expect(document.body.textContent).toContain('Este producto está vinculado en 3 sucursales más. Primero se guarda Centro')
    const changes = dialog().querySelector<HTMLElement>('[data-testid="linked-apply-changes"]')!
    expect(changes.textContent).toContain('Precio de venta')
    expect(changes.textContent).toContain('$689.00')
    expect(changes.textContent).toContain('$749.00')
    expect(dialog().textContent).toContain('El stock no cambia. Cada sucursal conserva el suyo')
  })

  it('one row per branch: EDIT selectable with its warning, the redacted cost, the disabled branch with its reason', async () => {
    await openAsk()
    expect(branchRow('Norte').textContent).toContain('Norte tiene precio propio: $720.00 → quedará $749.00')
    expect(branchRow('Poniente').closest('[role="option"]')!.getAttribute('aria-disabled')).toBe('true')
    expect(branchRow('Poniente').textContent).toContain('No perteneces a Poniente: se queda como está.')
    expect(dialog().textContent).toContain('2 de 3 sucursales')
  })

  it('footer verbs follow the selection', async () => {
    await openAsk()
    expect(buttonByText('Guardar solo en Centro')).toBeDefined()
    expect(buttonByText('Guardar y aplicar en 2 sucursales')).toBeDefined()
    branchRow('Sur').click()
    await flushPromises()
    expect(dialog().textContent).toContain('1 de 3 sucursales')
    expect(buttonByText('Guardar y aplicar en 1 sucursal')).toBeDefined()
  })

  it('«Ver detalle» excludes a single key for that branch', async () => {
    const { run } = await openAsk()
    buttonByText('Ver detalle de Norte')!.click()
    await flushPromises()
    const detail = document.querySelector<HTMLElement>('[data-testid="linked-apply-detail-norte"]')!
    expect(detail.textContent).toContain('Sin permiso para ver el costo en Norte: no se aplica ahí')
    const minSwitch = [...detail.querySelectorAll<HTMLElement>('[role="switch"]')].find((el) =>
      el.closest('[data-key]')?.getAttribute('data-key') === 'minQuantity',
    )!
    minSwitch.click()
    await flushPromises()
    buttonByText('Guardar y aplicar en 2 sucursales')!.click()
    await run
    await flushPromises()
    expect(api.apply).toHaveBeenCalledWith('p1', {
      changes: ['priceCents', 'purchaseCost', 'minQuantity'],
      targets: [
        { tenantId: 'norte', token: 'v1.n', excludeChanges: ['purchaseCost', 'minQuantity'] },
        { tenantId: 'sur', token: 'v1.s' },
      ],
    })
  })

  it('offers the four preference modes', async () => {
    await openAsk()
    const prefs = document.querySelector<HTMLElement>('[data-testid="linked-apply-preference"]')!
    expect([...prefs.querySelectorAll('[role="radio"]')].map((el) => el.querySelector('.hf-radio-card__title, strong, span')?.textContent?.trim() ?? el.textContent)).toHaveLength(4)
    expect(prefs.textContent).toContain('Preguntarme siempre')
    expect(prefs.textContent).toContain('Aplicar siempre en todas, salvo valores propios')
    expect(prefs.textContent).toContain('Aplicar siempre en todas (incluso valores propios)')
    expect(prefs.textContent).toContain('No preguntar')
  })
})

describe('ProductLinkedApplyDialog · result', () => {
  it('shows each branch result in words with «Reintentar» only where it failed', async () => {
    const { run } = await openAsk()
    buttonByText('Guardar y aplicar en 2 sucursales')!.click()
    await run
    await flushPromises()
    const results = document.querySelector<HTMLElement>('[data-testid="linked-apply-results"]')!
    expect(results.textContent).toContain('Centro')
    expect(results.textContent).toContain('Guardado')
    expect(results.textContent).toContain('Aplicado')
    expect(results.textContent).toContain('Precio de venta y Existencias mínimas. No se aplicó: Costo.')
    expect(results.textContent).toContain('Falló')
    expect(results.textContent).toContain('Omitido')
    expect(buttonByText('Reintentar en Sur')).toBeDefined()
    expect(buttonByText('Reintentar en Norte')).toBeUndefined()
  })
})
