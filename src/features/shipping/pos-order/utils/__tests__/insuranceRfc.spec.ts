// Audit ENVIOS-03 (Alto, money): the insurance policy needs a real RFC (handoff 37 §11.3): the store's
// (shipping origin) for «Tienda» or the customer's for «Cliente». The POS checks before charging it.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { checkInsuranceRfc } from '../insuranceRfc'
import { shippingSettingsApi } from '@/features/shipping/shipping-settings/api/shippingSettings.api'
import { customerApi } from '@/features/POS/customers/api/customer.api'

vi.mock('@/features/shipping/shipping-settings/api/shippingSettings.api', () => ({
  shippingSettingsApi: { getOrigin: vi.fn() },
}))
vi.mock('@/features/POS/customers/api/customer.api', () => ({
  customerApi: { getById: vi.fn() },
}))

const originWith = (rfc: string | null) => ({ configured: true, origin: { rfc } }) as never
const customerWith = (rfc: string | null) => ({ id: 'c1', rfc }) as never

beforeEach(() => {
  vi.mocked(shippingSettingsApi.getOrigin).mockReset()
  vi.mocked(customerApi.getById).mockReset()
})

describe('checkInsuranceRfc (ENVIOS-03)', () => {
  it('the store has an RFC: «origin», the customer is not read', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue(originWith('HMA190312KZ4'))
    expect(await checkInsuranceRfc('t-1', 'c1')).toBe('origin')
    expect(customerApi.getById).not.toHaveBeenCalled()
  })

  it('only the customer has an RFC: «customer»', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue(originWith(null))
    vi.mocked(customerApi.getById).mockResolvedValue(customerWith('LOMA800101AB1'))
    expect(await checkInsuranceRfc('t-1', 'c1')).toBe('customer')
  })

  it('neither has one: «none»', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue(originWith('  '))
    vi.mocked(customerApi.getById).mockResolvedValue(customerWith(null))
    expect(await checkInsuranceRfc('t-1', 'c1')).toBe('none')
  })

  it('no store RFC and no customer on the sale: «none»', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: false, origin: null } as never)
    expect(await checkInsuranceRfc('t-1', null)).toBe('none')
  })

  it('no store RFC and the customer cannot be read: «customer-unknown»', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue(originWith(null))
    vi.mocked(customerApi.getById).mockRejectedValue({ response: { status: 403 } })
    expect(await checkInsuranceRfc('t-1', 'c1')).toBe('customer-unknown')
  })

  it('the origin cannot be read (or no tenant): «unknown», the backend checks at purchase', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockRejectedValue({ response: { status: 403 } })
    expect(await checkInsuranceRfc('t-1', 'c1')).toBe('unknown')
    expect(await checkInsuranceRfc('', 'c1')).toBe('unknown')
  })
})
