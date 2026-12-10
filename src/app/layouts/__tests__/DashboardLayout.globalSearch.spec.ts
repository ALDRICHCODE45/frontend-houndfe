import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mountWithUApp } from '@/test/mountWithUApp'
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- vue-tsc resolves this SFC; the editor's plain TS language service cannot.
// @ts-ignore -- vue-tsc resolves this SFC; the editor's plain TS language service cannot.
import DashboardLayout from '../DashboardLayout.vue'
import { useDashboard } from '@/app/composables/useDashboard'

/**
 * ODD global-search T3a: the shell's search is the new palette (direction A),
 * shared by every screen. Ctrl K, the sidebar search button and the navbar
 * «Buscar» button still open it.
 */

// ODD global-search T3b/T3c: the layout plugs the live sources (no network in tests).
const searchSources = vi.hoisted(() => ({
  remote: { available: true, searchRemote: vi.fn(async () => ({ groups: [], exact: null })) },
  recents: { list: vi.fn(async () => []), add: vi.fn(async () => {}), clear: vi.fn(async () => {}) },
}))
vi.mock('@/features/auth/composables/usePermissionsFreshness', () => ({ usePermissionsFreshness: vi.fn() }))
vi.mock('@/features/global-search/remote/httpRemoteSource', () => ({
  createHttpSearchSources: () => searchSources,
}))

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
      userItems: ref([]),
      getNavigationItems: vi.fn(() => []),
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
  const isSearchOpen = ref(false)
  const state = {
    isSidebarOpen: ref(false),
    isSidebarCollapsed: ref(false),
    isSearchOpen,
    searchGroups: ref([]),
    openSearch: vi.fn(() => (isSearchOpen.value = true)),
    toggleSidebarOpen: vi.fn(),
    toggleSidebarCollapse: vi.fn(),
  }
  return { useDashboard: () => state }
})

if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

enableAutoUnmount(afterEach)

beforeEach(() => {
  localStorage.clear()
  useDashboard().isSearchOpen.value = false
})

async function mountLayout() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
  })
  await router.push('/dashboard')
  await router.isReady()
  const wrapper = mountWithUApp(DashboardLayout, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

const combobox = () => document.body.querySelector('input[role="combobox"]')

describe('DashboardLayout — global search palette (ODD global-search T3a)', () => {
  it('replaces UDashboardSearch with the new palette bound to the shared open state', () => {
    const sfc = readFileSync(join(__dirname, '..', 'DashboardLayout.vue'), 'utf-8')
    expect(sfc).not.toMatch(/<UDashboardSearch[\s>]/)
    expect(sfc).toMatch(/<GlobalSearchPalette[\s\S]*?v-model:open="isSearchOpen"/)
    // The existing sidebar trigger stays.
    expect(sfc).toMatch(/<UDashboardSearchButton\b/)
  })

  it('plugs the live GET /search source and the server recents into the palette (T3b/T3c)', async () => {
    const sfc = readFileSync(join(__dirname, '..', 'DashboardLayout.vue'), 'utf-8')
    expect(sfc).toMatch(/<GlobalSearchPalette[\s\S]*?:remote="searchSources.remote"[\s\S]*?:recents="searchSources.recents"/)
    searchSources.recents.list.mockClear()
    await mountLayout()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
    await flushPromises()
    expect(searchSources.recents.list).toHaveBeenCalledTimes(1)
  })

  it('opens with Ctrl K', async () => {
    await mountLayout()
    expect(combobox()).toBeNull()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
    await flushPromises()
    await nextTick()
    expect(useDashboard().isSearchOpen.value).toBe(true)
    expect(combobox()).not.toBeNull()
  })

  it('opens from the sidebar search button', async () => {
    const wrapper = await mountLayout()
    await wrapper.find('.hf-shell-search').trigger('click')
    await flushPromises()
    expect(useDashboard().isSearchOpen.value).toBe(true)
    expect(combobox()).not.toBeNull()
  })

  it('opens from the navbar «Buscar» button', async () => {
    const wrapper = await mountLayout()
    await wrapper.find('button[aria-label="Buscar"]').trigger('click')
    await flushPromises()
    expect(combobox()).not.toBeNull()
  })

  it('keeps the dialog name from appLocale-compatible copy («Buscar en el sistema»)', async () => {
    await mountLayout()
    useDashboard().isSearchOpen.value = true
    await flushPromises()
    const dialog = document.body.querySelector('[role="dialog"]')!
    // mountWithUApp has no locale; the palette passes the same Spanish title the locale fix defines.
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent?.trim()).toBe(
      'Buscar en el sistema',
    )
  })
})
