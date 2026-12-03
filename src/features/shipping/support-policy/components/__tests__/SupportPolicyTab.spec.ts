import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SupportPolicyTab from '../SupportPolicyTab.vue'

const { stub } = vi.hoisted(() => ({
  stub: async (name: string) => {
    const { defineComponent, h } = await import('vue')
    return {
      default: defineComponent({
        name,
        props: ['tenantId', 'canManage'],
        emits: ['dirty'],
        setup(props, { emit }) {
          return () =>
            h('div', { 'data-panel': name, 'data-tenant': props.tenantId, 'data-can-manage': String(props.canManage) }, [
              h('button', { 'data-testid': `${name}-dirty`, onClick: () => emit('dirty', true) }),
            ])
        },
      }),
    }
  },
}))

vi.mock('../SupportPolicyPanel.vue', () => stub('config'))
vi.mock('../SupportReportPanel.vue', () => stub('report'))

const dispose: Array<() => void> = []
function setup(canManage = false) {
  const wrapper = mount(SupportPolicyTab, { props: { tenantId: 't-1', canManage }, attachTo: document.body })
  dispose.push(() => wrapper.unmount())
  return wrapper
}
afterEach(() => {
  dispose.splice(0).forEach((fn) => fn())
  document.body.innerHTML = ''
})

const radio = (wrapper: ReturnType<typeof setup>, label: string) =>
  wrapper.findAll('[role="radio"]').find((item) => item.text() === label)!

describe('SupportPolicyTab — «Configuración | Reporte» (S9)', () => {
  it('opens on Configuración with the policy panel; the report is not loaded yet', () => {
    const wrapper = setup(true)
    expect(wrapper.findAll('[role="radio"]').map((item) => item.text())).toEqual(['Configuración', 'Reporte'])
    expect(radio(wrapper, 'Configuración').attributes('aria-checked')).toBe('true')
    const config = wrapper.get('[data-panel="config"]')
    expect(config.attributes('data-tenant')).toBe('t-1')
    expect(config.attributes('data-can-manage')).toBe('true')
    expect(wrapper.find('[data-panel="report"]').exists()).toBe(false)
  })

  it('Reporte shows the report for the tenant and keeps the policy draft mounted (hidden)', async () => {
    const wrapper = setup()
    await radio(wrapper, 'Reporte').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-panel="report"]').attributes('data-tenant')).toBe('t-1')
    expect(wrapper.get('[data-panel="config"]').isVisible()).toBe(false)
    await radio(wrapper, 'Configuración').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-panel="config"]').isVisible()).toBe(true)
  })

  it('forwards unpublished policy edits so leaving the tab still asks', async () => {
    const wrapper = setup(true)
    await wrapper.get('[data-testid="config-dirty"]').trigger('click')
    expect(wrapper.emitted('dirty')).toEqual([[true]])
  })
})
