/** linked-products T2 (S3, artboard 07 «Resultado con falla parcial»): per-branch results and «Reintentar». */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductLinkedCopyResults from '../ProductLinkedCopyResults.vue'
import { productLinksApi } from '../../api/product-links.api'
import type { LinkedCopiesOutcome, LinkedCopyTarget } from '../../interfaces/product-links.types'

vi.mock('../../api/product-links.api', () => ({ productLinksApi: { copy: vi.fn() } }))

const branches = [
  { tenantId: 'n', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true },
  { tenantId: 's', name: 'Sucursal Sur', canRead: true, canCreate: true, canEdit: true },
  { tenantId: 'o', name: 'Sucursal Oriente', canRead: true, canCreate: true, canEdit: true },
  { tenantId: 'p', name: 'Sucursal Poniente', canRead: true, canCreate: true, canEdit: true },
]
const targets: LinkedCopyTarget[] = [
  { tenantId: 'n', mode: 'SAME', initialStock: 12 },
  { tenantId: 's', mode: 'CUSTOM', overrides: { priceCents: 71900 } },
  { tenantId: 'o', mode: 'SAME' },
  { tenantId: 'p', mode: 'SAME' },
]
const outcome: LinkedCopiesOutcome = {
  groupId: 'g1',
  results: [
    { tenantId: 'n', status: 'FAILED', reason: 'UNEXPECTED' },
    { tenantId: 's', status: 'SKIPPED', reason: 'SKU_TAKEN', productId: null, conflictProductId: null, code: null, message: null },
    { tenantId: 'o', status: 'CREATED', productId: 'p-o', warnings: ['IMAGES_NOT_COPIED'] },
    { tenantId: 'p', status: 'SKIPPED', reason: 'NO_PERMISSION', productId: null, conflictProductId: null, code: null, message: null },
  ],
}

function mountResults() {
  return mountWithUApp(ProductLinkedCopyResults, {
    props: {
      productId: 'p1',
      productName: 'Croqueta Hill’s 1.8 kg',
      currentBranchName: 'Sucursal Centro',
      branches,
      outcome,
      targets,
      codes: { sku: 'HIL-GA-18', barcode: null },
    },
    attachTo: document.body,
  })
}

const row = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[data-testid="linked-result"]')].find((el) => el.textContent?.includes(name))!
const button = (scope: HTMLElement, label: string) =>
  [...scope.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.includes(label))!

beforeEach(() => {
  vi.mocked(productLinksApi.copy).mockReset()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductLinkedCopyResults', () => {
  it('lists the current branch first and every branch with its status in words', async () => {
    mountResults()
    await flushPromises()
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="linked-result"]')]
    expect(rows[0]?.textContent).toContain('Sucursal Centro')
    expect(rows[0]?.textContent).toContain('Creado')
    expect(row('Sucursal Norte').textContent).toContain('Falló')
    expect(row('Sucursal Norte').textContent).toContain('Reintentar no duplica el producto.')
    expect(row('Sucursal Sur').textContent).toContain('SKU ya usado')
    expect(row('Sucursal Sur').textContent).toContain('ya usa el SKU HIL-GA-18')
    expect(row('Sucursal Oriente').textContent).toContain('Creado')
    expect(row('Sucursal Oriente').textContent).toContain('Se creó en Sucursal Oriente sin imágenes. Súbelas allí.')
    expect(row('Sucursal Poniente').textContent).toContain('Te falta el permiso «Crear productos» en Sucursal Poniente.')
    expect(button(row('Sucursal Poniente'), 'Reintentar')).toBeUndefined()
    expect(document.body.textContent).toContain('Sucursal Centro ya quedó guardado')
  })

  it('«Reintentar» copies only that branch, with what was asked, and shows the new result', async () => {
    vi.mocked(productLinksApi.copy).mockResolvedValue([
      { sourceProductId: 'p1', groupId: 'g1', error: null, results: [{ tenantId: 'n', status: 'CREATED', productId: 'p-n', warnings: [] }] },
    ])
    mountResults()
    await flushPromises()
    button(row('Sucursal Norte'), 'Reintentar en Sucursal Norte').click()
    await flushPromises()
    expect(productLinksApi.copy).toHaveBeenCalledTimes(1)
    expect(productLinksApi.copy).toHaveBeenCalledWith([
      { sourceProductId: 'p1', targets: [{ tenantId: 'n', mode: 'SAME', initialStock: 12 }] },
    ])
    expect(row('Sucursal Norte').textContent).toContain('Creado')
    expect(button(row('Sucursal Norte'), 'Reintentar')).toBeUndefined()
  })

  it('a retry answered ALREADY_LINKED counts as done', async () => {
    vi.mocked(productLinksApi.copy).mockResolvedValue([
      {
        sourceProductId: 'p1',
        groupId: 'g1',
        error: null,
        results: [{ tenantId: 'n', status: 'SKIPPED', reason: 'ALREADY_LINKED', productId: null, conflictProductId: null, code: null, message: null }],
      },
    ])
    mountResults()
    await flushPromises()
    button(row('Sucursal Norte'), 'Reintentar en Sucursal Norte').click()
    await flushPromises()
    expect(row('Sucursal Norte').textContent).toContain('Ya estaba')
    expect(button(row('Sucursal Norte'), 'Reintentar')).toBeUndefined()
  })

  it('a taken SKU retries that branch with another SKU, keeping its own fields', async () => {
    vi.mocked(productLinksApi.copy).mockResolvedValue([
      { sourceProductId: 'p1', groupId: 'g1', error: null, results: [{ tenantId: 's', status: 'CREATED', productId: 'p-s', warnings: [] }] },
    ])
    mountResults()
    await flushPromises()
    const input = row('Sucursal Sur').querySelector<HTMLInputElement>('input')!
    input.value = 'HIL-GA-18-S'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    button(row('Sucursal Sur'), 'Reintentar en Sucursal Sur').click()
    await flushPromises()
    expect(productLinksApi.copy).toHaveBeenCalledWith([
      { sourceProductId: 'p1', targets: [{ tenantId: 's', mode: 'CUSTOM', overrides: { priceCents: 71900, sku: 'HIL-GA-18-S' } }] },
    ])
  })

  it('a failed retry keeps the branch retryable and says so', async () => {
    vi.mocked(productLinksApi.copy).mockRejectedValue(new Error('Network Error'))
    mountResults()
    await flushPromises()
    button(row('Sucursal Norte'), 'Reintentar en Sucursal Norte').click()
    await flushPromises()
    expect(row('Sucursal Norte').querySelector('[role="alert"]')?.textContent).toContain('No se pudo reintentar')
    expect(button(row('Sucursal Norte'), 'Reintentar en Sucursal Norte')).toBeDefined()
  })
})
