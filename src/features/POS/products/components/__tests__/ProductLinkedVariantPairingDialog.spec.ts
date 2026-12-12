/**
 * linked-products T5 (S5; handoff 75 §6.3): «Emparejar variantes» for one linked branch: each variant
 * here → a variant there or «Sin pareja»; only the changes are sent (null unpairs); 409
 * LINKED_CONCURRENT_UPDATE says so and offers «Volver a intentar» with the same body; 403 in words.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductLinkedVariantPairingDialog from '../ProductLinkedVariantPairingDialog.vue'
import { productLinksApi } from '../../api/product-links.api'
import type { PairingModel } from '../../utils/linkedVariantPairing'

vi.mock('../../api/product-links.api', () => ({ productLinksApi: { pairVariants: vi.fn() } }))

const model: PairingModel = {
  here: [
    { variantId: 'v1', name: 'Chico / Azul', detail: 'SKU AR-S' },
    { variantId: 'v2', name: 'Grande / Rojo', detail: null },
  ],
  there: [
    { variantId: 'w1', name: 'Chico / Azul', detail: 'SKU AR-S · 3 en stock' },
    { variantId: 'w2', name: 'Grande Rojo', detail: '4 en stock' },
  ],
  initial: { v1: 'w1', v2: null },
}

function mountDialog() {
  return mountWithUApp(ProductLinkedVariantPairingDialog, {
    props: {
      open: true,
      productId: 'p1',
      productName: 'Arnés',
      currentBranchName: 'Centro',
      branches: [{ tenantId: 'norte', name: 'Norte', model }],
    },
    attachTo: document.body,
  })
}

const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === label)
const httpError = (status: number, data: Record<string, unknown> = {}) => Object.assign(new Error('http'), { response: { status, data } })

type Wrapper = ReturnType<typeof mountDialog>
function choose(wrapper: Wrapper, hereName: string, value: string) {
  const select = wrapper
    .findAllComponents({ name: 'Select' })
    .find((item) => String((item.vm.$attrs as Record<string, unknown>)['aria-label'] ?? '').includes(hereName))
  if (!select) throw new Error(`no select for ${hereName}`)
  select.vm.$emit('update:modelValue', value)
}

beforeEach(() => vi.mocked(productLinksApi.pairVariants).mockReset())
afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductLinkedVariantPairingDialog', () => {

  it('the header never shrinks and leaves room for ✕ (390px live audit)', async () => {
    mountDialog()
    await flushPromises()
    const header = document.querySelector<HTMLElement>('[role="dialog"] [data-slot="header"]')!
    expect(header.className).toContain('shrink-0')
    expect(header.className).toContain('pe-14')
  })
  it('lists each variant here with its current pair there and the second line', async () => {
    mountDialog()
    await flushPromises()
    expect(document.body.textContent).toContain('Emparejar variantes con Norte')
    expect(document.body.textContent).toContain('Chico / Azul')
    expect(document.body.textContent).toContain('SKU AR-S')
    expect(document.body.textContent).toContain('Grande / Rojo')
    expect(document.body.textContent).toContain('Emparejar no cambia ningún dato ni el stock')
  })

  it('sends only the changes, unpairing with null first', async () => {
    vi.mocked(productLinksApi.pairVariants).mockResolvedValue({ variants: [] })
    const wrapper = mountDialog()
    await flushPromises()
    choose(wrapper, 'Grande / Rojo', 'w1')
    await flushPromises()
    button('Guardar parejas')!.click()
    await flushPromises()
    expect(productLinksApi.pairVariants).toHaveBeenCalledWith('p1', [
      { variantId: 'v1', tenantId: 'norte', targetVariantId: null },
      { variantId: 'v2', tenantId: 'norte', targetVariantId: 'w1' },
    ])
    expect(wrapper.emitted('saved')).toEqual([['norte']])
  })

  it('«Sin pareja» unpairs', async () => {
    vi.mocked(productLinksApi.pairVariants).mockResolvedValue({ variants: [] })
    const wrapper = mountDialog()
    await flushPromises()
    choose(wrapper, 'Chico / Azul', '__none__')
    await flushPromises()
    button('Guardar parejas')!.click()
    await flushPromises()
    expect(productLinksApi.pairVariants).toHaveBeenCalledWith('p1', [{ variantId: 'v1', tenantId: 'norte', targetVariantId: null }])
  })

  it('409 LINKED_CONCURRENT_UPDATE: says nothing was saved and «Volver a intentar» sends the same body', async () => {
    vi.mocked(productLinksApi.pairVariants)
      .mockRejectedValueOnce(httpError(409, { error: 'LINKED_CONCURRENT_UPDATE', code: 'LINKED_CONCURRENT_UPDATE' }))
      .mockResolvedValueOnce({ variants: [] })
    const wrapper = mountDialog()
    await flushPromises()
    choose(wrapper, 'Grande / Rojo', 'w2')
    await flushPromises()
    button('Guardar parejas')!.click()
    await flushPromises()
    expect(document.body.textContent).toContain('Alguien más cambió estas parejas al mismo tiempo. No se guardó nada.')
    expect(wrapper.emitted('saved')).toBeUndefined()

    button('Volver a intentar')!.click()
    await flushPromises()
    expect(productLinksApi.pairVariants).toHaveBeenCalledTimes(2)
    expect(vi.mocked(productLinksApi.pairVariants).mock.calls[1]).toEqual(vi.mocked(productLinksApi.pairVariants).mock.calls[0])
    expect(wrapper.emitted('saved')).toEqual([['norte']])
  })

  it('403 without a code: says which permission and where', async () => {
    vi.mocked(productLinksApi.pairVariants).mockRejectedValueOnce(httpError(403, { message: 'Forbidden' }))
    const wrapper = mountDialog()
    await flushPromises()
    choose(wrapper, 'Grande / Rojo', 'w2')
    await flushPromises()
    button('Guardar parejas')!.click()
    await flushPromises()
    expect(document.body.textContent).toContain('Te falta el permiso «Editar productos» en Centro o en Norte. No se guardó nada.')
    expect(button('Volver a intentar')).toBeUndefined()
  })

  it('no changes: closes without a request', async () => {
    const wrapper = mountDialog()
    await flushPromises()
    button('Guardar parejas')!.click()
    await flushPromises()
    expect(productLinksApi.pairVariants).not.toHaveBeenCalled()
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })
})
