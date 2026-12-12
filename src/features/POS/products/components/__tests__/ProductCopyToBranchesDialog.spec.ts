/**
 * linked-products T3 (S5, artboard 06 «Copiar a sucursales…»; handoff 75 §4.2–§4.3): copy the
 * selected products «Igual que aquí» to the chosen branches, stock 0 by default (a number per
 * branch only for one product), then a result per product and branch with «Reintentar» for failures.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductCopyToBranchesDialog from '../ProductCopyToBranchesDialog.vue'
import { productLinksApi } from '../../api/product-links.api'
import type { Product } from '../../interfaces/product.types'

vi.mock('../../api/product-links.api', () => ({ productLinksApi: { listBranches: vi.fn(), copy: vi.fn() } }))

const product = (id: string, name: string, over: Partial<Product> = {}): Product =>
  ({
    id,
    name,
    type: 'PRODUCT',
    sku: null,
    barcode: null,
    useStock: true,
    hasVariants: false,
    useLotsAndExpirations: false,
    soldInBulk: false,
    displayUnit: null,
    linkedBranchCount: 0,
    ...over,
  }) as Product

const arena = product('a', 'Arena 9 kg')
const shampoo = product('b', 'Shampoo de avena')

function mountDialog(products: Product[]) {
  return mountWithUApp(ProductCopyToBranchesDialog, {
    props: { open: true, products, currentBranchName: 'Sucursal Centro' },
    attachTo: document.body,
  })
}

const option = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((el) => el.textContent?.includes(name))!
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === label)
const results = () => [...document.querySelectorAll<HTMLElement>('[data-testid="copy-result"]')]
const result = (product: string, branch: string) =>
  results().find((el) => el.dataset.product === product && el.textContent?.includes(branch))!

beforeEach(() => {
  vi.mocked(productLinksApi.listBranches).mockReset().mockResolvedValue([
    { tenantId: 'n', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true },
    { tenantId: 's', name: 'Sucursal Sur', canRead: true, canCreate: true, canEdit: false },
    { tenantId: 'p', name: 'Sucursal Poniente', canRead: true, canCreate: false, canEdit: false },
  ])
  vi.mocked(productLinksApi.copy).mockReset()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductCopyToBranchesDialog', () => {
  it('one product to one branch reads in the singular, without «hasta»', async () => {
    mountDialog([arena])
    await flushPromises()
    option('Sucursal Norte').click()
    await flushPromises()
    expect(document.body.textContent).toContain('Se creará 1 producto en Sucursal Norte. Si ya está vinculado allí, se omite sin duplicarlo.')
    expect(document.body.textContent).not.toContain('hasta 1 producto')
  })

  it('the header never shrinks and leaves room for ✕ (390px live audit)', async () => {
    mountDialog([arena])
    await flushPromises()
    const header = document.querySelector<HTMLElement>('[role="dialog"] [data-slot="header"]')!
    expect(header.className).toContain('shrink-0')
    expect(header.className).toContain('pe-14')
  })
  it('offers the branches, disabling the ones without permission and saying why', async () => {
    mountDialog([arena, shampoo])
    await flushPromises()
    expect(productLinksApi.listBranches).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain('Copiar 2 productos a otras sucursales')
    expect(option('Sucursal Norte').getAttribute('aria-disabled')).not.toBe('true')
    expect(option('Sucursal Poniente').getAttribute('aria-disabled')).toBe('true')
    expect(option('Sucursal Poniente').textContent).toContain('Te falta el permiso «Crear productos» en Sucursal Poniente.')
    // Several products: no stock per branch, it says so.
    expect(document.querySelector('input[aria-label^="Stock inicial"]')).toBeNull()
    expect(document.body.textContent).toContain('Se copian sin stock (0)')
  })

  it('copies every product to every chosen branch and shows each result in words', async () => {
    vi.mocked(productLinksApi.copy).mockResolvedValue([
      {
        sourceProductId: 'a',
        groupId: 'g1',
        error: null,
        results: [
          { tenantId: 'n', status: 'SKIPPED', reason: 'ALREADY_LINKED', productId: 'x', conflictProductId: null, code: null, message: null },
          { tenantId: 's', status: 'FAILED', reason: 'UNEXPECTED' },
        ],
      },
      {
        sourceProductId: 'b',
        groupId: 'g2',
        error: null,
        results: [
          { tenantId: 'n', status: 'CREATED', productId: 'b-n', warnings: [] },
          { tenantId: 's', status: 'SKIPPED', reason: 'SKU_TAKEN', productId: null, conflictProductId: null, code: null, message: null },
        ],
      },
    ])
    const wrapper = mountDialog([arena, shampoo])
    await flushPromises()
    option('Sucursal Norte').click()
    await nextTick()
    option('Sucursal Sur').click()
    await nextTick()
    button('Copiar a 2 sucursales')!.click()
    await flushPromises()

    expect(productLinksApi.copy).toHaveBeenCalledWith([
      { sourceProductId: 'a', targets: [{ tenantId: 'n', mode: 'SAME' }, { tenantId: 's', mode: 'SAME' }] },
      { sourceProductId: 'b', targets: [{ tenantId: 'n', mode: 'SAME' }, { tenantId: 's', mode: 'SAME' }] },
    ])
    expect(result('a', 'Sucursal Norte').textContent).toContain('Ya estaba')
    expect(result('a', 'Sucursal Sur').textContent).toContain('Falló')
    expect(result('b', 'Sucursal Norte').textContent).toContain('Creado')
    expect(result('b', 'Sucursal Sur').textContent).toContain('SKU ya usado')
    // Retry only where it failed.
    expect(result('a', 'Sucursal Sur').querySelector('button')?.textContent).toContain('Reintentar')
    expect(result('b', 'Sucursal Sur').querySelector('button')).toBeNull()
    expect(result('a', 'Sucursal Norte').querySelector('button')).toBeNull()
    expect(wrapper.emitted('copied')).toHaveLength(1)

    vi.mocked(productLinksApi.copy).mockResolvedValueOnce([
      { sourceProductId: 'a', groupId: 'g1', error: null, results: [{ tenantId: 's', status: 'CREATED', productId: 'a-s', warnings: [] }] },
    ])
    result('a', 'Sucursal Sur').querySelector('button')!.click()
    await flushPromises()
    expect(productLinksApi.copy).toHaveBeenLastCalledWith([{ sourceProductId: 'a', targets: [{ tenantId: 's', mode: 'SAME' }] }])
    expect(result('a', 'Sucursal Sur').textContent).toContain('Creado')
  })

  it('asks for at least one branch before copying', async () => {
    mountDialog([arena])
    await flushPromises()
    button('Copiar')!.click()
    await flushPromises()
    expect(productLinksApi.copy).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Elige al menos una sucursal.')
  })

  it('one product may take its own stock per branch, in base units when sold in bulk', async () => {
    vi.mocked(productLinksApi.copy).mockResolvedValue([
      { sourceProductId: 'k', groupId: 'g', error: null, results: [{ tenantId: 'n', status: 'CREATED', productId: 'k-n', warnings: [] }] },
    ])
    mountDialog([product('k', 'Croqueta a granel', { soldInBulk: true, displayUnit: 'kg' })])
    await flushPromises()
    option('Sucursal Norte').click()
    await nextTick()
    button('Escribir por sucursal')!.click()
    await nextTick()
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Stock inicial en Sucursal Norte"]')!
    expect(input).not.toBeNull()
    input.value = '2.5'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    button('Copiar a 1 sucursal')!.click()
    await flushPromises()
    expect(productLinksApi.copy).toHaveBeenCalledWith([
      { sourceProductId: 'k', targets: [{ tenantId: 'n', mode: 'SAME', initialStock: 2500 }] },
    ])
  })
})
