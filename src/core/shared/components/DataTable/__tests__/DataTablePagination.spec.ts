import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import DataTablePagination from '../DataTablePagination.vue'

// S1 contract tests. jsdom asserts class/DOM/emit contracts only — no
// geometry claims. The zero-based pageIndex / page-size bridge and both
// update events are existing semantics and must not change.

function menuStub() {
  return {
    name: 'PageSizeMenuProbe',
    props: ['items', 'ui'],
    template: `<div data-testid="page-size-menu"><slot /><button data-testid="page-size-first" type="button" @click="items[0][0].onSelect()" /></div>`,
  }
}

function paginationStub() {
  return {
    props: ['page'],
    emits: ['update:page'],
    template: `<ul data-testid="pagination-list" :data-page="String(page)" v-bind="$attrs" @click="$emit('update:page', page + 1)" />`,
  }
}

const baseStubs = {
  UDropdownMenu: menuStub(),
  DropdownMenu: menuStub(),
  UPagination: paginationStub(),
  Pagination: paginationStub(),
}

function mountPagination(propsOverride: Record<string, unknown> = {}) {
  return mount(DataTablePagination, {
    props: {
      pageIndex: 0,
      pageSize: 10,
      pageCount: 3,
      totalCount: 25,
      showingFrom: 1,
      showingTo: 10,
      ...propsOverride,
    },
    global: { stubs: baseStubs },
  })
}

function expectShrinkContainment(classes: string[]) {
  expect(classes).toEqual(expect.arrayContaining(['w-full', 'min-w-0', 'max-w-full']))
}

describe('DataTablePagination — page size without a checkbox (Selección sin checkboxes)', () => {
  it('lists the sizes as checkable menu items with a trailing check, never a box', async () => {
    if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}
    const wrapper = mount(DataTablePagination, {
      attachTo: document.body,
      props: { pageIndex: 0, pageSize: 20, pageCount: 3, totalCount: 25, showingFrom: 1, showingTo: 20 },
      global: { stubs: { UPagination: paginationStub(), Pagination: paginationStub() } },
    })
    await wrapper.get('.hf-pagination-size').trigger('keydown', { key: 'Enter' })
    await new Promise((resolve) => setTimeout(resolve, 50))
    const items = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]'))
    expect(items.map((item) => item.textContent?.trim())).toEqual(
      [5, 10, 15, 20, 25, 30, 35, 40, 45, 50].map((size) => `${size} por página`),
    )
    expect(items.map((item) => item.getAttribute('aria-checked'))).toEqual(
      ['false', 'false', 'false', 'true', 'false', 'false', 'false', 'false', 'false', 'false'],
    )
    // One trailing check on the current size; no box, no checkbox role or input.
    expect(items[3]!.querySelector('[data-slot="itemTrailing"] [data-slot="itemTrailingIcon"]')).not.toBeNull()
    expect(items[0]!.querySelector('[data-slot="itemTrailingIcon"]')).toBeNull()
    expect(document.querySelector('[role="checkbox"], input[type="checkbox"]')).toBeNull()
    wrapper.unmount()
    document.body.innerHTML = ''
  })
})

describe('DataTablePagination — optional portal boundary', () => {
  it('themes only an explicitly opted-in page-size menu and preserves its event', async () => {
    const wrapper = mountPagination({ portalClass: 'hf-theme hf-ui clients-list-portal' })
    const menu = wrapper.getComponent({ name: 'PageSizeMenuProbe' })
    expect(menu.props('ui')).toEqual({ content: 'hf-theme hf-ui clients-list-portal' })
    await wrapper.get('[data-testid="page-size-first"]').trigger('click')
    expect(wrapper.emitted('update:pageSize')).toEqual([[5]])
  })

  it('leaves omitted portal styling and the existing page bridge unchanged', async () => {
    const wrapper = mountPagination({ pageIndex: 4 })
    const menu = wrapper.getComponent({ name: 'PageSizeMenuProbe' })
    expect(menu.props('ui')).toBeUndefined()
    await wrapper.get('[data-testid="pagination-list"]').trigger('click')
    expect(wrapper.emitted('update:pageIndex')).toEqual([[5]])
  })
})

describe('DataTablePagination — unchanged value bridge and content', () => {
  it('emits a zero-based pageIndex when UPagination reports the next one-based page', async () => {
    const wrapper = mountPagination({ pageIndex: 4 })
    // The stub receives one-based page 5; a click reports page 6, so the
    // component must emit 5 (zero-based) on update:pageIndex.
    const list = wrapper.get('[data-testid="pagination-list"]')
    expect(list.attributes('data-page')).toBe('5')
    await list.trigger('click')
    expect(wrapper.emitted('update:pageIndex')).toEqual([[5]])
  })

  it('emits the selected page size from the page-size menu', async () => {
    const wrapper = mountPagination({ pageSizeOptions: [5, 10, 20, 50] })
    await wrapper.get('[data-testid="page-size-first"]').trigger('click')
    expect(wrapper.emitted('update:pageSize')).toEqual([[5]])
  })

  it('renders the showing range, the empty fallback, and the fetching-disabled state', () => {
    expect(mountPagination().text()).toContain('Mostrando 1-10 de 25')
    expect(
      mountPagination({ totalCount: 0, showingFrom: 0, showingTo: 0 }).text(),
    ).toContain('Sin resultados')
    expect(
      mountPagination({ fetching: true }).get('[data-testid="pagination-list"]').attributes('disabled'),
    ).toBeDefined()
  })
})

