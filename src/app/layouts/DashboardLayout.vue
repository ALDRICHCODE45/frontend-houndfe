<script setup lang="ts">
import './styles/unified-shell.css'

import { computed, provide, ref } from 'vue'
import { useRoute } from 'vue-router'
import { createReusableTemplate } from '@vueuse/core'
import type { NavigationMenuItem } from '@nuxt/ui'
import { useSidebar } from '@/app/composables/useSidebar'
import { useDashboard } from '@/app/composables/useDashboard'
import { useBreadcrumb } from '@/app/composables/useBreadcrumb'
import { defineShortcuts } from '@nuxt/ui/runtime/composables/defineShortcuts.js'
import { CHATBOT_REQUESTS_PATH, PENDING_REFUNDS_PATH, ZONE_VALIDATIONS_PATH } from '@/app/navigation/navigation.registry'
import { usePendingCancellationsCount } from '@/features/chatbot/requests/composables/usePendingCancellationsCount'
import { usePendingRefundsCount } from '@/features/POS/refunds/composables/usePendingRefundsCount'
import { usePermissionsFreshness } from '@/features/auth/composables/usePermissionsFreshness'
import { BACKORDERS_PATH, useReservedBackordersCount } from '@/features/POS/backorders'
import { usePendingZoneValidationsCount } from '@/features/shipping/delivery-zones/composables/usePendingZoneValidationsCount'
import NotificationsHost from '@/features/notifications/components/NotificationsHost.vue'
import GlobalSearchPalette from '@/features/global-search/components/GlobalSearchPalette.vue'
import { provideGlobalSearchContext } from '@/features/global-search/context/searchContext'
import { createHttpSearchSources } from '@/features/global-search/remote/httpRemoteSource'
import type { BranchOption } from '@/features/global-search/sources/actions'
import { withNavBadges } from './navBadges'
import { usePosSidebarRail } from './usePosSidebarRail'
import { SHELL_NAVBAR_SLOT_KEY } from './shellNavbarSlot'

const {
  tenants,
  currentTenantLabel,
  currentTenantSlug,
  showTenantSwitcher,
  switchTenant,
  teamsItems,
  tenantShortcuts,
  user,
  userItems,
  getNavigationItems,
  changeColorMode,
} = useSidebar()

const { isSidebarOpen, isSidebarCollapsed, isSearchOpen, openSearch } = useDashboard()

// ODD global-search T3a: the shell palette replaces UDashboardSearch. Routed screens
// (today the sale screen) lend it context actions through this registry.
provideGlobalSearchContext()
// T3b/T3c: live GET /search and the per-user server recents (/me/search-recents).
const searchSources = createHttpSearchSources()

/** Branch rows for the palette: the same list (and S + number order) as the switcher. */
const searchBranches = computed<BranchOption[]>(() =>
  showTenantSwitcher.value
    ? tenants.value.map((tenant) => ({
        id: tenant.id,
        name: tenant.name,
        current: tenant.slug ? tenant.slug === currentTenantSlug.value : tenant.name === currentTenantLabel.value,
      }))
    : [],
)

const { breadcrumb } = useBreadcrumb()

const route = useRoute()

// T4a (pos-sale-ux-redesign S1 + S11): on the POS sale screen below 1600 px the
// sidebar is an icon rail (expanded on click, remembered); the bound value is
// the general preference everywhere else. The sale screen also takes the
// navbar's left side for its open-sale tabs and a flush, full-height workspace.
const {
  isPosWorkspace,
  collapsed: sidebarCollapsed,
  sidebarId,
} = usePosSidebarRail(route, isSidebarCollapsed)

const navbarSlot = ref<HTMLElement | null>(null)
provide(SHELL_NAVBAR_SLOT_KEY, navbarSlot)

const workspaceBodyClass = computed(() =>
  isPosWorkspace.value
    ? 'overflow-x-hidden hf-shell-workspace hf-shell-workspace--flush'
    : 'overflow-x-hidden hf-shell-workspace',
)

// A permission granted or revoked by an administrator reaches this open session on its own.
usePermissionsFreshness()

