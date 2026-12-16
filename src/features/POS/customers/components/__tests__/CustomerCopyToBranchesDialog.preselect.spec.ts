// ODD move-user-customer T4 (board 05 caso 2): «Copiar a Norte y vincular» from «Mover cliente» opens the
// doc 76 copy with that branch chosen; a branch where you cannot create customers is never preselected.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerCopyToBranchesDialog from '../linked/CustomerCopyToBranchesDialog.vue'
import { customerLinksApi } from '../../api/customer-links.api'

vi.mock('../../api/customer-links.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/customer-links.api')>()
  return { ...actual, customerLinksApi: { listBranches: vi.fn(), copy: vi.fn(), decide: vi.fn() } }
})

const option = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((el) => el.textContent?.includes(name))!

beforeEach(() => {
  vi.mocked(customerLinksApi.listBranches).mockReset().mockResolvedValue([
    { tenantId: 'n', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true },
    { tenantId: 'p', name: 'Sucursal Poniente', canRead: false, canCreate: false, canEdit: false },
  ])
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('CustomerCopyToBranchesDialog — preselect', () => {
  it('opens with the branch chosen in «Mover cliente»', async () => {
    mountWithUApp(CustomerCopyToBranchesDialog, {
      props: { open: true, customers: [{ id: 'c-1', fullName: 'Roberto Prueba' }], currentBranchName: 'Sucursal Centro', preselect: ['n'] },
      attachTo: document.body,
    })
    await flushPromises()
    expect(option('Sucursal Norte').getAttribute('aria-selected')).toBe('true')
    expect(document.body.textContent).toContain('Se creará 1 cliente en Sucursal Norte.')
  })

  it('never preselects a branch where you cannot create customers', async () => {
    mountWithUApp(CustomerCopyToBranchesDialog, {
      props: { open: true, customers: [{ id: 'c-1', fullName: 'Roberto Prueba' }], currentBranchName: 'Sucursal Centro', preselect: ['p'] },
      attachTo: document.body,
    })
    await flushPromises()
    expect(option('Sucursal Poniente').getAttribute('aria-selected')).not.toBe('true')
    expect(document.body.textContent).not.toContain('Se creará 1 cliente')
  })
})

// Backend after 80335f2c: «Copiar a» of a moved customer answers 409 CUSTOMER_MOVED (whole request).
describe('CustomerCopyToBranchesDialog — CUSTOMER_MOVED', () => {
  it('says the customer moved instead of «inténtalo de nuevo»', async () => {
    vi.mocked(customerLinksApi.copy).mockReset().mockRejectedValue({ isAxiosError: true, response: { status: 409, data: { error: 'CUSTOMER_MOVED', movedTo: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' } } } })
    mountWithUApp(CustomerCopyToBranchesDialog, {
      props: { open: true, customers: [{ id: 'c-1', fullName: 'Prueba' }], currentBranchName: 'Sucursal Centro', preselect: ['n'] },
      attachTo: document.body,
    })
    await flushPromises()
    ;[...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === 'Copiar a 1 sucursal')!.click()
    await flushPromises()
    const alert = document.querySelector('[role="alert"]')!
    expect(alert.textContent).toContain('Este cliente se movió a Sucursal Norte: ya no se copia desde aquí.')
    expect(alert.textContent).not.toContain('Inténtalo de nuevo')
  })
})
