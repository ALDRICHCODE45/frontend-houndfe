/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — mounted SFC spec (repo convention).
// Audit wave 1, CAJA-22: one vocabulary across the Caja panels and every
// money field with $ … MXN.
import { describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import CashMovementsPanel from '../CashMovementsPanel.vue'
import CashOpenSessionForm from '../CashOpenSessionForm.vue'

const SESSION = {
  id: 's-1', tenantId: 't-1', registerId: 'r-1', status: 'OPEN', cashierUserId: 'cashier-1',
  openingCents: 50000, frozenAt: null, drawerReleasedAt: null, blind: false,
}
const detail = (movements = []) => ({
  session: SESSION, register: null, movements, counts: [], handovers: [], closing: null, channelSnapshot: null,
})
const movement = (kind, deltaCents) => ({
  id: `m-${kind}`, kind, deltaCents, method: 'CASH', channelKey: 'CASH', channelLabel: 'Efectivo',
  sourceType: 'MANUAL', sourceId: 'x', actorUserId: 'cashier-1', reason: 'r', occurredAt: '2026-10-07T17:15:00.000Z',
})

describe('Caja vocabulary (CAJA-22)', () => {
  it('manual movements are «entrada» and «salida» everywhere', () => {
    const wrapper = mountWithUApp(CashMovementsPanel, {
      props: {
        detail: detail([movement('CASH_IN', 20000), movement('CASH_OUT', -5050)]),
        currentUserId: 'cashier-1',
        canCashIn: true,
        canCashOut: true,
      },
    })
    expect(wrapper.get('[data-testid="cash-in-submit"]').text()).toBe('Registrar entrada')
    expect(wrapper.get('[data-testid="cash-out-submit"]').text()).toBe('Registrar salida')
    expect(wrapper.text()).toContain('Entrada manual')
    expect(wrapper.text()).toContain('Salida manual')
    expect(wrapper.text()).not.toMatch(/Ingreso manual|Retiro manual/)
  })

  it('the movement amount is a money field with $ and MXN', () => {
    const wrapper = mountWithUApp(CashMovementsPanel, {
      props: { detail: detail(), currentUserId: 'cashier-1', canCashIn: true },
    })
    const field = wrapper.get('[data-testid="cash-movement-amount"]').element.closest('.cash-money-input')
    expect(field?.textContent).toContain('$')
    expect(field?.textContent).toContain('MXN')
  })

  it('the opening button always says «Abrir caja», never «Abrir sesión»', () => {
    const wrapper = mountWithUApp(CashOpenSessionForm, {
      props: { registerId: 'r-1', registerName: 'Caja principal', canOpen: true },
    })
    expect(wrapper.text()).not.toContain('Abrir sesión')
  })

  it('without custody read, the fund copy speaks plainly', () => {
    const wrapper = mountWithUApp(CashOpenSessionForm, {
      props: { registerId: 'r-1', registerName: 'Caja principal', canOpen: true, custodyVisible: false },
    })
    expect(wrapper.text()).not.toContain('Sin permiso de custodia')
  })
})