// Pending refunds count on its nav entry; no request without SaleRefund read.
const { count: pendingRefundsCount } = usePendingRefundsCount()
// Apartados (counts.RESERVED) on «Pedidos por reposición»; no request without read:Backorder.
const { count: reservedBackordersCount } = useReservedBackordersCount()
// Pending chatbot zone validations; no request without validate:DeliveryZone.
const { count: pendingZoneValidationsCount } = usePendingZoneValidationsCount()
// Pending CANCELLATION approvals on «Solicitudes»; only with approve:SaleCancellation (0 otherwise).
const { count: pendingCancellationsCount } = usePendingCancellationsCount()

// First LETTER of the label: the super-admin scope is "(Global)", whose first
// character is a parenthesis.
const tenantInitial = computed(
  () => currentTenantLabel.value.match(/\p{L}/u)?.[0]?.toUpperCase() ?? 'G',
)

const tenantTriggerLabel = computed(() => `Seleccionar sucursal: ${currentTenantLabel.value}`)

/**
 * The sidebar content is shared between the desktop rail and the mobile
 * drawer. The drawer always renders expanded (`collapsed = false`) so a
 * collapsed desktop rail never leaks an inaccessible icon-only drawer (S2/S4).
 */
const [DefineSidebarContent, ReuseSidebarContent] = createReusableTemplate({
  props: { collapsed: Boolean, inDrawer: Boolean },
})

/**
 * Route-aware active state. The shell CSS owns the visual treatment through
 * `.hf-shell-nav-active` on both group headings and child links. Kept local to
 * the layout so the composition layer decorates items and `useSidebar` keeps
 * only the unchanged CASL/permissioned item tree.
 */
function isActivePath(to: unknown, path: string): boolean {
  if (typeof to !== 'string') return false
  return path === to || path.startsWith(`${to}/`)
}

function navigationFor(collapsed: boolean): NavigationMenuItem[] {
  const path = route.path

  const items = withNavBadges(getNavigationItems(collapsed), {
    [PENDING_REFUNDS_PATH]: pendingRefundsCount.value,
    [BACKORDERS_PATH]: reservedBackordersCount.value,
    [ZONE_VALIDATIONS_PATH]: pendingZoneValidationsCount.value,
    [CHATBOT_REQUESTS_PATH]: pendingCancellationsCount.value,
  })

  return items.map((item) => {
    const children = item.children ?? []
    // Only the most specific match is active: /sistema/envios/validaciones is not also «Envíos».
    const activeChildTo = children
      .map((child) => child.to)
      .filter((to): to is string => isActivePath(to, path))
      .sort((a, b) => b.length - a.length)[0]
    const childActive = activeChildTo !== undefined
    const selfActive = isActivePath(item.to, path)

    return {
      ...item,
      class: childActive || selfActive ? 'hf-shell-nav-active' : item.class,
      // ROLES-20: the group that holds the current screen starts open; the
      // others stay closed (S6). Read only when the menu mounts.
      defaultOpen: item.defaultOpen || childActive,
      children: children.map((child) => ({
        ...child,
        class: child.to === activeChildTo ? 'hf-shell-nav-active' : child.class,
      })),
    }
  })
}

// `s-1` … `s-9` are chained: S, then the branch's list number. Like `o` and
// `t`, they are ignored while focus is in a text field.
defineShortcuts(
  computed(() => ({
    o: () => (sidebarCollapsed.value = !sidebarCollapsed.value),
    t: () => changeColorMode(),
    ...tenantShortcuts.value,
  })),
)

</script>

