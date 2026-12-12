/**
 * linked-products T3 (S5, artboard 05 «Lista con En N sucursales»): what the badge's popover says
 * about each linked branch — its stock there and «Abrir en …» with access, only the name without.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductLinkedBranchesPanel from '../ProductLinkedBranchesPanel.vue'
import type { LinkedBranchProduct } from '../../interfaces/product-links.types'

const stock = (onHand: string, available: string, unit: 'kg' | null = null) => ({
  stockOnHand: Number(onHand),
  availableToSell: Number(available),
  stockOnHandDisplay: onHand,
  availableToSellDisplay: available,
  displayUnit: unit,
  variants: [],
})

const branches: LinkedBranchProduct[] = [
  { tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', productId: 'p-n', productName: 'Croqueta', archived: false, stock: stock('12', '10'), differingFields: ['priceCents'] },
  { tenantId: 's', name: 'Sucursal Sur', access: 'READ', productId: 'p-s', productName: 'Croqueta', archived: true, stock: stock('12.400', '12.000', 'kg'), differingFields: [] },
  { tenantId: 'o', name: 'Sucursal Oriente', access: 'READ', productId: 'p-o', productName: 'Croqueta', archived: false, stock: null, differingFields: [] },
  { tenantId: 'p', name: 'Sucursal Poniente', access: 'NONE', productId: null, productName: null, archived: null, stock: null, differingFields: [] },
]

function mountPanel(props: Record<string, unknown> = {}) {
  return mountWithUApp(ProductLinkedBranchesPanel, {
    props: { state: 'ready', branches, currentBranchName: 'Sucursal Centro', hereNote: '18 en stock', ...props },
    attachTo: document.body,
  })
}

const row = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[data-testid="linked-branch"]')].find((el) => el.textContent?.includes(name))!

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductLinkedBranchesPanel', () => {
  it('lists this branch first and each linked branch with its stock and access', async () => {
    mountPanel()
    await flushPromises()
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="linked-branch"]')]
    expect(rows).toHaveLength(5)
    expect(rows[0]!.textContent).toContain('Sucursal Centro')
    expect(rows[0]!.textContent).toContain('Aquí')
    expect(rows[0]!.textContent).toContain('18 en stock')

    expect(row('Sucursal Norte').textContent).toContain('12 en stock · 10 disponibles')
    expect(row('Sucursal Norte').querySelector('button')?.textContent).toContain('Abrir en Sucursal Norte')

    expect(row('Sucursal Sur').textContent).toContain('12.400 kg en stock · 12.000 kg disponibles')
    expect(row('Sucursal Sur').textContent).toContain('Archivado allí')
    expect(row('Sucursal Sur').querySelector('button')?.textContent).toContain('Abrir en Sucursal Sur')

    expect(row('Sucursal Oriente').textContent).toContain('—')

    expect(row('Sucursal Poniente').textContent).toContain('Sin acceso')
    expect(row('Sucursal Poniente').textContent).not.toContain('en stock')
    expect(row('Sucursal Poniente').querySelector('button')).toBeNull()
  })

  it('names what differs there when it knows the field labels', async () => {
    mountPanel({ fieldLabel: (keys: readonly string[]) => (keys.includes('priceCents') ? 'Precio de venta' : '') })
    await flushPromises()
    expect(row('Sucursal Norte').textContent).toContain('Varía: Precio de venta')
  })

  it('emits the branch to open', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    row('Sucursal Norte').querySelector('button')!.click()
    await flushPromises()
    const panel = wrapper.findComponent(ProductLinkedBranchesPanel)
    expect(panel.emitted('open')?.[0]?.[0]).toMatchObject({ tenantId: 'n', productId: 'p-n' })
  })

  it('says when it is loading', async () => {
    mountPanel({ state: 'loading', branches: [] })
    await flushPromises()
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
  })

  it('says when it failed and retries', async () => {
    const wrapper = mountPanel({ state: 'error', branches: [] })
    await flushPromises()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('No se pudieron cargar las otras sucursales')
    const retry = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar'))!
    retry.click()
    await flushPromises()
    expect(wrapper.findComponent(ProductLinkedBranchesPanel).emitted('retry')).toHaveLength(1)
  })

  it('says when nothing is linked anymore', async () => {
    mountPanel({ branches: [] })
    await flushPromises()
    expect(document.body.textContent).toContain('Ya no está vinculado con otras sucursales.')
  })
})
