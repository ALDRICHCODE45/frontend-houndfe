// DriverRouteCard.spec.ts — STRICT-TDD tests for the driver route card.
//
// Contract (sdd delivery-routes S6b, design.md §4.2, §11, REQ-DRC-001..008):
//   - Mobile-first card for ONE own ACTIVE route (the driver list is card-first,
//     distinct from the manager's dense table; design §4.1 vs §4.2).
//   - Renders:
//       * A status badge (tone + label) sourced from `DELIVERY_ROUTE_STATUS_*`
//         maps (single source — manager + driver share the labels).
//       * The route by its creation day, never by its id.
//       * The driver name (from `route.driver?.name`); falls back to "—" when
//         the projection is null (the route is the driver's own, so the name is
//         almost always present — fallback is defensive).
//       * The stop-progress counter (`buildStopProgress`) — `"Sin paradas"`
//         when `stops.length === 0`, otherwise `"{completed}/{total}"`.
//   - The ENTIRE card is a tap target (REQ-DRC-007 mobile-first affordance).
//     Tapping it emits `select` with the route id; the parent owns navigation
//     so the card stays decoupled from vue-router.
//   - Loading / empty / error states are owned by the list view (the card is
//     the row renderer; the list view passes `null` arrays + flags from
//     `useDriverActiveRoutes`). The card itself receives a non-null route
//     and renders.
//
// Co-located spec mirrors the precedent of `DeliveryRouteReorderPanel.spec.ts`:
// mocks the card's child UI affordances where possible (StatusBadge),
// and asserts the public surface via stable testids + emitted events.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick } from 'vue'
import { defineComponent, h } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import DriverRouteCard from '../DriverRouteCard.vue'
import type { DeliveryRouteResponseDto } from '../../interfaces/delivery-route.types'

// ─── Stubs ──────────────────────────────────────────────────────────────────
const UButtonStub = defineComponent({
  name: 'UButton',
  props: ['label', 'icon', 'disabled', 'color', 'variant', 'size', 'block'],
  emits: ['click'],
  template:
    '<button :disabled="disabled" :data-testid="$attrs[\'data-testid\']" :data-label="label" @click.prevent="$emit(\'click\')"><slot />{{ label }}</button>',
})

const StatusBadgeStub = defineComponent({
  name: 'StatusBadge',
  props: ['tone', 'label'],
  template:
    '<span data-testid="status-badge-stub" :data-tone="tone" :data-label="label">{{ label }}</span>',
})

