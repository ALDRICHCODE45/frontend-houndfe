import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import SalesTabsStrip from '../SalesTabsStrip.vue'
import type { Sale } from '../../interfaces/sale.types'

describe('SalesTabsStrip', () => {
  const mockDrafts: Sale[] = [
    {
      id: 'sale-1',
      userId: 'user-1',
      status: 'DRAFT',
      items: [],
      createdAt: '2026-04-21T08:00:00Z',
      updatedAt: '2026-04-21T10:00:00Z',
    },
    {
      id: 'sale-2',
      userId: 'user-1',
      status: 'DRAFT',
      items: [
        {
          id: 'item-1',
          productId: 'prod-1',
          variantId: null,
          productName: 'Aspirina',
          variantName: null,
          quantity: 2,
          unitPriceCents: 5000,
          unitPriceCurrency: 'MXN',
        },
      ],
      createdAt: '2026-04-21T09:00:00Z',
      updatedAt: '2026-04-21T10:15:00Z',
    },
  ]

  it('should render tab for each draft', () => {
    const wrapper = mount(SalesTabsStrip, {
      props: { drafts: mockDrafts, activeTabId: 'sale-1' },
      global: {
        stubs: { UIcon: true, UButton: true },
      },
    })

    expect(wrapper.html()).toContain('Venta 1')
    expect(wrapper.html()).toContain('Venta 2')
  })

  it('should emit switch event when tab clicked', async () => {
    const wrapper = mount(SalesTabsStrip, {
      props: { drafts: mockDrafts, activeTabId: 'sale-1' },
      global: {
        stubs: { UIcon: true, UButton: true },
      },
    })

    const tabs = wrapper.findAll('[data-testid^="tab-"]')
    await tabs[1]!.trigger('click')

    expect(wrapper.emitted('switch')).toBeTruthy()
    expect(wrapper.emitted('switch')?.[0]).toEqual(['sale-2'])
  })

  it('should emit close event when X button clicked', async () => {
    const wrapper = mount(SalesTabsStrip, {
      props: { drafts: mockDrafts, activeTabId: 'sale-1' },
      global: {
        stubs: { UButton: true },
      },
    })

    const closeButtons = wrapper.findAll('[data-testid^="close-tab-"]')
    await closeButtons[0]!.trigger('click')

    expect(wrapper.emitted('close')).toBeTruthy()
    expect(wrapper.emitted('close')?.[0]).toEqual(['sale-1'])
  })

  it('should emit create event when + button clicked', async () => {
    const wrapper = mount(SalesTabsStrip, {
      props: { drafts: mockDrafts, activeTabId: 'sale-1' },
      global: {
        stubs: { UIcon: true },
      },
    })

    const createButton = wrapper.find('[data-testid="create-tab"]')
    await createButton.trigger('click')

    expect(wrapper.emitted('create')).toBeTruthy()
  })

  it('should apply active styles to active tab', () => {
    const wrapper = mount(SalesTabsStrip, {
      props: { drafts: mockDrafts, activeTabId: 'sale-2' },
      global: {
        stubs: { UIcon: true, UButton: true },
      },
    })

    // T4a: the active state is a data hook (painted by sales-pos-topbar.css) plus aria-selected.
    const activeTab = wrapper.find('[data-testid="tab-sale-2"]')
    expect(activeTab.attributes('data-sales-pos-state')).toBe('active')
    expect(activeTab.get('[role="tab"]').attributes('aria-selected')).toBe('true')
    expect(wrapper.get('[data-testid="tab-sale-1"] [role="tab"]').attributes('aria-selected')).toBe('false')
  })

  it('uses the stable labels it receives and names each close button', () => {
    const wrapper = mount(SalesTabsStrip, {
      props: { drafts: mockDrafts, activeTabId: 'sale-1', labels: { 'sale-1': 'Venta 7', 'sale-2': 'Bruno Hernández' } },
      global: { stubs: { UIcon: true, UButton: true } },
    })

    expect(wrapper.get('[data-testid="tab-sale-1"]').text()).toContain('Venta 7')
    expect(wrapper.get('[data-testid="close-tab-sale-2"]').attributes('aria-label')).toBe('Cerrar Bruno Hernández')
    expect(wrapper.get('[role="tablist"]').attributes('aria-label')).toBe('Ventas abiertas')
  })

  it('phones: one switcher button with the active sale', () => {
    const wrapper = mount(SalesTabsStrip, {
      props: { drafts: mockDrafts, activeTabId: 'sale-2', variant: 'switcher' },
      global: { stubs: { UIcon: true, UButton: true, AppResponsiveDrawer: true } },
    })

    const trigger = wrapper.get('[data-testid="sales-switcher-trigger"]')
    expect(trigger.text()).toContain('Venta 2')
    expect(trigger.attributes('aria-label')).toBe('Venta actual: Venta 2, 1 producto. Cambiar de venta')
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
  })

  it('phones: closing a sale from «Ventas abiertas» closes the sheet first, then asks', async () => {
    const wrapper = mount(SalesTabsStrip, {
      props: { drafts: mockDrafts, activeTabId: 'sale-2', variant: 'switcher' },
      global: {
        stubs: {
          UIcon: true,
          UButton: true,
          AppResponsiveDrawer: {
            name: 'AppResponsiveDrawer',
            props: ['open'],
            template: '<div v-if="open" data-testid="sheet"><slot name="body" /></div>',
          },
        },
      },
    })

    await wrapper.get('[data-testid="sales-switcher-trigger"]').trigger('click')
    expect(wrapper.find('[data-testid="sheet"]').exists()).toBe(true)
    await wrapper.get('[data-testid="switcher-close-sale-2"]').trigger('click')

    // The sheet's overlay would otherwise sit over the confirmation dialog.
    expect(wrapper.find('[data-testid="sheet"]').exists()).toBe(false)
    expect(wrapper.emitted('close')).toEqual([['sale-2']])
  })

  it('UX audit 2.4 — tabs keep creation order whatever order the list arrives in', () => {
    const wrapper = mount(SalesTabsStrip, {
      props: { drafts: [mockDrafts[1]!, mockDrafts[0]!], activeTabId: 'sale-2' },
      global: { stubs: { UIcon: true, UButton: true } },
    })
    const ids = wrapper.findAll('[data-testid^="tab-sale"]').map((t) => t.attributes('data-testid'))
    expect(ids).toEqual(['tab-sale-1', 'tab-sale-2'])
  })

  it('UX audit 2.4 — the active tab is scrolled into view when it changes', async () => {
    const calls: string[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      calls.push((this as HTMLElement).dataset.testid ?? '')
    }
    try {
      const wrapper = mount(SalesTabsStrip, {
        props: { drafts: mockDrafts, activeTabId: 'sale-1' },
        global: { stubs: { UIcon: true, UButton: true } },
      })
      await wrapper.setProps({ activeTabId: 'sale-2' })
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(calls).toContain('tab-sale-2')
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('recheck 2.4 — a sale without a readable createdAt counts as the newest and goes last', () => {
    const fresh = { ...mockDrafts[0]!, id: 'sale-new', createdAt: undefined as unknown as string }
    const wrapper = mount(SalesTabsStrip, {
      props: { drafts: [fresh, mockDrafts[1]!, mockDrafts[0]!], activeTabId: 'sale-new' },
      global: { stubs: { UIcon: true, UButton: true } },
    })
    const ids = wrapper.findAll('[data-testid^="tab-sale"]').map((t) => t.attributes('data-testid'))
    expect(ids).toEqual(['tab-sale-1', 'tab-sale-2', 'tab-sale-new'])
  })

  it('recheck 2.4 — switching from the phone switcher back to tabs scrolls to the active tab again', async () => {
    const calls: string[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      calls.push((this as HTMLElement).dataset.testid ?? '')
    }
    try {
      const wrapper = mount(SalesTabsStrip, {
        props: { drafts: mockDrafts, activeTabId: 'sale-2', variant: 'switcher' },
        global: { stubs: { UIcon: true, UButton: true, AppResponsiveDrawer: true } },
      })
      await wrapper.setProps({ variant: 'tabs' })
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(calls).toContain('tab-sale-2')
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })
})

