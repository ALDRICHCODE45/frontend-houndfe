import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { mountWithUApp } from '@/test/mountWithUApp'
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- vue-tsc resolves this SFC; the editor's plain TS language service cannot.
// @ts-ignore -- vue-tsc resolves this SFC; the editor's plain TS language service cannot.
import DashboardLayout from '../DashboardLayout.vue'
import { useDashboard } from '@/app/composables/useDashboard'
import { POS_SIDEBAR_EXPANDED_STORAGE_KEY } from '../usePosSidebarRail'

/**
 * T4a (pos-sale-ux-redesign, S1 + S11): on the sale screen (which also hosts
 * «Pasar a pedido») below 1600 px the sidebar shows icons only. A click on the
 * collapse control expands it and the choice is remembered in localStorage.
 * Every other screen, and the sale screen from 1600 px, keeps the general
 * sidebar preference untouched.
 */

vi.mock('@/features/auth/composables/usePermissionsFreshness', () => ({ usePermissionsFreshness: vi.fn() }))
vi.mock('@/app/composables/useSidebar', async () => {
  const { ref } = await vi.importActual<typeof import('vue')>('vue')
  return {
    useSidebar: () => ({
      tenants: ref([]),
      currentTenantLabel: ref('Sucursal Centro'),
      currentTenantSlug: ref('centro'),
      showTenantSwitcher: ref(false),
      switchTenant: vi.fn(),
      teamsItems: ref([]),
      tenantShortcuts: ref({}),
      user: ref({ name: 'Ana Torres', avatar: { alt: 'Ana Torres', text: 'AT' } }),
      userItems: ref([[{ label: 'Perfil' }]]),
      getNavigationItems: vi.fn(() => [
        { label: 'Ventas', icon: 'i-lucide-shopping-cart', to: '/pos/ventas' },
      ]),
      changeColorMode: vi.fn(),
    }),
  }
})

vi.mock('@/features/POS/refunds/composables/usePendingRefundsCount', async () => {
  const { ref } = await vi.importActual<typeof import('vue')>('vue')
  return { usePendingRefundsCount: () => ({ count: ref(0) }) }
})
vi.mock('@/features/POS/backorders/composables/useReservedBackordersCount', async () => {
  const { ref } = await vi.importActual<typeof import('vue')>('vue')
  return { useReservedBackordersCount: () => ({ count: ref(0) }) }
})
vi.mock('@/features/shipping/delivery-zones/composables/usePendingZoneValidationsCount', async () => {
  const { ref } = await vi.importActual<typeof import('vue')>('vue')
  return { usePendingZoneValidationsCount: () => ({ count: ref(0) }) }
})
vi.mock('@/features/chatbot/requests/composables/usePendingCancellationsCount', async () => {
  const { ref } = await vi.importActual<typeof import('vue')>('vue')
  return { usePendingCancellationsCount: () => ({ count: ref(0) }) }
})
vi.mock('@/features/notifications/components/NotificationsHost.vue', () => ({
  default: { name: 'NotificationsHost', template: '<span />' },
}))

vi.mock('@/app/composables/useDashboard', async () => {
  const { ref } = await vi.importActual<typeof import('vue')>('vue')
  const isSidebarOpen = ref(false)
  const isSidebarCollapsed = ref(false)
  const isSearchOpen = ref(false)
  return {
    useDashboard: () => ({
      isSidebarOpen,
      isSidebarCollapsed,
      isSearchOpen,
      searchGroups: ref([]),
      openSearch: vi.fn(),
      toggleSidebarOpen: vi.fn(),
      toggleSidebarCollapse: vi.fn(),
    }),
  }
})

enableAutoUnmount(afterEach)

const GENERAL_STORAGE_KEY = 'hound-dashboard-sidebar-shell'
const SALE_PATH = '/pos/ventas/nueva'

function setWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width })
  window.dispatchEvent(new Event('resize'))
}

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mountWithUApp(DashboardLayout, { global: { plugins: [router] } })
  await flushPromises()
  await nextTick()
  return { wrapper, router }
}

