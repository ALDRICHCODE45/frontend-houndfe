// ODD move-user-customer T4 (doc 80 §4.4): the notice after a charge refused with CUSTOMER_MOVED.
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleCustomerMovedDialog from '../SaleCustomerMovedDialog.vue'

afterEach(() => {
  document.body.innerHTML = ''
})
const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? ''
const q = (id: string) => document.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!

describe('SaleCustomerMovedDialog', () => {
  it('says where the customer went, that nothing was charged and what to do', async () => {
    mountWithUApp(SaleCustomerMovedDialog, { props: { open: true, customerName: 'Mariana Prueba', branchName: 'Sucursal Norte' }, attachTo: document.body })
    await flushPromises()
    expect(text()).toContain('El cliente se movió a Sucursal Norte')
    expect(text()).toContain('No se cobró nada.')
    expect(text()).toContain('Mariana Prueba ahora es cliente de Sucursal Norte y ya no se le puede vender aquí.')
    expect(text()).toContain('Cambia el cliente de esta venta o quítalo, y vuelve a cobrar.')
  })

  it('offers «Cambiar cliente» and «Quitar cliente»; it changes nothing by itself', async () => {
    const wrapper = mountWithUApp(SaleCustomerMovedDialog, { props: { open: true, customerName: null, branchName: null }, attachTo: document.body })
    await flushPromises()
    expect(text()).toContain('El cliente se movió a otra sucursal')
    q('sale-customer-moved-change').click()
    q('sale-customer-moved-remove').click()
    await flushPromises()
    expect(wrapper.emitted('change')).toHaveLength(1)
    expect(wrapper.emitted('remove')).toHaveLength(1)
  })

  it('while removing, both buttons wait', async () => {
    mountWithUApp(SaleCustomerMovedDialog, { props: { open: true, customerName: 'M', branchName: 'Sucursal Norte', busy: true }, attachTo: document.body })
    await flushPromises()
    expect(q('sale-customer-moved-change').disabled).toBe(true)
    expect(q('sale-customer-moved-remove').disabled).toBe(true)
  })
})