describe('DataTablePagination — mobile containment (S1)', () => {
  // mobile-tables T1 (S2b): below sm the range and the page size share a wrapping row (the
  // controls box dissolves) instead of a stacked column with a full-width size button; the
  // sm+ row keeps its historical classes.
  it('wraps on mobile, returns to the row at sm, and keeps the historical root classes', () => {
    const classes = mountPagination().element.className.split(/\s+/)
    expect(classes).toEqual(expect.arrayContaining(['flex-wrap', 'sm:flex-nowrap', 'sm:flex-row', 'sm:items-center', 'sm:justify-between', 'border-t']))
    expect(classes).not.toContain('flex-col')
    expectShrinkContainment(classes)
  })

  it('dissolves the controls box on mobile and rows it at sm', () => {
    const classes = mountPagination().get('[data-testid="pagination-controls"]').classes()
    expect(classes).toEqual(expect.arrayContaining(['contents', 'min-w-0', 'sm:flex', 'sm:flex-row', 'sm:gap-4']))
  })

  it('keeps a max-width-safe list with no horizontal-scroll workaround', () => {
    const classes = mountPagination().get('[data-testid="pagination-list"]').classes()
    // The list must be shrink-safe and bounded by its container; w-full is
    // intentionally NOT forced on it so the sm+ row layout is unchanged.
    expect(classes).toEqual(expect.arrayContaining(['min-w-0', 'max-w-full']))
    expect(classes).not.toContain('overflow-x-auto')
  })
})

// ─── Products-visual inert marker hooks (T2 / S2) ────────────────────────────
// The Products stylesheet opts into these classes; the shared pagination only
// carries the hooks. The zero-based page bridge, the size menu event, and the
// totalCount > 0 visibility guard all stay unchanged.

describe('DataTablePagination — products-visual marker hooks (T2 / S2)', () => {
  it('marks the root, summary, size control, and navigation with inert hooks', () => {
    const wrapper = mountPagination()

    expect(wrapper.element.classList.contains('hf-pagination')).toBe(true)

    const summary = wrapper.get('.hf-pagination-summary')
    expect(summary.text()).toContain('Mostrando 1-10 de 25')

    const sizeButton = wrapper.get('.hf-pagination-size')
    expect(sizeButton.text()).toContain('10 por página')
    // small-pending-2 P2: the page-size trigger is a 44px control (design/system.md control height).
    expect(sizeButton.classes()).toContain('min-h-11')

    const navigation = wrapper.get('.hf-pagination-navigation')
    expect(navigation.attributes('data-page')).toBe('1')
  })

  it('keeps the zero-result summary and the value-bridge events after adding hooks', async () => {
    const empty = mountPagination({ totalCount: 0, showingFrom: 0, showingTo: 0 })
    expect(empty.get('.hf-pagination-summary').text()).toContain('Sin resultados')

    const wrapper = mountPagination({ pageIndex: 4 })
    await wrapper.get('.hf-pagination-navigation').trigger('click')
    expect(wrapper.emitted('update:pageIndex')).toEqual([[5]])
  })
})

describe('DataTablePagination — summary stays on one line', () => {
  it('never wraps or shrinks "Mostrando 1-4 de 4" while the controls take the rest of the row', () => {
    const wrapper = mountPagination({ totalCount: 4, showingFrom: 1, showingTo: 4 })
    const summary = wrapper.get('.hf-pagination-summary')
    expect(summary.text()).toBe('Mostrando 1-4 de 4')
    expect(summary.classes()).toEqual(expect.arrayContaining(['whitespace-nowrap', 'shrink-0']))
    const controls = wrapper.get('[data-testid="pagination-controls"]').classes()
    expect(controls).toEqual(expect.arrayContaining(['sm:flex-1', 'sm:w-auto']))
    expect(controls).not.toContain('sm:w-full')
  })

  it('keeps the empty summary on one line too', () => {
    const wrapper = mountPagination({ totalCount: 0, showingFrom: 0, showingTo: 0 })
    expect(wrapper.get('.hf-pagination-summary').classes()).toContain('whitespace-nowrap')
  })
})

describe('DataTablePagination — Spanish page buttons (CLIENTES-17, PRODUCTOS-17, ENVIOS-24)', () => {
  it('names every numbered-pager button in Spanish', () => {
    const wrapper = mount(DataTablePagination, {
      props: { pageIndex: 1, pageSize: 10, pageCount: 3, totalCount: 25, showingFrom: 11, showingTo: 20 },
      global: { stubs: { UDropdownMenu: menuStub(), DropdownMenu: menuStub() } },
    })

    const labels = wrapper
      .findAll('.hf-pagination-navigation button, .hf-pagination-navigation a')
      .map((button) => button.attributes('aria-label'))

    expect(labels).toEqual([
      'Primera página',
      'Página anterior',
      'Página 1',
      'Página 2',
      'Página 3',
      'Página siguiente',
      'Última página',
    ])
    expect(wrapper.html()).not.toMatch(/First Page|Previous Page|Next Page|Last Page|"Page \d/)
  })
})