// ─── Fixture helpers ────────────────────────────────────────────────────────
function makeStop(sortOrder: number, overrides: Partial<{ id: string; status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED' }> = {}): {
  id: string
  saleId: string
  saleFolio: string | null
  sortOrder: number
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED'
  checkedInAt: string | null
  completedAt: string | null
  customer: { id: string; name: string; email: string | null } | null
  shippingAddress: null
} {
  return {
    id: overrides.id ?? `s${sortOrder + 1}`,
    saleId: `sale-${sortOrder + 1}`,
    saleFolio: `F-${sortOrder + 1}`,
    sortOrder,
    status: overrides.status ?? 'PENDING',
    checkedInAt: null,
    completedAt: null,
    customer: { id: `c${sortOrder + 1}`, name: `Cliente ${sortOrder + 1}`, email: null },
    shippingAddress: null,
  }
}

function makeRoute(overrides: Partial<{
  id: string
  status: 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED'
  stops: ReturnType<typeof makeStop>[]
  driver: { id: string; name: string; email: string } | null
}> = {}): DeliveryRouteResponseDto {
  return {
    id: overrides.id ?? 'route-abc12345',
    status: overrides.status ?? 'ACTIVE',
    driver: overrides.driver !== undefined ? overrides.driver : { id: 'd1', name: 'Ana Repartidor', email: 'ana@x' },
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    notes: null,
    stops: overrides.stops ?? [],
    timeline: [],
  }
}

function mountCard(props: Record<string, unknown> = {}) {
  const wrapper = mount(DriverRouteCard, {
    props: { route: makeRoute(), ...props },
    global: {
      stubs: {
        UApp,
        UButton: UButtonStub,
        StatusBadge: StatusBadgeStub,
      },
    },
  })
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('DriverRouteCard — rendering (design §4.2, REQ-DRC-001)', () => {
  it('never shows the route id', async () => {
    const route = makeRoute({ id: 'route-abcdef1234567890' })
    const wrapper = mountCard({ route })
    await flushPromises()
    expect(wrapper.text()).not.toContain('route-ab')
  })

  it('does not repeat the driver name: the list is already scoped to the driver', async () => {
    const route = makeRoute({ driver: { id: 'd1', name: 'Ana Repartidor', email: 'a@x' } })
    const wrapper = mountCard({ route })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Ana Repartidor')
  })

  it('renders the status badge with the correct tone + Spanish label', async () => {
    const route = makeRoute({ status: 'ACTIVE' })
    const wrapper = mountCard({ route })
    await flushPromises()
    const badge = wrapper.find('[data-testid="status-badge-stub"]')
    expect(badge.exists()).toBe(true)
    expect(badge.attributes('data-tone')).toBe('info')
    expect(badge.attributes('data-label')).toBe('Activa')
  })

  it('renders the mission: title, progress bar, target stop, notes and call to action', async () => {
    const route = {
      ...makeRoute({
        stops: [makeStop(0, { status: 'COMPLETED' }), makeStop(1, { status: 'SKIPPED' }), makeStop(2, { status: 'PENDING' })],
      }),
      notes: 'Llevar cambio',
      timeline: [{ type: 'ROUTE_CREATED' as const, at: '2026-10-14T08:00:00', actor: null }],
    }
    const wrapper = mountCard({ route })
    await flushPromises()
    expect(wrapper.find('[data-testid="driver-route-card-title"]').text()).toBe('Ruta del 14 oct')
    const bar = wrapper.find('[data-testid="driver-route-card-progress"]')
    expect(bar.attributes('role')).toBe('progressbar')
    expect(bar.attributes('aria-valuenow')).toBe('1')
    expect(bar.attributes('aria-valuemax')).toBe('3')
    expect(wrapper.find('[data-testid="driver-route-card-progress-fill"]').attributes('style')).toContain('width: 33%')
    expect(wrapper.text()).toContain('1 de 3 entregadas')
    expect(wrapper.text()).toContain('1 omitida')
    const target = wrapper.find('[data-testid="driver-route-card-target"]')
    expect(target.text()).toContain('Parada actual')
    expect(target.text()).toContain('#3')
    expect(target.text()).toContain('Cliente 3')
    expect(target.text()).toContain('F-3')
    expect(wrapper.find('[data-testid="driver-route-card-notes"]').text()).toContain('Llevar cambio')
    const cta = wrapper.find('[data-testid="driver-route-card-cta"]')
    expect(cta.text()).toContain('Continuar ruta')
    expect(cta.classes()).toContain('hf-primary-control')
  })

  it('shows "Todas las paradas atendidas" and "Ver ruta" once every stop is attended', async () => {
    const route = makeRoute({ stops: [makeStop(0, { status: 'COMPLETED' })] })
    const wrapper = mountCard({ route })
    await flushPromises()
    expect(wrapper.find('[data-testid="driver-route-card-target"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Todas las paradas atendidas')
    expect(wrapper.find('[data-testid="driver-route-card-cta"]').text()).toContain('Ver ruta')
  })

  // T7 (L11): a never-started route never says «Continuar ruta».
  it('a DRAFT route shows «Ver ruta», or «Iniciar ruta» when the parent says it can be started', async () => {
    const route = makeRoute({ status: 'DRAFT', stops: [makeStop(0)] })
    const plain = mountCard({ route })
    await flushPromises()
    expect(plain.find('[data-testid="driver-route-card-cta"]').text()).toBe('Ver ruta')
    const startable = mountCard({ route, canStart: true })
    await flushPromises()
    expect(startable.find('[data-testid="driver-route-card-cta"]').text()).toBe('Iniciar ruta')
  })

  it('renders "Sin paradas" when the route has no stops', async () => {
    const route = makeRoute({ stops: [] })
    const wrapper = mountCard({ route })
    await flushPromises()
    expect(wrapper.text()).toContain('Sin paradas')
  })
})

describe('DriverRouteCard — tap target (REQ-DRC-007, design §11)', () => {
  it('exposes a stable testid for the tap target (the entire card)', async () => {
    const route = makeRoute()
    const wrapper = mountCard({ route })
    await flushPromises()
    expect(wrapper.find('[data-testid="driver-route-card"]').exists()).toBe(true)
  })

  it('emits "select" with the route id when the card is tapped', async () => {
    const route = makeRoute({ id: 'route-xyz' })
    const wrapper = mountCard({ route })
    await flushPromises()
    await wrapper.find('[data-testid="driver-route-card"]').trigger('click')
    await nextTick()
    const events = wrapper.emitted('select')
    expect(events).toBeTruthy()
    expect(events![events!.length - 1]).toEqual(['route-xyz'])
  })

  it('emits "select" with the latest route id when the prop changes', async () => {
    const route = makeRoute({ id: 'route-A' })
    const wrapper = mountCard({ route })
    await flushPromises()
    await wrapper.setProps({ route: makeRoute({ id: 'route-B' }) })
    await wrapper.find('[data-testid="driver-route-card"]').trigger('click')
    await nextTick()
    const events = wrapper.emitted('select')
    expect(events![events!.length - 1]).toEqual(['route-B'])
  })

  it('emits keyboard activation (Enter / Space) on the tap target (a11y)', async () => {
    // Mobile-first doesn't excuse keyboard parity — the tap target is a button
    // under the hood and reacts to native button activation events.
    const route = makeRoute({ id: 'route-kb' })
    const wrapper = mountCard({ route })
    await flushPromises()
    const tapTarget = wrapper.find('[data-testid="driver-route-card"]')
    await tapTarget.trigger('keydown', { key: 'Enter' })
    await tapTarget.trigger('keydown', { key: ' ' })
    await nextTick()
    const events = wrapper.emitted('select')
    expect(events).toBeTruthy()
    expect(events!.length).toBeGreaterThanOrEqual(2)
    expect(events![0]).toEqual(['route-kb'])
  })
})

describe('DriverRouteCard — status badge per status (REQ-DRC-001, design §11)', () => {
  it('renders the ACTIVE badge with the info tone', async () => {
    const route = makeRoute({ status: 'ACTIVE' })
    const wrapper = mountCard({ route })
    await flushPromises()
    const badge = wrapper.find('[data-testid="status-badge-stub"]')
    expect(badge.attributes('data-tone')).toBe('info')
    expect(badge.attributes('data-label')).toBe('Activa')
  })

  it('renders the COMPLETED badge with the success tone', async () => {
    const route = makeRoute({ status: 'COMPLETED' })
    const wrapper = mountCard({ route })
    await flushPromises()
    const badge = wrapper.find('[data-testid="status-badge-stub"]')
    expect(badge.attributes('data-tone')).toBe('success')
    expect(badge.attributes('data-label')).toBe('Completada')
  })
})

describe('DriverRouteCard — mobile-first touch target (S7, REQ-DRC-008, design §11)', () => {
  it('applies the 44px min-height class to the tap target (mobile-first touch target)', async () => {
    // jsdom has no layout engine, so we assert on the PRESENT Tailwind class
    // (`min-h-11` → `min-height: 2.75rem` = 44px in Tailwind v4) instead of
    // computed style. The driver holds the phone in one hand and the entire
    // card is the tap target — the 44px floor is the contract (REQ-DRC-008).
    const route = makeRoute()
    const wrapper = mountCard({ route })
    await flushPromises()
    const tapTarget = wrapper.find('[data-testid="driver-route-card"]')
    expect(tapTarget.exists()).toBe(true)
    expect(tapTarget.classes()).toContain('min-h-11')
  })

  it('keeps the existing layout classes alongside the new touch-target class (no contract drift)', async () => {
    // Regression pin — S7 is a polish pass; we do not remove the existing
    // `flex w-full flex-col` shell classes. The card's tap target identity
    // (full-width column) survives the addition of `min-h-11`.
    const route = makeRoute()
    const wrapper = mountCard({ route })
    await flushPromises()
    const tapTarget = wrapper.find('[data-testid="driver-route-card"]')
    expect(tapTarget.classes()).toContain('flex')
    expect(tapTarget.classes()).toContain('w-full')
    expect(tapTarget.classes()).toContain('flex-col')
    expect(tapTarget.classes()).toContain('min-h-11')
  })
})

describe('DriverRouteCard — prop contract', () => {
  it('defines a single typed `route` prop (DeliveryRouteResponseDto)', async () => {
    // The card never accepts multiple routes / a list — the parent renders one
    // card per route (v-for in the list view, design §4.2 row pattern).
    const route = makeRoute()
    const wrapper = mountCard({ route })
    await flushPromises()
    expect(wrapper.exists()).toBe(true)
  })
})