function sidebar(wrapper: ReturnType<typeof mountWithUApp>) {
  return wrapper.get('.hf-shell-sidebar')
}

beforeEach(() => {
  localStorage.clear()
  useDashboard().isSidebarCollapsed.value = false
  setWidth(1366)
})

describe('DashboardLayout — POS sidebar rail below 1600 px (T4a S11)', () => {
  it('shows icons only on the sale screen below 1600 px even when the general sidebar is open', async () => {
    const { wrapper } = await mountAt(SALE_PATH)

    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('true')
    expect(sidebar(wrapper).attributes('style') ?? '').toContain('--width: 76px')
    // The general preference is not touched by the rail.
    expect(useDashboard().isSidebarCollapsed.value).toBe(false)
  })

  it('expands on click and remembers the choice in localStorage', async () => {
    const { wrapper } = await mountAt(SALE_PATH)

    await wrapper.get('.hf-shell-collapse').trigger('click')
    await nextTick()

    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('false')
    expect(localStorage.getItem(POS_SIDEBAR_EXPANDED_STORAGE_KEY)).toBe('true')

    const again = await mountAt(SALE_PATH)
    expect(sidebar(again.wrapper).attributes('data-collapsed')).toBe('false')
  })

  it('collapses again on click and remembers the rail', async () => {
    localStorage.setItem(POS_SIDEBAR_EXPANDED_STORAGE_KEY, 'true')
    const { wrapper } = await mountAt(SALE_PATH)
    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('false')

    await wrapper.get('.hf-shell-collapse').trigger('click')
    await nextTick()

    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('true')
    expect(localStorage.getItem(POS_SIDEBAR_EXPANDED_STORAGE_KEY)).toBe('false')
  })

  it('keeps the general preference on the sale screen from 1600 px', async () => {
    setWidth(1920)
    const { wrapper } = await mountAt(SALE_PATH)

    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('false')
  })

  it('leaves every other screen unchanged below 1600 px', async () => {
    const { wrapper } = await mountAt('/pos/ventas')

    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('false')
    expect(localStorage.getItem(POS_SIDEBAR_EXPANDED_STORAGE_KEY)).toBeNull()
  })

  it('never writes the rail into the general sidebar preference', async () => {
    localStorage.setItem(GENERAL_STORAGE_KEY, JSON.stringify({ size: 256, collapsed: false }))
    const { wrapper, router } = await mountAt(SALE_PATH)
    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('true')

    await router.push('/pos/ventas')
    await flushPromises()
    await nextTick()

    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('false')
    expect(JSON.parse(localStorage.getItem(GENERAL_STORAGE_KEY) ?? '{}').collapsed).toBe(false)
    expect(useDashboard().isSidebarCollapsed.value).toBe(false)
  })
})

describe('DashboardLayout — POS top bar and flush workspace (T4a S1)', () => {
  it('replaces the breadcrumb with the sale-tabs slot on the sale screen', async () => {
    const { wrapper } = await mountAt(SALE_PATH)

    expect(wrapper.find('.hf-shell-navbar [data-hf-shell-navbar-slot]').exists()).toBe(true)
    expect(wrapper.find('.hf-shell-navbar .hf-shell-breadcrumb').exists()).toBe(false)
    expect(wrapper.find('.hf-shell-workspace').classes()).toContain('hf-shell-workspace--flush')
  })

  it('keeps the breadcrumb and the padded workspace on other screens', async () => {
    const { wrapper } = await mountAt('/pos/ventas')

    expect(wrapper.find('.hf-shell-navbar [data-hf-shell-navbar-slot]').exists()).toBe(false)
    expect(wrapper.find('.hf-shell-navbar .hf-shell-breadcrumb').exists()).toBe(true)
    expect(wrapper.find('.hf-shell-workspace').classes()).not.toContain('hf-shell-workspace--flush')
  })
})
