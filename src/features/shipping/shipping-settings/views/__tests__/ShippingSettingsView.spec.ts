import { defineComponent, h, reactive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ShippingSettingsView from '../ShippingSettingsView.vue'

const holder = vi.hoisted(() => ({
  grants: [] as string[],
  confirm: vi.fn(async () => true),
}))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => reactive({
    currentTenantId: 't-1',
    userCan: (action: string, subject: string) => holder.grants.includes(`${action}:${subject}`),
  }),
}))
vi.mock('@/core/shared/composables/useLeaveGuard', () => ({
  useLeaveGuard: vi.fn(),
  confirmLeave: () => holder.confirm(),
}))

const { panel } = vi.hoisted(() => ({
  // Stand-ins for the tab panels: they show what the view passes and can report unsaved edits.
  panel: async (name: string) => {
    const { defineComponent, h } = await import('vue')
    return {
      default: defineComponent({
        name,
        props: ['tenantId', 'canUpdate', 'canReadShipment'],
        emits: ['dirty'],
        setup(props, { emit }) {
          return () =>
            h('div', {
              'data-panel': name,
              'data-can-update': String(props.canUpdate),
              'data-tenant': props.tenantId,
              'data-can-read-shipment': String(props.canReadShipment ?? false),
            }, [
              h('button', { 'data-testid': `${name}-dirty`, onClick: () => emit('dirty', true) }),
            ])
        },
      }),
    }
  },
}))

vi.mock('@/features/shipping/delivery-zones/components/DeliveryZonesPanel.vue', () => panel('zones'))
vi.mock('../../components/ShippingBoxesPanel.vue', () => panel('boxes'))
vi.mock('../../components/ShippingOriginPanel.vue', () => panel('origin'))
vi.mock('../../components/OpeningHoursPanel.vue', () => panel('hours'))
vi.mock('@/features/shipping/shipping-providers/components/ShippingProvidersPanel.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'ProvidersPanelStub',
      props: ['canUpdateOrigin'],
      emits: ['open-origin'],
      setup(props, { emit }) {
        return () =>
          h('div', { 'data-panel': 'providers', 'data-can-update-origin': String(props.canUpdateOrigin) }, [
            h('button', { 'data-testid': 'providers-open-origin', onClick: () => emit('open-origin') }),
          ])
      },
    }),
  }
})

vi.mock('@/features/shipping/support-policy/components/SupportPolicyPanel.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'SupportPanelStub',
      props: ['tenantId', 'canManage'],
      emits: ['dirty'],
      setup(props, { emit }) {
        return () =>
          h('div', { 'data-panel': 'support', 'data-can-manage': String(props.canManage), 'data-tenant': props.tenantId }, [
            h('button', { 'data-testid': 'support-dirty', onClick: () => emit('dirty', true) }),
          ])
      },
    }),
  }
})

const dispose: Array<() => void> = []
async function setup(tab?: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/sistema/envios', component: ShippingSettingsView }],
  })
  await router.push({ path: '/sistema/envios', query: tab ? { tab } : {} })
  const wrapper = mount(defineComponent({ setup: () => () => h('div', [h(ShippingSettingsView)]) }), {
    global: { plugins: [router] },
  })
  dispose.push(() => wrapper.unmount())
  await flushPromises()
  return { wrapper, router }
}

beforeEach(() => {
  holder.grants = ['read:ShippingSettings', 'update:ShippingSettings', 'read:DeliveryZone']
  holder.confirm.mockReset().mockResolvedValue(true)
})
afterEach(() => dispose.splice(0).forEach((fn) => fn()))

