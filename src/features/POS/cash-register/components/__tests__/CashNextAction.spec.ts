/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — mounted SFC spec (repo convention).
// CAJA-17: «Ir a Nueva venta» is a link, the count stays the alternative.
import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { mountWithUApp } from '@/test/mountWithUApp'
import CashNextAction from '../CashNextAction.vue'

function router() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/pos/ventas/nueva', component: { template: '<div />' } },
    ],
  })
}

describe('CashNextAction', () => {
  it('renders a route action as a link and keeps the step alternative as a button', async () => {
    const wrapper = mountWithUApp(CashNextAction, {
      props: {
        action: {
          kind: 'primary',
          label: 'Ir a Nueva venta',
          why: 'Tu caja está abierta.',
          stepId: null,
          to: '/pos/ventas/nueva',
          alt: { label: 'Iniciar conteo', stepId: 'conteo' },
        },
      },
      global: { plugins: [router()] },
    })
    const link = wrapper.get('[data-testid="cash-next-primary"]')
    expect(link.element.tagName).toBe('A')
    expect(link.attributes('href')).toBe('/pos/ventas/nueva')
    await wrapper.get('[data-testid="cash-next-alt"]').trigger('click')
    expect(wrapper.emitted('open')).toEqual([['conteo']])
  })
})
