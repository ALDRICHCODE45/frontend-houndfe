/**
 * linked-products T5 (S5; handoff 75 §6.5): the «No son el mismo» decisions of one product, shown in
 * its detail with «Deshacer». Hidden when there are none.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductLinkDismissals from '../ProductLinkDismissals.vue'
import { productLinksApi } from '../../api/product-links.api'

vi.mock('../../api/product-links.api', () => ({ productLinksApi: { listDismissals: vi.fn(), undoDismissal: vi.fn() } }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => ({ currentTenantId: 'centro' }) }))

const api = vi.mocked(productLinksApi)

let client: QueryClient
function mountSection() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return mountWithUApp(ProductLinkDismissals, {
    props: { productId: 'p1' },
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
  })
}

const text = () => document.body.textContent ?? ''
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === label)

beforeEach(() => {
  vi.clearAllMocks()
  api.listDismissals.mockReset()
  api.undoDismissal.mockReset()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductLinkDismissals', () => {
  it('shows nothing when the product has no dismissals', async () => {
    api.listDismissals.mockResolvedValue([])
    mountSection()
    await flushPromises()
    expect(api.listDismissals).toHaveBeenCalledWith('p1')
    expect(document.querySelector('[data-testid="link-dismissals"]')).toBeNull()
  })

  it('lists each decision with who, and only the branch when the other product is hidden', async () => {
    api.listDismissals.mockResolvedValue([
      { id: 'd1', other: { tenantId: 'norte', branchName: 'Sucursal Norte', productId: 'n1', productName: 'Arena 9kg' }, byName: 'Laura Méndez', at: '2026-12-10T15:00:00.000Z' },
      { id: 'd2', other: { tenantId: 'sur', branchName: 'Sucursal Sur', productId: null, productName: null }, byName: null, at: null },
    ])
    mountSection()
    await flushPromises()
    expect(text()).toContain('No son el mismo')
    expect(text()).toContain('Arena 9kg')
    expect(text()).toContain('Sucursal Norte')
    expect(text()).toContain('Descartado por Laura Méndez')
    expect(text()).toContain('Un producto de Sucursal Sur')
  })

  it('«Deshacer» deletes the dismissal and reloads the list', async () => {
    api.listDismissals
      .mockResolvedValueOnce([{ id: 'd1', other: { tenantId: 'norte', branchName: 'Sucursal Norte', productId: 'n1', productName: 'Arena 9kg' }, byName: null, at: null }])
      .mockResolvedValueOnce([])
    api.undoDismissal.mockResolvedValue()
    mountSection()
    await flushPromises()
    button('Deshacer')!.click()
    await flushPromises()
    expect(api.undoDismissal).toHaveBeenCalledWith('d1')
    expect(api.listDismissals).toHaveBeenCalledTimes(2)
    expect(document.querySelector('[data-testid="link-dismissals"]')).toBeNull()
  })

  it('«Deshacer» marks the branch link history stale (T7 verify L3)', async () => {
    api.listDismissals
      .mockResolvedValueOnce([{ id: 'd1', other: { tenantId: 'norte', branchName: 'Sucursal Norte', productId: 'n1', productName: 'Arena 9kg' }, byName: null, at: null }])
      .mockResolvedValueOnce([])
    api.undoDismissal.mockResolvedValue()
    mountSection()
    const spy = vi.spyOn(client, 'invalidateQueries')
    await flushPromises()
    button('Deshacer')!.click()
    await flushPromises()
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['products', 'centro', 'link-history'] }))
  })

  it('403 on undo says which permission is missing', async () => {
    api.listDismissals.mockResolvedValue([{ id: 'd1', other: { tenantId: 'norte', branchName: 'Sucursal Norte', productId: null, productName: null }, byName: null, at: null }])
    api.undoDismissal.mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 403, data: { error: 'NO_PERMISSION' } } }))
    mountSection()
    await flushPromises()
    button('Deshacer')!.click()
    await flushPromises()
    expect(text()).toContain('Te falta el permiso «Ver productos» en Sucursal Norte. No se deshizo.')
  })
})
