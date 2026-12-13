/**
 * linked-customers T4 (board 06, handoff 76 §5.4; S3-S5): «Posibles duplicados» — pairs grouped by
 * the strength of the match with the reason in words, a side-by-side compare with only readable
 * data, «Son el mismo» / «Son distintos» / «Abrir», «Vincular los N…» only for exact matches with a
 * confirmation, «Marcados como distintos» with «Deshacer», paging, empty / done / error states, and
 * the results in words (GROUP_CONFLICT, CUSTOMERS_DO_NOT_MATCH, 409, DECISION_NOT_FOUND).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerDuplicatesView from '../CustomerDuplicatesView.vue'
import type { InboxPair } from '../../interfaces/customer-links.types'

const api = vi.hoisted(() => ({ listDecisions: vi.fn(), resolveDecision: vi.fn(), undoDecision: vi.fn(), compareDecision: vi.fn() }))
vi.mock('../../api/customer-links.api', async (importOriginal) => ({ ...(await importOriginal<object>()), customerLinksApi: api }))
const customerApi = vi.hoisted(() => ({ getById: vi.fn() }))
vi.mock('../../api/customer.api', () => ({ customerApi }))
const grants = vi.hoisted(() => ({ set: new Set<string>(['read:Customer', 'update:Customer']) }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'centro',
    memberships: [{ id: 'centro', name: 'Sucursal Centro' }, { id: 'n', name: 'Sucursal Norte' }],
    switchTenant: vi.fn(),
    userCan: (action: string, subject: string) => grants.set.has(`${action}:${subject}`),
  }),
}))
const router = vi.hoisted(() => ({ push: vi.fn(async () => undefined), replace: vi.fn(async () => undefined) }))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => router,
  RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : \'/pos/customers\'"><slot /></a>' },
}))
const toast = vi.hoisted(() => ({ add: vi.fn() }))
vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({ ...(await importOriginal<object>()), useToast: () => toast }))
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const pair = (id: string, matchedBy: InboxPair['matchedBy'], over: Partial<InboxPair> = {}): InboxPair => ({
  id, status: 'PENDING', matchedBy,
  customer: { customerId: `c-${id}`, customerName: `Prueba LC ${id}` },
  other: { tenantId: 'n', name: 'Sucursal Norte', customerId: `o-${id}`, customerName: `Otro ${id}` },
  byName: 'Laura', at: '2026-12-12T10:00:00.000Z', ...over,
})
const carlos = pair('1', ['PHONE', 'EMAIL'])
const lucia = pair('2', ['PHONE', 'EMAIL'], { other: { tenantId: 'p', name: 'Sucursal Poniente', customerId: null, customerName: 'Lucía F.' } })
const patricia = pair('3', ['PHONE'])

let wrapper: VueWrapper | undefined
let queryClient: QueryClient
async function mountView() {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  wrapper = mountWithUApp(CustomerDuplicatesView, { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
  await flushPromises()
  return wrapper
}
const text = () => document.body.textContent ?? ''
const buttons = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].filter((el) => el.textContent?.trim() === label)
const rowOf = (id: string) => document.querySelector<HTMLElement>(`[data-testid="duplicate-pair"][data-id="${id}"]`)!
const inRow = (id: string, label: string) => [...rowOf(id).querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === label)!

beforeEach(() => {
  grants.set = new Set(['read:Customer', 'update:Customer'])
  for (const fn of Object.values(api)) fn.mockReset()
  api.listDecisions.mockImplementation(async ({ status }: { status: string }) =>
    status === 'PENDING' ? { items: [carlos, lucia, patricia], nextCursor: null } : { items: [], nextCursor: null },
  )
  api.resolveDecision.mockResolvedValue({ status: 'LINKED', groupId: 'g', decisionId: null })
  api.undoDecision.mockResolvedValue(undefined)
  customerApi.getById.mockReset()
  toast.add.mockReset()
  router.push.mockClear()
})
function unmountView() {
  wrapper?.vm.$root?.$?.appContext.app.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
}
afterEach(unmountView)

describe('CustomerDuplicatesView · Por revisar', () => {
  it('groups pairs by the strength of the match and says why in words; a branch without access shows name and branch only', async () => {
    await mountView()
    expect(api.listDecisions).toHaveBeenCalledWith({ status: 'PENDING', cursor: null })
    expect(text()).toContain('Posibles duplicados')
    expect(text()).toContain('Coinciden teléfono y correo')
    expect(text()).toContain('Solo el teléfono')
    expect(rowOf('1').textContent).toContain('Mismo teléfono')
    expect(rowOf('1').textContent).toContain('Mismo correo')
    expect(rowOf('2').textContent).toContain('Sucursal Poniente · sin acceso')
    expect(rowOf('2').textContent).toContain('Solo ves el nombre y la sucursal.')
  })

  it('«Son el mismo» resolves SAME and says the result in its place', async () => {
    await mountView()
    inRow('3', 'Son el mismo').click()
    await flushPromises()
    expect(api.resolveDecision).toHaveBeenCalledWith('3', 'SAME')
    expect(rowOf('3').textContent).toContain('Vinculados: Prueba LC 3 y Otro 3 (Sucursal Norte) ahora dicen «Mismo cliente».')
  })

  it('«Son distintos» resolves DISTINCT', async () => {
    await mountView()
    inRow('3', 'Son distintos').click()
    await flushPromises()
    expect(api.resolveDecision).toHaveBeenCalledWith('3', 'DISTINCT')
    expect(rowOf('3').textContent).toContain('Marcados como distintos')
  })

  it('refusals in words without «Reintentar»; a 409 race offers «Reintentar»', async () => {
    api.resolveDecision
      .mockRejectedValueOnce({ response: { status: 409, data: { code: 'GROUP_CONFLICT' } } })
      .mockRejectedValueOnce({ response: { status: 400, data: { code: 'CUSTOMERS_DO_NOT_MATCH' } } })
      .mockRejectedValueOnce({ response: { status: 404, data: { code: 'DECISION_NOT_FOUND' } } })
      .mockRejectedValueOnce({ response: { status: 409, data: { code: 'LINKED_CONCURRENT_UPDATE' } } })
    await mountView()
    inRow('1', 'Son el mismo').click()
    await flushPromises()
    expect(rowOf('1').textContent).toContain('dos clientes de la misma sucursal')
    expect(inRow('1', 'Reintentar')).toBeUndefined()
    inRow('2', 'Son distintos').click()
    await flushPromises()
    expect(rowOf('2').textContent).toContain('Ya no comparten teléfono ni correo')
    inRow('3', 'Son distintos').click()
    await flushPromises()
    expect(rowOf('3').textContent).toContain('Este par ya no está en la bandeja')
    unmountView()
    await mountView()
    inRow('3', 'Son el mismo').click()
    await flushPromises()
    expect(rowOf('3').textContent).toContain('Reintenta')
    expect(inRow('3', 'Reintentar')).toBeDefined()
  })

  it('«Comparar» reads the compare endpoint: both sides\' fields, short dates, no money', async () => {
    api.compareDecision.mockResolvedValue({
      decisionId: '3', status: 'PENDING', matchedBy: ['PHONE'],
      sides: [
        { tenantId: 'centro', branchName: 'Sucursal Centro', access: 'READ', customerId: 'c-3', customerName: 'Prueba LC 3',
          fields: { phone: { kind: 'value', phoneCountryCode: '52', phone: '5533017789' }, email: 'p@mail.mx', rfc: null, firstAddress: null, petsCount: 0, createdAt: '2024-06-02T18:00:00.000Z', lastPurchaseAt: null } },
        { tenantId: 'n', branchName: 'Sucursal Norte', access: 'READ', customerId: 'o-3', customerName: 'Otro 3',
          fields: { phone: { kind: 'redacted' }, email: 'otro@mail.mx', rfc: 'XAXX010101000', firstAddress: null, petsCount: 2, createdAt: '2025-01-10T18:00:00.000Z', lastPurchaseAt: '2026-11-20T18:00:00.000Z' } },
      ],
    })
    await mountView()
    inRow('3', 'Comparar').click()
    await flushPromises()
    expect(api.compareDecision).toHaveBeenCalledWith('3')
    expect(customerApi.getById).not.toHaveBeenCalled()
    const compare = rowOf('3').querySelector<HTMLElement>('[data-testid="duplicate-compare"]')!
    expect(compare.textContent).toContain('+52 55 3301 7789')
    expect(compare.textContent).toContain('Sin permiso para ver el teléfono')
    expect(compare.textContent).toContain('otro@mail.mx')
    expect(compare.textContent).toContain('XAXX010101000')
    expect(compare.textContent).toContain('2 activas')
    expect(compare.textContent).toContain('10 ene 2025')
    expect(compare.textContent).toContain('20 nov 2026')
    expect(compare.textContent).not.toContain('No visible desde aquí')
    expect(compare.textContent).not.toMatch(/\$/)
    expect(inRow('3', 'Abrir en Sucursal Norte')).toBeDefined()
  })

  it('«Comparar» with NONE there: name and branch only, the rest «No visible desde aquí»', async () => {
    api.compareDecision.mockResolvedValue({
      decisionId: '2', status: 'PENDING', matchedBy: ['PHONE', 'EMAIL'],
      sides: [
        { tenantId: 'centro', branchName: 'Sucursal Centro', access: 'READ', customerId: 'c-2', customerName: 'Prueba LC 2',
          fields: { phone: null, email: 'l@mail.mx', rfc: null, firstAddress: null, petsCount: null, createdAt: null, lastPurchaseAt: null } },
        { tenantId: 'p', branchName: 'Sucursal Poniente', access: 'NONE', customerId: null, customerName: 'Lucía F.', fields: null },
      ],
    })
    await mountView()
    inRow('2', 'Comparar').click()
    await flushPromises()
    const compare = rowOf('2').querySelector<HTMLElement>('[data-testid="duplicate-compare"]')!
    expect(compare.textContent).toContain('Lucía F.')
    expect(compare.textContent).toContain('No visible desde aquí')
    expect(compare.textContent).toContain('El mismo')
    expect([...rowOf('2').querySelectorAll('button')].some((el) => el.textContent?.includes('Abrir en'))).toBe(false)
  })

  it('a failed compare says so in words with «Reintentar»', async () => {
    api.compareDecision.mockRejectedValueOnce({ response: { status: 500 } })
    await mountView()
    inRow('3', 'Comparar').click()
    await flushPromises()
    expect(rowOf('3').textContent).toContain('No se pudo cargar la comparación')
    api.compareDecision.mockResolvedValueOnce({
      decisionId: '3', status: 'PENDING', matchedBy: ['PHONE'],
      sides: [
        { tenantId: 'centro', branchName: 'Sucursal Centro', access: 'READ', customerId: 'c-3', customerName: 'Prueba LC 3', fields: null },
        { tenantId: 'n', branchName: 'Sucursal Norte', access: 'NONE', customerId: null, customerName: 'Otro 3', fields: null },
      ],
    })
    inRow('3', 'Reintentar').click()
    await flushPromises()
    expect(api.compareDecision).toHaveBeenCalledTimes(2)
    expect(rowOf('3').querySelector('table')).not.toBeNull()
  })

  it('«Abrir» opens this branch\'s customer', async () => {
    await mountView()
    inRow('1', 'Abrir').click()
    expect(router.push).toHaveBeenCalledWith({ name: 'pos-customer-detail', params: { id: 'c-1' } })
  })

  it('bulk only for exact matches, with a confirmation that lets you remove a pair; then all done', async () => {
    await mountView()
    expect(buttons('Vincular los 2…')).toHaveLength(1)
    buttons('Vincular los 2…')[0]!.click()
    await flushPromises()
    expect(text()).toContain('¿Vincular 2 pares con teléfono y correo iguales?')
    expect(text()).toContain('2 de 2 seleccionados')
    const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')]
    options.find((el) => el.textContent?.includes('Lucía F.'))!.click()
    await flushPromises()
    expect(text()).toContain('1 de 2 seleccionados')
    buttons('Vincular 1 par')[0]!.click()
    await flushPromises()
    expect(api.resolveDecision).toHaveBeenCalledTimes(1)
    expect(api.resolveDecision).toHaveBeenCalledWith('1', 'SAME')
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'Vinculaste 1 par' }))
    inRow('2', 'Son distintos').click()
    inRow('3', 'Son distintos').click()
    await flushPromises()
    expect(text()).toContain('Revisaste los 3 pares')
    expect(text()).toContain('1 vinculado y 2 marcados como distintos.')
  })

  it('without update:Customer: no answers, and why in one line', async () => {
    grants.set = new Set(['read:Customer'])
    await mountView()
    expect(inRow('1', 'Son el mismo')).toBeUndefined()
    expect(buttons('Vincular los 2…')).toHaveLength(0)
    expect(text()).toContain('Para decidir hace falta el permiso «Editar clientes».')
  })

  it('pages with «Cargar más»', async () => {
    api.listDecisions
      .mockResolvedValueOnce({ items: [carlos], nextCursor: 'n2' })
      .mockResolvedValueOnce({ items: [patricia], nextCursor: null })
    await mountView()
    buttons('Cargar más')[0]!.click()
    await flushPromises()
    expect(api.listDecisions).toHaveBeenLastCalledWith({ status: 'PENDING', cursor: 'n2' })
    expect(rowOf('3')).toBeTruthy()
    expect(buttons('Cargar más')).toHaveLength(0)
  })

  it('empty and error states', async () => {
    api.listDecisions.mockResolvedValue({ items: [], nextCursor: null })
    await mountView()
    expect(text()).toContain('No hay posibles duplicados')
    unmountView()
    api.listDecisions.mockRejectedValueOnce({ response: { status: 500 } }).mockResolvedValueOnce({ items: [carlos], nextCursor: null })
    await mountView()
    expect(text()).toContain('No se pudieron cargar los posibles duplicados')
    buttons('Reintentar')[0]!.click()
    await flushPromises()
    expect(rowOf('1')).toBeTruthy()
  })
})

describe('CustomerDuplicatesView · Marcados como distintos', () => {
  it('lists distinct pairs with «Deshacer» (DELETE)', async () => {
    api.listDecisions.mockImplementation(async ({ status }: { status: string }) =>
      status === 'DISTINCT' ? { items: [{ ...patricia, status: 'DISTINCT' }], nextCursor: null } : { items: [], nextCursor: null },
    )
    await mountView()
    const tab = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((el) => el.textContent?.includes('Marcados como distintos'))!
    tab.click()
    await flushPromises()
    expect(api.listDecisions).toHaveBeenCalledWith({ status: 'DISTINCT', cursor: null })
    expect(rowOf('3').textContent).toContain('Prueba LC 3 ≠ Otro 3')
    expect(rowOf('3').textContent).toContain('marcado por Laura')
    inRow('3', 'Deshacer').click()
    await flushPromises()
    expect(api.undoDecision).toHaveBeenCalledWith('3')
    expect(rowOf('3').textContent).toContain('Se deshizo')
  })
})
