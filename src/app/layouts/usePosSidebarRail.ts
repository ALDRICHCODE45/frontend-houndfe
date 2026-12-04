import { computed, ref, watch, type Ref } from 'vue'
import { useWindowSize } from '@vueuse/core'
import type { RouteLocationNormalizedLoaded } from 'vue-router'

/**
 * T4a (pos-sale-ux-redesign S1 + S11): the POS sale screen (it also hosts
 * «Pasar a pedido») is the only place where the shell gives its width to the
 * work. There, below 1600 px, the sidebar shows icons only; a click on the
 * collapse control expands it and that choice is remembered. Everywhere else,
 * and on the sale screen from 1600 px, the general sidebar preference applies
 * unchanged (it lives in Nuxt UI's `hound-dashboard-sidebar-shell` entry; the
 * rail never writes there).
 */

/** Route names and paths of the sale + order workspace. */
export const POS_WORKSPACE_ROUTE_NAMES: readonly string[] = ['pos-sales']
export const POS_WORKSPACE_PATHS: readonly string[] = ['/pos/ventas/nueva']

/** Below this viewport width the POS workspace shows the icon rail. */
export const POS_RAIL_MAX_WIDTH = 1600

/** `'true'` when the cashier expanded the sidebar on the POS workspace; absent or `'false'` = rail. */
export const POS_SIDEBAR_EXPANDED_STORAGE_KEY = 'hf-pos-sidebar-expanded'

export function isPosWorkspaceRoute(route: Pick<RouteLocationNormalizedLoaded, 'name' | 'path'>): boolean {
  return (
    (typeof route.name === 'string' && POS_WORKSPACE_ROUTE_NAMES.includes(route.name)) ||
    POS_WORKSPACE_PATHS.includes(route.path)
  )
}

function readExpanded(): boolean {
  try {
    return localStorage.getItem(POS_SIDEBAR_EXPANDED_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

function writeExpanded(value: boolean) {
  try {
    localStorage.setItem(POS_SIDEBAR_EXPANDED_STORAGE_KEY, String(value))
  } catch {
    // Storage unavailable (private mode): the choice lasts for this page only.
  }
}

/** Sidebar id used while the rail rule applies (Nuxt UI entry `<storage-key>-sidebar-shell-pos`). */
export const POS_RAIL_SIDEBAR_ID = 'shell-pos'

export function usePosSidebarRail(
  route: Pick<RouteLocationNormalizedLoaded, 'name' | 'path'>,
  generalCollapsed: Ref<boolean>,
  dashboardStorageKey = 'hound-dashboard',
) {
  const { width } = useWindowSize()
  const expanded = ref(readExpanded())

  const isPosWorkspace = computed(() => isPosWorkspaceRoute(route))
  const railActive = computed(() => isPosWorkspace.value && width.value < POS_RAIL_MAX_WIDTH)

  /** The value bound to the sidebar: the rail choice on the POS workspace, the general one elsewhere. */
  const collapsed = computed<boolean>({
    get: () => (railActive.value ? !expanded.value : generalCollapsed.value),
    set: (value) => {
      if (railActive.value) {
        if (expanded.value === !value) return
        expanded.value = !value
        writeExpanded(!value)
        return
      }
      generalCollapsed.value = value
    },
  })

  /**
   * Nuxt UI persists the sidebar under `<storage-key>-sidebar-<id>`. The rail
   * uses its own id so its state can never overwrite the general preference.
   */
  const sidebarId = computed(() => (railActive.value ? POS_RAIL_SIDEBAR_ID : 'shell'))

  // The rail choice above is the single source of truth: before the rail sidebar
  // mounts, its Nuxt UI entry is aligned with it (Nuxt UI renders from its entry).
  const nuxtRailKey = `${dashboardStorageKey}-sidebar-${POS_RAIL_SIDEBAR_ID}`
  watch(
    railActive,
    (active) => {
      if (!active) return
      try {
        const stored = JSON.parse(localStorage.getItem(nuxtRailKey) ?? 'null') as { size?: number } | null
        localStorage.setItem(
          nuxtRailKey,
          JSON.stringify({ size: stored?.size ?? 256, collapsed: !expanded.value }),
        )
      } catch {
        // Unreadable entry or no storage: Nuxt UI falls back to the bound value.
      }
    },
    { immediate: true, flush: 'sync' },
  )

  return { isPosWorkspace, railActive, collapsed, sidebarId }
}
