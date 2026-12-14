/**
 * linked-customers T2 (board 03 panel, S5): the «En N sucursales» panel lists this branch, each
 * linked branch with «Abrir en …» and «Varía: …»; a branch without access shows only the
 * customer's name and the branch — never data, never «Abrir en».
 */
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerLinkedBranchesPanel from '../linked/CustomerLinkedBranchesPanel.vue'
import type { LinkedCustomerBranch } from '../../interfaces/customer-links.types'

const norte: LinkedCustomerBranch = {
  tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Roberto Pérez Gómez',
  archived: true, differingFields: ['email', 'billingAddress'], differingValues: {},
}
const poniente: LinkedCustomerBranch = {
  tenantId: 'p', name: 'Sucursal Poniente', access: 'NONE', customerId: null, customerName: 'Roberto P.',
  archived: null, differingFields: [], differingValues: {},
}

afterEach(() => {
  document.body.innerHTML = ''
})

function mountPanel(props: Partial<InstanceType<typeof CustomerLinkedBranchesPanel>['$props']> = {}) {
  return mountWithUApp(CustomerLinkedBranchesPanel, {
    props: { state: 'ready', branches: [norte, poniente], currentBranchName: 'Sucursal Centro', canBring: true, ...props },
    attachTo: document.body,
  })
}
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-testid="customer-linked-branch"]')]

describe('CustomerLinkedBranchesPanel', () => {
  it('lists this branch first, then each linked one with what differs and «Abrir en …»', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(rows().map((row) => row.querySelector('p')?.textContent?.trim().split(/\s+/).slice(0, 2).join(' '))).toEqual([
      'Sucursal Centro', 'Sucursal Norte', 'Sucursal Poniente',
    ])
    expect(rows()[0]!.textContent).toContain('Aquí')
    expect(rows()[1]!.textContent).toContain('Archivado allí')
    expect(rows()[1]!.textContent).toContain('Varía: Correo y Dirección de facturación')
    const open = [...rows()[1]!.querySelectorAll('button')].find((b) => b.textContent?.includes('Abrir en Sucursal Norte'))!
    open.click()
    expect(wrapper.emitted('open')![0]![0]).toEqual(norte)
    const bring = [...rows()[1]!.querySelectorAll('button')].find((b) => b.textContent?.includes('Traer sus datos'))!
    bring.click()
    expect(wrapper.emitted('bring')![0]![0]).toEqual(norte)
  })

  it('a branch without access shows only the name and the branch (S5)', async () => {
    mountPanel()
    await flushPromises()
    const row = rows()[2]!
    expect(row.dataset.access).toBe('NONE')
    expect(row.textContent).toContain('Roberto P.')
    expect(row.textContent).toContain('Sin acceso')
    expect(row.querySelector('button')).toBeNull()
  })

  it('without update:Customer there is no «Traer sus datos»', async () => {
    mountPanel({ canBring: false })
    await flushPromises()
    expect(document.body.textContent).not.toContain('Traer sus datos')
    expect(document.body.textContent).toContain('Abrir en Sucursal Norte')
  })

  it('says it in words when it cannot load, with «Reintentar»', async () => {
    const wrapper = mountPanel({ state: 'error' })
    await flushPromises()
    expect(document.body.textContent).toContain('No se pudieron cargar las otras sucursales')
    ;[...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar'))!.click()
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })
})
