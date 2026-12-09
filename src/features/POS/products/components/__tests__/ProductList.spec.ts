/**
 * Product list — S10 four states plus no-match, against the real AppDataTable
 * (toolbar and pagination stubbed): empty, loading, data, error.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { columnLabel } from '@/core/shared/components/DataTable/columnLayout.utils'
import ProductList from '../ProductList.vue'
import type { Product } from '../../interfaces/product.types'

const isMobile = ref(false)

vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  return { ...actual, useBreakpoints: () => ({ smaller: () => isMobile }) }
})

const product: Product = {
  id: 'prod-1',
  name: 'Collar ajustable',
  type: 'PRODUCT',
  sku: 'COL-001',
  barcode: null,
  categoryId: 'cat-1',
  categoryName: 'Accesorios',
  brandId: 'brand-1',
  brandName: 'Pawly',
  priceCents: 129900,
  quantity: 25,
  minQuantity: 5,
  useStock: true,
  hasVariants: false,
  useLotsAndExpirations: false,
  sellInPos: true,
  includeInOnlineCatalog: true,
  requiresPrescription: false,
  chargeProductTaxes: true,
  variantStockTotal: null,
  variantCount: null,
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2020-03-03T20:43:00.000Z',
}

// Row ⋮ triggers only: the header ⋯ column menus share aria-haspopup="menu".
const ROW_MENU = 'button[aria-haspopup="menu"]:not([aria-label^="Opciones de la columna"])'

const permissions = { canRead: true, canUpdate: true, canDelete: true, canCreate: true }

function mountList(props: Record<string, unknown> = {}) {
  return mount(ProductList, {
    attachTo: document.body,
    props: { items: [product], totalCount: 1, pageCount: 1, ...permissions, ...props },
    global: {
      stubs: {
        DataTableToolbar: { template: '<div data-testid="toolbar" />' },
        DataTablePagination: { template: '<div data-testid="pagination" />' },
      },
    },
  })
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 50))
const menuItems = () => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))
const labels = () => menuItems().map((item) => (item.textContent ?? '').trim())

beforeEach(() => {
  isMobile.value = false
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductList — data', () => {
  it('renders the name as the row primary with the SKU underneath, never an id', () => {
    const wrapper = mountList()
    expect(wrapper.get('.hf-row-primary').text()).toBe('Collar ajustable')
    expect(wrapper.get('.hf-row-secondary').text()).toBe('COL-001')
    expect(wrapper.text()).not.toContain('prod-1')
    expect(wrapper.find('[data-testid="table-skeleton"]').exists()).toBe(false)
    expect(wrapper.find('.hf-empty-state').exists()).toBe(false)
    wrapper.unmount()
  })

  // small-pending-2 P5 (owner L3): the SKU stays one line with «…» so rows stay even; the full SKU
  // shows on hover (title, also the accessible description of the cut text).
  it('cuts a long SKU to one line but exposes the full value on hover', () => {
    const sku = 'SKU-E2E-0000000000000001'
    const wrapper = mountList({ items: [{ ...product, sku }] })
    expect(wrapper.get('.hf-row-secondary').attributes('title')).toBe(sku)
    expect(wrapper.get('.hf-row-secondary').text()).toBe(sku)
    wrapper.unmount()
  })

  it('draws no secondary line when the product has no SKU', () => {
    const wrapper = mountList({ items: [{ ...product, sku: null }] })
    expect(wrapper.find('.hf-row-secondary').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps one layout: a table with at most eight columns, no view toggle, status second', () => {
    const wrapper = mountList()
    const columns = wrapper.getComponent({ name: 'AppDataTable' }).props('columns') as Array<{
      id?: string
      accessorKey?: string
    }>
    const ids = columns.map((column) => column.id ?? column.accessorKey)
    expect(ids.length).toBeLessThanOrEqual(8)
    expect(ids[0]).toBe('name')
    expect(ids[1]).toBe('status')
    expect(ids[ids.length - 1]).toBe('actions')
    expect(wrapper.find('[aria-label="Seleccionar vista de productos"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    ['active', 'Activo', 'success'],
    ['inactive', 'Inactivo', 'neutral'],
    ['out_of_stock', 'Sin stock', 'danger'],
  ] as const)('renders %s with the shared status badge', (status, label, tone) => {
    const wrapper = mountList({ items: [{ ...product, status }] })
    const badge = wrapper.get('td[data-column="status"] .hf-status-badge, .hf-status-badge')
    expect(badge.text()).toBe(label)
    expect(badge.attributes('data-tone')).toBe(tone)
    expect(badge.attributes('aria-label')).toBe(`Estado: ${label}`)
    wrapper.unmount()
  })

  it('shows the price right-aligned in 2 decimals and a plain healthy stock', () => {
    const wrapper = mountList()
    const price = wrapper.get('.hf-figure')
    expect(price.text()).toBe('$1,299.00')
    expect(wrapper.findAll('.hf-status-badge')).toHaveLength(1)
    expect(wrapper.text()).toContain('25 unidades')
    wrapper.unmount()
  })

  it.each([
    [{ quantity: 0, minQuantity: 5 }, 'danger'],
    [{ quantity: 3, minQuantity: 5 }, 'warning'],
  ])('flags low stock with a tone badge only when it needs attention: %j', (stock, tone) => {
    const wrapper = mountList({ items: [{ ...product, ...stock }] })
    const badges = wrapper.findAll('.hf-status-badge')
    expect(badges).toHaveLength(2)
    expect(badges[1]!.attributes('data-tone')).toBe(tone)
    wrapper.unmount()
  })

  describe('reserved stock (restock backorder S6)', () => {
    const reserved = { quantity: 1, stockOnHand: 3, reservedForBackorders: 2, availableToSell: 1 }

    it('shows «Disponible 1 · Apartado 2» and the low-stock badge together (owner S13)', () => {
      const wrapper = mountList({ items: [{ ...product, ...reserved, minQuantity: 5 }] })
      const cell = wrapper.get('td [data-testid="reserved-stock"]')
      expect(cell.text().replace(/\s+/g, ' ')).toContain('Disponible 1')
      expect(cell.text()).toContain('2 apartados')
      // Status badge plus the low-stock badge: the purchasing manager keeps the alert.
      const lowStock = wrapper.get('td [aria-label^="Stock:"]')
      expect(lowStock.text()).toContain('1 unidad')
      expect(wrapper.findAll('.hf-status-badge')).toHaveLength(2)
      wrapper.unmount()
    })

    it('shows only the label when the sellable stock is above the minimum', () => {
      const wrapper = mountList({
        items: [{ ...product, quantity: 20, stockOnHand: 22, reservedForBackorders: 2, availableToSell: 20, minQuantity: 5 }],
      })
      expect(wrapper.get('td [data-testid="reserved-stock"]').text()).toContain('2 apartados')
      expect(wrapper.findAll('.hf-status-badge')).toHaveLength(1)
      wrapper.unmount()
    })

    it('keeps the same low-stock rule when 0 are sellable and units are reserved', () => {
      const wrapper = mountList({
        items: [{ ...product, quantity: 0, stockOnHand: 2, reservedForBackorders: 2, availableToSell: 0 }],
      })
      expect(wrapper.text()).toContain('Disponible 0')
      expect(wrapper.text()).toContain('2 apartados')
      expect(wrapper.text()).toContain('0 unidades')
      expect(wrapper.findAll('.hf-status-badge')).toHaveLength(2)
      wrapper.unmount()
    })

    // reserved-stock T1 (handoff 70 §6): units held by deferred sales, with the breakdown.
    it('shows «810 · 20 apartados» with the breakdown when deferred sales hold units', () => {
      const wrapper = mountList({
        items: [{
          ...product, quantity: 790, availableToSell: 790, stockOnHand: 810, reservedForBackorders: 5,
          reserved: { total: 20, backorders: 5, deferredSales: 15 }, minQuantity: 5,
        }],
      })
      const cell = wrapper.get('td [data-testid="reserved-stock"]')
      expect(cell.text().replace(/\s+/g, ' ')).toContain('810 · 20 apartados')
      expect(cell.text()).toContain('Disponible 790')
      expect(cell.text()).toContain('15 en ventas por entregar · 5 en pedidos por reposición')
      wrapper.unmount()
    })

    it('leaves the cell unchanged with reserved 0 or no fields', () => {
      for (const extra of [{ reservedForBackorders: 0, availableToSell: 25, stockOnHand: 25 }, {}]) {
        const wrapper = mountList({ items: [{ ...product, ...extra }] })
        expect(wrapper.find('[data-testid="reserved-stock"]').exists()).toBe(false)
        expect(wrapper.text()).toContain('25 unidades')
        wrapper.unmount()
      }
    })

    it('shows the same figures on the phone row', () => {
      isMobile.value = true
      const wrapper = mountList({ items: [{ ...product, ...reserved }] })
      const row = wrapper.get('[data-testid="mobile-list-row"]')
      expect(row.get('[data-testid="reserved-stock"]').text()).toContain('2 apartados')
      isMobile.value = false
      wrapper.unmount()
    })

    it('keeps the low stock as a warning note on the phone row next to the reserved label (owner S13)', () => {
      isMobile.value = true
      const wrapper = mountList({ items: [{ ...product, ...reserved, minQuantity: 5 }] })
      const row = wrapper.get('[data-testid="mobile-list-row"]')
      const note = row.get('[data-testid="mobile-row-note"]')
      expect(note.text()).toBe('Queda 1 unidad')
      expect(note.attributes('data-tone')).toBe('warning')
      expect(row.get('[data-testid="reserved-stock"]').text()).toContain('Disponible 1')
      isMobile.value = false
      wrapper.unmount()
    })
  })

  it('opens the product from the whole row, but not from the ⋮ menu', async () => {
    const wrapper = mountList()
    expect(wrapper.get('tbody tr').classes()).toContain('hf-clickable-row')
    await wrapper.get('tbody td:nth-child(2)').trigger('click')
    expect(wrapper.emitted('open')).toHaveLength(1)
    expect(wrapper.emitted('open')![0]![0]).toEqual(product)
    await wrapper.get(ROW_MENU).trigger('click')
    await tick()
    expect(wrapper.emitted('open')).toHaveLength(1)
    wrapper.unmount()
  })

  it('does not make the row clickable without read permission', () => {
    const wrapper = mountList({ canRead: false })
    expect(wrapper.get('tbody tr').classes()).not.toContain('hf-clickable-row')
    expect(wrapper.find('button.hf-row-primary').exists()).toBe(false)
    expect(wrapper.get('.hf-row-primary').text()).toBe('Collar ajustable')
    wrapper.unmount()
  })

  it('lists the actions in the ⋮ menu: destructive last, behind a separator, with … on the confirmation', async () => {
    const wrapper = mountList()
    const trigger = wrapper.get(ROW_MENU)
    expect(trigger.attributes('aria-label')).toBe('Acciones de Collar ajustable')
    expect(wrapper.get('td:last-child').findAll('button')).toHaveLength(1)
    await trigger.trigger('click')
    await tick()
    expect(labels()).toEqual(['Ver detalles', 'Editar', 'Archivar', 'Eliminar…'])
    expect(document.querySelector('[role="separator"]')).not.toBeNull()
    expect(menuItems()[3]!.className).toContain('hf-row-action-danger')
    wrapper.unmount()
  })

  it.each([
    [{ canRead: true, canUpdate: false, canDelete: false }, ['Ver detalles']],
    [{ canRead: false, canUpdate: true, canDelete: false }, ['Editar', 'Archivar']],
    [{ canRead: false, canUpdate: false, canDelete: true }, ['Eliminar…']],
  ])('lists only what the role allows: %j', async (flags, expected) => {
    const wrapper = mountList(flags)
    await wrapper.get(ROW_MENU).trigger('click')
    await tick()
    expect(labels()).toEqual(expected)
    wrapper.unmount()
  })

  it('emits open, edit and delete from the menu', async () => {
    const wrapper = mountList()
    for (const [label, event] of [
      ['Ver detalles', 'open'],
      ['Editar', 'edit'],
      ['Eliminar…', 'delete'],
    ] as const) {
      await wrapper.get(ROW_MENU).trigger('click')
      await tick()
      menuItems().find((item) => item.textContent?.trim() === label)!.click()
      await tick()
      expect(wrapper.emitted(event)?.slice(-1)[0]?.[0]).toEqual(product)
    }
    wrapper.unmount()
  })

  // PRODUCTOS-08 (handoff 58): archive / restore from the row menu, with update:Product.
  it('emits archive for an active product and restore for an archived one', async () => {
    const wrapper = mountList({ items: [product, { ...product, id: 'prod-2', name: 'Correa', archivedAt: '2026-12-01T10:00:00.000Z' }] })
    const triggers = wrapper.findAll(ROW_MENU)
    await triggers[0]!.trigger('click')
    await tick()
    menuItems().find((item) => item.textContent?.trim() === 'Archivar')!.click()
    await tick()
    expect(wrapper.emitted('archive')?.[0]?.[0]).toMatchObject({ id: 'prod-1' })

    await triggers[1]!.trigger('click')
    await tick()
    expect(labels()).toContain('Restaurar')
    expect(labels()).not.toContain('Archivar')
    menuItems().find((item) => item.textContent?.trim() === 'Restaurar')!.click()
    await tick()
    expect(wrapper.emitted('restore')?.[0]?.[0]).toMatchObject({ id: 'prod-2' })
    wrapper.unmount()
  })

  it('marks an archived product with an «Archivado» status badge', () => {
    const wrapper = mountList({ items: [{ ...product, archivedAt: '2026-12-01T10:00:00.000Z' }] })
    const badge = wrapper.get('.hf-status-badge')
    expect(badge.text()).toBe('Archivado')
    expect(badge.attributes('data-tone')).toBe('neutral')
    wrapper.unmount()
  })

  it('shows no ⋮ when the role has no action at all', () => {
    const wrapper = mountList({ canRead: false, canUpdate: false, canDelete: false })
    expect(wrapper.find(ROW_MENU).exists()).toBe(false)
    wrapper.unmount()
  })

  // mobile-tables T3 (S4, A · Lista densa): type icon · full name · SKU and category · price with
  // the stock under it. No ⋮: the product's actions live in its detail.
  it('renders each product as a dense row on mobile: name, SKU · category, price and stock, no ⋮', async () => {
    isMobile.value = true
    const wrapper = mountList()
    const row = wrapper.get('[data-testid="mobile-list-row"]')
    expect(row.get('[data-testid="mobile-row-primary"]').text()).toBe('Collar ajustable')
    expect(row.find('[data-testid="mobile-row-lead"] .hf-mrow__thumb').exists()).toBe(true)
    expect(row.get('[data-testid="mobile-row-secondary"]').text()).toBe('COL-001·Accesorios')
    expect(row.get('[data-testid="mobile-row-figure"]').text()).toBe('$1,299.00')
    expect(row.get('[data-testid="mobile-row-note"]').text()).toBe('25 unidades')
    expect(row.get('[data-testid="mobile-row-note"]').attributes('data-tone')).toBeUndefined()
    // An active product needs no badge on the phone row.
    expect(row.find('.hf-status-badge').exists()).toBe(false)
    expect(row.find(ROW_MENU).exists()).toBe(false)
    expect(row.findAll('button')).toHaveLength(1)
    await row.get('[data-testid="mobile-row-primary"]').trigger('click')
    expect(wrapper.emitted('open')).toHaveLength(1)
    wrapper.unmount()
  })

  it('shows the status badge on the phone row only when the product is not active', () => {
    isMobile.value = true
    const wrapper = mountList({ items: [{ ...product, status: 'inactive' }] })
    expect(wrapper.get('[data-testid="mobile-list-row"] .hf-status-badge').text()).toBe('Inactivo')
    wrapper.unmount()
  })

  it('wraps a long name in full on the phone row (never cut)', () => {
    isMobile.value = true
    const name = 'Croquetas Nupec Adulto Raza Mediana Sabor Pollo y Arroz 15 kg'
    const wrapper = mountList({ items: [{ ...product, name }] })
    expect(wrapper.get('[data-testid="mobile-row-primary"]').text()).toBe(name)
    wrapper.unmount()
  })

  it('hands the sort options of its sortable columns to the phone «Ordenar» menu', () => {
    const wrapper = mountList()
    const table = wrapper.getComponent({ name: 'AppDataTable' })
    expect(table.props('mobileRender')).toBe('rows')
    expect((table.props('sortOptions') as Array<{ value: string }>).map((option) => option.value)).toEqual([
      'name:asc',
      'name:desc',
      'priceCents:asc',
      'priceCents:desc',
      'quantity:asc',
      'quantity:desc',
    ])
    expect(table.props('itemLabel')).toEqual({ one: 'producto', other: 'productos' })
    wrapper.unmount()
  })
})

describe('ProductList — empty', () => {
  const emptyList = { items: [] as Product[], totalCount: 0, pageCount: 0 }

  it('says nothing yet with the create action when the role can create', async () => {
    const wrapper = mountList(emptyList)
    const state = wrapper.get('.hf-empty-state')
    expect(state.attributes('data-kind')).toBe('empty')
    expect(state.get('.hf-empty-state__title').text()).toBe('Aún no hay productos')
    expect(state.get('button').text()).toContain('Crear producto')
    await state.get('button').trigger('click')
    expect(wrapper.emitted('add')).toHaveLength(1)
    wrapper.unmount()
  })

  it('shows no create action without permission', () => {
    const wrapper = mountList({ ...emptyList, canCreate: false })
    expect(wrapper.get('.hf-empty-state').attributes('data-kind')).toBe('empty')
    expect(wrapper.get('.hf-empty-state').find('button').exists()).toBe(false)
    wrapper.unmount()
  })

  it('renders the same state in cards mode', () => {
    isMobile.value = true
    const wrapper = mountList(emptyList)
    const block = wrapper.get('[data-testid="mobile-empty-state"]')
    expect(block.attributes('data-kind')).toBe('empty')
    expect(block.get('.hf-empty-state__title').text()).toBe('Aún no hay productos')
    wrapper.unmount()
  })
})

describe('ProductList — no-match', () => {
  const emptyList = { items: [] as Product[], totalCount: 0, pageCount: 0, filtered: true }

  it('names the search and clears the filters', async () => {
    const wrapper = mountList({ ...emptyList, searchTerm: 'collar' })
    const state = wrapper.get('.hf-empty-state')
    expect(state.attributes('data-kind')).toBe('no-match')
    expect(state.get('.hf-empty-state__title').text()).toBe('Ningún resultado para «collar»')
    await state.get('button').trigger('click')
    expect(wrapper.emitted('clear-filters')).toHaveLength(1)
    wrapper.unmount()
  })

  it('falls back to the plain title when only a filter is active', () => {
    const wrapper = mountList(emptyList)
    expect(wrapper.get('.hf-empty-state__title').text()).toBe('Ningún resultado')
    wrapper.unmount()
  })
})

describe('ProductList — loading', () => {
  it('shows the table skeleton and no rows', () => {
    const wrapper = mountList({ items: [], totalCount: 0, pageCount: 0, loading: true })
    expect(wrapper.get('[data-testid="table-skeleton"]').attributes('aria-busy')).toBe('true')
    // The skeleton may keep the real header; it never renders data rows.
    const dataRows = wrapper.findAll('tbody tr').filter((row) => !row.element.closest('[data-testid="table-skeleton"]'))
    expect(dataRows).toHaveLength(0)
    expect(wrapper.find('[aria-label^="Acciones de"]').exists()).toBe(false)
    expect(wrapper.find('.hf-empty-state').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows row skeletons on mobile (the final shape)', () => {
    isMobile.value = true
    const wrapper = mountList({ items: [], totalCount: 0, pageCount: 0, loading: true })
    expect(wrapper.findAll('[data-testid="mobile-row-skeleton"]').length).toBeGreaterThan(0)
    wrapper.unmount()
  })
})

describe('ProductList — error', () => {
  it('renders the error state with Reintentar that asks for a refresh', async () => {
    const wrapper = mountList({
      items: [],
      totalCount: 0,
      pageCount: 0,
      error: true,
      errorMessage: 'No se pudieron cargar los productos. Reintenta.',
    })
    const state = wrapper.get('[data-testid="table-error-state"]')
    expect(state.attributes('role')).toBe('alert')
    expect(state.text()).toContain('No se pudieron cargar los productos')
    await wrapper.get('[data-testid="table-error-retry"]').trigger('click')
    expect(wrapper.emitted('refresh')).toHaveLength(1)
    expect(wrapper.find('.hf-empty-state[data-kind="empty"]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('ProductList — review round 1', () => {
  const variantsProduct: Product = {
    ...product,
    name: 'Collar ajustable Ruffwear Front Range para perro mediano',
    hasVariants: true,
    variantStockTotal: 24,
    variantCount: 2,
  }

  it('keeps the phone stock note short: units only, no variant count', () => {
    isMobile.value = true
    const wrapper = mountList({ items: [variantsProduct] })
    const note = wrapper.get('[data-testid="mobile-row-note"]')
    expect(note.text()).toBe('24 unidades')
    expect(note.text()).not.toContain('variantes')
    wrapper.unmount()
  })

  it('never clamps the phone name (mobile-tables S3: full names)', () => {
    const source = readFileSync(resolve(__dirname, '../ProductList.vue'), 'utf8')
    expect(source).not.toMatch(/line-clamp/)
  })

  it('shows the table stock as a short total and variant count that fits the column', () => {
    const wrapper = mountList({ items: [variantsProduct] })
    expect(wrapper.text()).toContain('24 · 2 variantes')
    wrapper.unmount()
  })
})

describe('ProductList — column layout (premium tables T9)', () => {
  it('forwards the layout v-models, persist-layout and «Restablecer columnas» of the table', async () => {
    const wrapper = mountList({
      persistLayout: true,
      columnOrder: ['brandName'],
      columnSizing: { name: 300 },
      density: 'normal',
    })
    const table = wrapper.getComponent({ name: 'AppDataTable' })
    expect(table.props()).toMatchObject({
      persistLayout: true,
      columnOrder: ['brandName'],
      columnSizing: { name: 300 },
      density: 'normal',
    })

    table.vm.$emit('update:columnOrder', ['priceCents'])
    table.vm.$emit('update:columnSizing', { name: 280 })
    table.vm.$emit('update:density', 'compact')
    table.vm.$emit('reset-columns')
    expect(wrapper.emitted('update:columnOrder')?.slice(-1)[0]).toEqual([['priceCents']])
    expect(wrapper.emitted('update:columnSizing')?.slice(-1)[0]).toEqual([{ name: 280 }])
    expect(wrapper.emitted('update:density')?.slice(-1)[0]).toEqual(['compact'])
    expect(wrapper.emitted('reset-columns')).toHaveLength(1)
  })

  it('names every column for the «Columnas» panel, never with its id', () => {
    const table = mountList().getComponent({ name: 'AppDataTable' })
    const labels = (table.props('columns') as Parameters<typeof columnLabel>[0][]).map(columnLabel)
    expect(labels).toEqual(['Nombre', 'Estado', 'Tipo', 'Categoría', 'Marca', 'Precio', 'Stock', 'Acciones'])
  })
})
