/**
 * linked-customers T2 (board 01 «¿Traer sus datos?», S5, S7; handoff 76 §5.3): the field-by-field
 * preview never overwrites a value here unless «Usar …» is chosen; only the chosen values are
 * written (PATCH, new addresses and pets); 403 says the branch cannot be read.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerLinkedPrefillDialog from '../linked/CustomerLinkedPrefillDialog.vue'
import { customerApi } from '../../api/customer.api'
import { customerLinksApi } from '../../api/customer-links.api'
import { petApi } from '../../pets/pet.api'
import type { CustomerDetail } from '../../interfaces/customer.types'

vi.mock('../../api/customer.api', () => ({ customerApi: { getById: vi.fn(), update: vi.fn(), createAddress: vi.fn() } }))
vi.mock('../../api/customer-links.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/customer-links.api')>()
  return { ...actual, customerLinksApi: { prefill: vi.fn() } }
})
vi.mock('../../pets/pet.api', () => ({ petApi: { list: vi.fn(), create: vi.fn() } }))

const toast = vi.hoisted(() => ({ add: vi.fn() }))
vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => toast,
}))

const here = {
  id: 'c-1', firstName: 'Roberto', lastName: 'Pérez', fullName: 'Roberto Pérez', phoneCountryCode: '52', phone: '5512345678',
  email: null, globalPriceListId: null, globalPriceListName: null, comments: null, createdAt: '', updatedAt: '',
  businessName: null, fiscalZipCode: null, rfc: null, fiscalRegime: null, billingStreet: null, billingExteriorNumber: null,
  billingInteriorNumber: null, billingZipCode: null, billingNeighborhood: null, billingMunicipality: null, billingCity: null,
  billingState: null, addresses: [],
} as CustomerDetail

beforeEach(() => {
  vi.mocked(customerApi.getById).mockReset().mockResolvedValue(here)
  vi.mocked(customerApi.update).mockReset().mockResolvedValue(here)
  vi.mocked(customerApi.createAddress).mockReset().mockResolvedValue({} as never)
  vi.mocked(petApi.list).mockReset().mockResolvedValue([])
  vi.mocked(petApi.create).mockReset().mockResolvedValue({} as never)
  vi.mocked(customerLinksApi.prefill).mockReset().mockResolvedValue({
    fields: {
      lastName: { kind: 'value', value: 'Pérez Gómez' },
      email: { kind: 'value', value: 'rperez@hotmail.com' },
      phone: { kind: 'redacted' },
    },
    addresses: [{ id: 'a-n', street: 'Av. Universidad', exteriorNumber: '1450', interiorNumber: null, zipCode: null, neighborhood: null, municipality: null, city: 'CDMX', state: null, visualReferences: null, carrierPhone: null, label: null, latitude: null, longitude: null }],
    pets: [{ id: 'p-1', name: 'Luna', species: 'DOG', speciesOther: null, breed: 'Labrador', size: null, birthDate: null, birthDatePrecision: null, allergies: null, notes: null }],
  })
  toast.add.mockClear()
})
afterEach(() => {
  document.body.innerHTML = ''
})

function mountDialog() {
  return mountWithUApp(CustomerLinkedPrefillDialog, {
    props: { open: true, customerId: 'c-1', tenantId: 'n', branchName: 'Sucursal Norte', otherName: 'Roberto Pérez Gómez' },
    attachTo: document.body,
  })
}
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === label)

describe('CustomerLinkedPrefillDialog', () => {
  it('adds what is empty here, keeps what differs unless chosen, and says a hidden phone in words', async () => {
    mountDialog()
    await flushPromises()
    expect(customerLinksApi.prefill).toHaveBeenCalledWith('c-1', 'n')
    const conflict = document.querySelector<HTMLElement>('[data-testid="customer-prefill-conflict"][data-field="lastName"]')!
    expect(conflict.textContent).toContain('Dejar «Pérez»')
    expect(conflict.textContent).toContain('Usar «Pérez Gómez»')
    expect(document.body.textContent).toContain('Su teléfono no se muestra')
    expect(document.body.textContent).toContain('Nunca se traen ventas, saldos, crédito ni deuda')
    expect(document.body.textContent).toContain('3 de 3 se traen')
    // Email + address + pet chosen; the last name stays «Pérez».
    button('Traer 3 datos')!.click()
    await flushPromises()
    expect(customerApi.update).toHaveBeenCalledWith('c-1', { email: 'rperez@hotmail.com' })
    expect(customerApi.createAddress).toHaveBeenCalledWith('c-1', { street: 'Av. Universidad', exteriorNumber: '1450', city: 'CDMX' })
    expect(petApi.create).toHaveBeenCalledWith('c-1', { name: 'Luna', species: 'DOG', breed: 'Labrador' })
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'Se trajeron 3 datos' }))
  })

  it('«Usar …» brings the other value', async () => {
    mountDialog()
    await flushPromises()
    const conflict = document.querySelector<HTMLElement>('[data-testid="customer-prefill-conflict"][data-field="lastName"]')!
    ;[...conflict.querySelectorAll<HTMLElement>('[role="radio"]')].find((el) => el.textContent?.includes('Usar'))!.click()
    await flushPromises()
    button('Traer 4 datos')!.click()
    await flushPromises()
    expect(customerApi.update).toHaveBeenCalledWith('c-1', { email: 'rperez@hotmail.com', lastName: 'Pérez Gómez' })
  })

  it('without read access there it says so and offers nothing to bring', async () => {
    vi.mocked(customerLinksApi.prefill).mockRejectedValue({ response: { status: 403, data: {} } })
    mountDialog()
    await flushPromises()
    expect(document.body.textContent).toContain('No puedes ver los clientes de Sucursal Norte')
    expect(document.querySelector('[data-testid="customer-prefill-submit"]')).toBeNull()
  })
})

describe('CustomerLinkedPrefillDialog · nothing chosen', () => {
  it('a disabled «Traer datos» says why', async () => {
    vi.mocked(customerLinksApi.prefill).mockResolvedValue({ fields: { lastName: { kind: 'value', value: 'Pérez Gómez' } }, addresses: [], pets: [] })
    mountDialog()
    await flushPromises()
    const submit = document.querySelector<HTMLButtonElement>('[data-testid="customer-prefill-submit"]')!
    expect(submit.disabled).toBe(true)
    const hint = document.querySelector<HTMLElement>('[data-testid="customer-prefill-none"]')!
    expect(submit.getAttribute('aria-describedby')).toBe(hint.id)
    expect(hint.textContent).toContain('Elige qué traer')
  })
})