describe('ShippingSettingsView (S2)', () => {
  it('Zonas renders the delivery zones panel with read:DeliveryZone', async () => {
    const { wrapper } = await setup('zonas')
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Zonas', 'Cajas', 'Origen', 'Horario'])
    expect(wrapper.find('[data-panel="zones"]').exists()).toBe(true)
  })

  it('without read:DeliveryZone there is no Zonas tab and ?tab=zonas opens Cajas', async () => {
    holder.grants = ['read:ShippingSettings']
    const { wrapper } = await setup('zonas')
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Cajas', 'Origen', 'Horario'])
    expect(wrapper.find('[data-panel="zones"]').exists()).toBe(false)
    expect(wrapper.get('[data-panel="boxes"]').attributes('data-can-update')).toBe('false')
  })

  it('each tab renders its panel for the tenant; edits need update:ShippingSettings', async () => {
    for (const [tab, name] of [['cajas', 'boxes'], ['origen', 'origin'], ['horario', 'hours']] as const) {
      const { wrapper } = await setup(tab)
      const found = wrapper.get(`[data-panel="${name}"]`)
      expect(found.attributes('data-tenant')).toBe('t-1')
      expect(found.attributes('data-can-update')).toBe('true')
    }
  })

  it('Proveedores (read:Shipment) renders the providers panel; «Completar origen» switches to Origen', async () => {
    holder.grants = [...holder.grants, 'read:Shipment']
    const { wrapper, router } = await setup('proveedores')
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Zonas', 'Cajas', 'Origen', 'Horario', 'Proveedores'])
    expect(wrapper.get('[data-panel="providers"]').attributes('data-can-update-origin')).toBe('true')
    await wrapper.get('[data-testid="providers-open-origin"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('origen')
  })

  it('without read:Shipment there is no Proveedores tab and ?tab=proveedores opens the first tab', async () => {
    const { wrapper } = await setup('proveedores')
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).not.toContain('Proveedores')
    expect(wrapper.find('[data-panel="providers"]').exists()).toBe(false)
    expect(wrapper.find('[data-panel="zones"]').exists()).toBe(true)
  })

  it('the Origen panel learns whether it may look up colonias (read:Shipment)', async () => {
    const without = await setup('origen')
    expect(without.wrapper.get('[data-panel="origin"]').attributes('data-can-read-shipment')).toBe('false')
    holder.grants = [...holder.grants, 'read:Shipment']
    const withGrant = await setup('origen')
    expect(withGrant.wrapper.get('[data-panel="origin"]').attributes('data-can-read-shipment')).toBe('true')
  })

  it('switching tabs with unsaved changes asks first and stays when the user keeps editing', async () => {
    holder.confirm.mockResolvedValue(false)
    const { wrapper, router } = await setup('origen')
    await wrapper.get('[data-testid="origin-dirty"]').trigger('click')
    await wrapper.get('[data-testid="shipping-tab-horario"]').trigger('click')
    await flushPromises()
    expect(holder.confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.query.tab).toBe('origen')

    holder.confirm.mockResolvedValue(true)
    await wrapper.get('[data-testid="shipping-tab-horario"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('horario')
  })

  it('Apoyo de envío (ODD shipping-support-policy S6) is hidden without read:ShippingSupport', async () => {
    const { wrapper } = await setup('apoyo')
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).not.toContain('Apoyo de envío')
    expect(wrapper.find('[data-panel="support"]').exists()).toBe(false)
    expect(wrapper.find('[data-panel="zones"]').exists()).toBe(true)
  })

  it('read:ShippingSupport shows the tab last and read-only; manage:ShippingSupport makes it editable', async () => {
    holder.grants = [...holder.grants, 'read:Shipment', 'read:ShippingSupport']
    const reader = await setup('apoyo')
    expect(reader.wrapper.findAll('[role="tab"]').map((tab) => tab.text()))
      .toEqual(['Zonas', 'Cajas', 'Origen', 'Horario', 'Proveedores', 'Apoyo de envío'])
    const panel = reader.wrapper.get('[data-panel="support"]')
    expect(panel.attributes('data-can-manage')).toBe('false')
    expect(panel.attributes('data-tenant')).toBe('t-1')

    holder.grants = [...holder.grants, 'manage:ShippingSupport']
    const manager = await setup('apoyo')
    expect(manager.wrapper.get('[data-panel="support"]').attributes('data-can-manage')).toBe('true')
  })

  it('Apoyo de envío offers «Configuración | Reporte» and opens on the policy (T4)', async () => {
    holder.grants = [...holder.grants, 'read:ShippingSupport']
    const { wrapper } = await setup('apoyo')
    const panel = wrapper.get('[role="tabpanel"]')
    expect(panel.findAll('[role="radio"]').map((item) => item.text())).toEqual(['Configuración', 'Reporte'])
    expect(panel.get('[data-panel="support"]').attributes('data-tenant')).toBe('t-1')
  })

  it('manage:ShippingSupport alone (without an explicit read) still opens the tab', async () => {
    holder.grants = ['read:ShippingSettings', 'manage:ShippingSupport']
    const { wrapper } = await setup('apoyo')
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Cajas', 'Origen', 'Horario', 'Apoyo de envío'])
    expect(wrapper.get('[data-panel="support"]').attributes('data-can-manage')).toBe('true')
  })

  it.each([['read:ShippingSupport', 'false'], ['manage:ShippingSupport', 'true']])(
    'only %s (no ShippingSettings, ODD shipping-support-policy T5) opens on Apoyo de envío with no other tab',
    async (grant, canManage) => {
      holder.grants = [grant, 'read:DeliveryZone', 'read:Shipment', 'update:ShippingSettings']
      for (const tab of [undefined, 'cajas', 'zonas', 'proveedores']) {
        const { wrapper } = await setup(tab)
        expect(wrapper.findAll('[role="tab"]').map((item) => item.text())).toEqual(['Apoyo de envío'])
        expect(wrapper.get('[data-testid="shipping-tab-apoyo"]').attributes('aria-selected')).toBe('true')
        expect(wrapper.get('[data-panel="support"]').attributes('data-can-manage')).toBe(canManage)
        for (const other of ['zones', 'boxes', 'origin', 'hours', 'providers']) {
          expect(wrapper.find(`[data-panel="${other}"]`).exists()).toBe(false)
        }
      }
    },
  )

  it('read:ShippingSettings without support keeps today\'s tabs and default (regression)', async () => {
    const { wrapper } = await setup()
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Zonas', 'Cajas', 'Origen', 'Horario'])
    expect(wrapper.find('[data-panel="zones"]').exists()).toBe(true)
  })

  it('unpublished policy edits ask before switching to another tab; other tabs keep their panels', async () => {
    holder.grants = [...holder.grants, 'manage:ShippingSupport']
    holder.confirm.mockResolvedValue(false)
    const { wrapper, router } = await setup('apoyo')
    await wrapper.get('[data-testid="support-dirty"]').trigger('click')
    await wrapper.get('[data-testid="shipping-tab-cajas"]').trigger('click')
    await flushPromises()
    expect(holder.confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.query.tab).toBe('apoyo')
    holder.confirm.mockResolvedValue(true)
    await wrapper.get('[data-testid="shipping-tab-cajas"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('cajas')
    expect(wrapper.get('[data-panel="boxes"]').attributes('data-can-update')).toBe('true')
  })
})