<template>
  <UDashboardGroup class="hf-shell" unit="px" storage="local" storage-key="hound-dashboard">
    <!--
      Shared sidebar content. One definition drives the desktop rail, the
      collapsed rail and the mobile drawer so the trio never drifts.
    -->
    <DefineSidebarContent v-slot="{ collapsed, inDrawer }">
      <!--
        S7: the brand row reuses the real login logo asset
        (`/hounfeLogos/primary.png`, the same file the login card renders) instead of
        the v0 text imitation. The CSS unit owns `.hf-shell-brand-logo` sizing,
        including the compact-rail rule.
      -->
      <div class="hf-shell-brand">
        <img src="/hounfeLogos/primary.png" alt="HounFe" class="hf-shell-brand-logo" />
      </div>

      <!-- Tenant switcher: real tenant data, existing dropdown behavior -->
      <div class="px-4 py-3">
        <UTooltip
          :text="currentTenantLabel"
          :disabled="!collapsed"
          :delay-duration="0"
          :content="{ side: 'right' }"
        >
          <UDropdownMenu
            v-if="showTenantSwitcher"
            :items="teamsItems"
            :content="{ align: 'start', collisionPadding: 12 }"
            :ui="{ content: 'hf-shell-portal hf-shell-menu hf-shell-tenant-menu' }"
          >
            <button type="button" class="hf-shell-tenant" :aria-label="tenantTriggerLabel">
              <span class="hf-shell-tenant-tile" aria-hidden="true">{{ tenantInitial }}</span>
              <span v-if="!collapsed" class="min-w-0 flex-1">
                <strong class="block truncate">{{ currentTenantLabel }}</strong>
                <small v-if="currentTenantSlug" class="block truncate text-muted">
                  {{ currentTenantSlug }}
                </small>
              </span>
              <UIcon v-if="!collapsed" name="i-lucide-chevrons-up-down" class="size-4 shrink-0" />
            </button>
          </UDropdownMenu>

          <!-- Single-tenant: label only, no switcher (existing behavior) -->
          <div v-else class="hf-shell-tenant">
            <span class="hf-shell-tenant-tile" aria-hidden="true">{{ tenantInitial }}</span>
            <span v-if="!collapsed" class="min-w-0 flex-1">
              <strong class="block truncate">{{ currentTenantLabel }}</strong>
              <small v-if="currentTenantSlug" class="block truncate text-muted">
                {{ currentTenantSlug }}
              </small>
            </span>
          </div>
        </UTooltip>
      </div>

      <!-- Shell search trigger: opens the shared dashboard search -->
      <div class="px-4 pb-3">
        <UDashboardSearchButton
          :collapsed="collapsed"
          tooltip
          label="Buscar..."
          class="hf-shell-search"
        />
      </div>

      <UNavigationMenu
        class="hf-shell-nav"
        :items="navigationFor(collapsed)"
        :collapsed="collapsed"
        orientation="vertical"
        tooltip
        popover
        :ui="{ content: 'hf-shell-portal hf-shell-nav-portal' }"
      />

      <div class="hf-shell-footer">
        <UDashboardSidebarCollapse
          v-if="!collapsed && !inDrawer"
          variant="ghost"
          class="hf-shell-icon-button mr-auto"
        />

        <UTooltip
          :text="user.name"
          :disabled="!collapsed"
          :delay-duration="0"
          :content="{ side: 'right' }"
        >
          <UDropdownMenu
            :items="userItems"
            :content="{ align: collapsed ? 'start' : 'end', collisionPadding: 12 }"
            :ui="{ content: 'min-w-48 hf-shell-portal hf-shell-menu' }"
          >
            <button type="button" class="hf-shell-user" aria-label="Abrir menú de usuario">
              <UAvatar :alt="user.avatar.alt" :text="user.avatar.text" size="sm" />
              <span v-if="!collapsed" class="min-w-0 flex-1 truncate">{{ user.name }}</span>
              <UIcon v-if="!collapsed" name="i-lucide-chevrons-up-down" class="size-4 shrink-0" />
            </button>
          </UDropdownMenu>
        </UTooltip>
      </div>
    </DefineSidebarContent>

    <!-- Sidebar (desktop rail + mobile drawer) -->
    <UDashboardSidebar
      :id="sidebarId"
      :key="sidebarId"
      v-model:open="isSidebarOpen"
      v-model:collapsed="sidebarCollapsed"
      resizable
      collapsible
      :min-size="232"
      :default-size="256"
      :max-size="320"
      :collapsed-size="76"
      class="hf-shell-sidebar"
    >
      <template #default="{ collapsed }">
        <ReuseSidebarContent :collapsed="collapsed" :in-drawer="false" />
      </template>

      <!--
        Native mobile drawer. Overriding `#content` keeps the drawer expanded
        regardless of the desktop rail state, while the `hf-shell-portal`
        boundary repeats the shell palette for the teleported surface.
      -->
      <template #content="{ close }">
        <div
          class="hf-shell-sidebar hf-shell-portal hf-shell-drawer relative flex h-full flex-col"
          data-hf-shell-drawer
        >
          <ReuseSidebarContent :collapsed="false" :in-drawer="true" />

          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            aria-label="Cerrar navegación"
            class="hf-shell-drawer-close absolute end-2 top-2"
            @click="close"
          />
        </div>
      </template>
    </UDashboardSidebar>

    <!-- Main panel: workspace plane on the body, routed content untouched -->
    <UDashboardPanel id="main-panel" :ui="{ body: workspaceBodyClass }">
      <template #header>
        <!--
          The installed native UDashboardSidebarToggle stays enabled (`toggle`
          defaults to true) as the accessible mobile trigger below `lg`; the
          separate UDashboardSidebarCollapse in `#left` remains the desktop
          collapse control.
        -->
        <UDashboardNavbar
          class="hf-shell-navbar"
          :ui="{ left: 'gap-3', right: 'hf-shell-actions', toggle: 'size-11' }"
        >
          <template #left>
            <UDashboardSidebarCollapse
              variant="ghost"
              class="hf-shell-icon-button hf-shell-collapse shrink-0"
            />

            <!-- T4a: the POS sale screen teleports its open-sale tabs here. -->
            <div
              v-if="isPosWorkspace"
              ref="navbarSlot"
              class="hf-shell-navbar-slot"
              data-hf-shell-navbar-slot
            />

            <nav v-else aria-label="breadcrumb" class="hf-shell-breadcrumb">
              <template v-for="(item, index) in breadcrumb" :key="index">
                <UIcon
                  v-if="index > 0"
                  name="i-lucide-chevron-right"
                  class="hf-shell-breadcrumb-ancestor size-3.5 shrink-0"
                />
                <span
                  :class="[
                    'hf-shell-breadcrumb-item',
                    index === breadcrumb.length - 1
                      ? 'hf-shell-breadcrumb-current'
                      : 'hf-shell-breadcrumb-ancestor',
                  ]"
                  :title="item.label"
                  :aria-current="index === breadcrumb.length - 1 ? 'page' : undefined"
                >
                  {{ item.label }}
                </span>
              </template>
            </nav>
          </template>

          <template #right>
            <UButton
              icon="i-lucide-search"
              color="neutral"
              variant="ghost"
              aria-label="Buscar"
              class="hf-shell-icon-button"
              :ui="{ leadingIcon: 'shrink-0 size-4.5' }"
              @click="openSearch"
            />
            <!--
              Notifications bell + side panel. Renders only for an authenticated
              user with a tenant (notices belong to a person in a branch).
            -->
            <NotificationsHost />
            <UColorModeButton
              class="hf-shell-icon-button"
              :ui="{ leadingIcon: 'shrink-0 size-4.5' }"
            />
            <UDropdownMenu
              :items="userItems"
              :content="{ align: 'end', collisionPadding: 12 }"
              :ui="{ content: 'min-w-48 hf-shell-portal hf-shell-menu' }"
            >
              <UButton
                :avatar="user.avatar"
                color="neutral"
                variant="ghost"
                square
                class="hf-shell-avatar-button"
                aria-label="Abrir menú de usuario"
              />
            </UDropdownMenu>
          </template>
        </UDashboardNavbar>
      </template>

      <!-- AUTH-RRHH-20: the one main landmark of the app, around the routed content only. -->
      <template #body>
        <main id="contenido-principal" class="hf-shell-main">
          <slot />
        </main>
      </template>
    </UDashboardPanel>

    <!--
      Global search (ODD global-search T3a, direction A). Ctrl K, the sidebar
      search button and the navbar «Buscar» open it; focus returns to the
      trigger on close (it used to be blurred).
    -->
    <GlobalSearchPalette
      v-model:open="isSearchOpen"
      :branches="searchBranches"
      :current-branch-name="currentTenantLabel"
      :switch-branch="switchTenant"
      :toggle-color-mode="changeColorMode"
      :remote="searchSources.remote"
      :recents="searchSources.recents"
    />
  </UDashboardGroup>
</template>
