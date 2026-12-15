/**
 * ODD move-user-customer T4 (doc 80 §4; S5, S6, S11; boards 03, 05, 08): «Mover a otra sucursal» of a
 * customer — the three modes, nothing preselected, reason 3–500, expiry, one click = one POST, refusals
 * in words.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerMovePanel from '../CustomerMovePanel.vue'
import { customerMoveApi, CustomerMoveBlockedError, CustomerMoveRequestError } from '../../../api/customer-move.api'
import type { CustomerMoveEligibility, CustomerMovePreview } from '../../../interfaces/customer-move.types'

vi.mock('../../../api/customer-move.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/customer-move.api')>()
  return { ...actual, customerMoveApi: { eligibility: vi.fn(), preview: vi.fn(), move: vi.fn(), linkedSales: vi.fn() } }
})
vi.mock('../../../api/customer.api', () => ({ customerApi: { getById: vi.fn() } }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'centro',
    user: { id: 'u-1' },
    memberships: [
      { id: 'centro', name: 'Sucursal Centro' },
      { id: 'norte', name: 'Sucursal Norte' },
      { id: 'sur', name: 'Sucursal Sur' },
    ],
  }),
}))

const api = vi.mocked(customerMoveApi)

const ELIGIBLE: CustomerMoveEligibility = {
  mode: 'MOVE',
  canMove: true,
  money: { openDebtCents: 0, storeCreditCents: 0 },
  blockers: [],
  targets: [
    { tenantId: 'norte', name: 'Sucursal Norte', canMoveHere: true, blockers: [], linkedCustomerId: null, mode: null },
    { tenantId: 'sur', name: 'Sucursal Sur', canMoveHere: false, blockers: [{ code: 'NO_PERMISSION', message: null, cents: null, movedTo: null }], linkedCustomerId: null, mode: null },
  ],
}

function preview(overrides: Partial<CustomerMovePreview> = {}): CustomerMovePreview {
  return {
    token: 'tok-1',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    copies: { data: true, fiscal: true, commercial: true, notes: true, addresses: 2, pets: 2 },
    targetMatches: [],
    quotations: [
      { id: 'q1', folio: 'C-202612-000052', status: 'SENT', totalCents: 124000, movable: true, reason: null },
      { id: 'q2', folio: 'C-202612-000049', status: 'DRAFT', totalCents: 65000, movable: false, reason: { code: 'PRODUCT_NOT_IN_TARGET', message: '«Croqueta Prueba 20 kg» no está vinculada en Norte' } },
    ],
    staysInOrigin: { sales: 14, drafts: 1, openOrders: 0, backorders: 0, chatbotRequests: 0 },
    warnings: [{ code: 'OPEN_DRAFTS_STAY', message: null }],
    ...overrides,
  }
}

const RESULT = { moveId: 'm-1', fromCustomerId: 'c-1', toCustomerId: 'n-9', toTenantId: 'norte', quotationsMoved: [{ fromId: 'q1', toId: 'nq', toFolio: 'C-202612-000008' }], quotationsKept: 1, movedAt: null }

function mountPanel(open = true, extra: Record<string, unknown> = {}) {
  const props = reactive({ open, customerId: 'c-1', customerName: 'Mariana Prueba', ...extra })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mountWithUApp(CustomerMovePanel, { props, attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return { wrapper, props }
}

const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? ''
const q = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T & HTMLElement>(selector)
const primary = () => q<HTMLButtonElement>('[data-testid="customer-move-primary"]')!
const radio = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((el) => el.querySelector('.hf-radio-card__title')?.textContent?.trim() === label)

async function typeReason(value: string) {
  const area = q<HTMLTextAreaElement>('#customer-move-reason')!
  area.value = value
  area.dispatchEvent(new Event('input'))
  await flushPromises()
}

beforeEach(() => {
  api.eligibility.mockReset()
  api.preview.mockReset()
  api.move.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('CustomerMovePanel — MOVE (board 05 caso 1)', () => {
  it('asks nothing while closed', async () => {
    mountPanel(false)
    await flushPromises()
    expect(api.eligibility).not.toHaveBeenCalled()
  })

  it('previews the only possible destination; the other stays visible with its reason in words', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview())
    mountPanel()
    await flushPromises()
    expect(api.preview).toHaveBeenCalledWith('c-1', 'norte')
    expect(radio('Sucursal Norte')?.getAttribute('aria-checked')).toBe('true')
    expect(radio('Sucursal Sur')?.getAttribute('aria-disabled')).toBe('true')
    expect(radio('Sucursal Sur')?.textContent).toContain('Te falta el permiso «Mover clientes a otra sucursal» en Sucursal Sur.')
  })

  it('says what is copied, which quotations pass (new folio) or stay (with the reason), and that sales stay', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview())
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Qué se copia a Norte')
    expect(text()).toContain('2 direcciones')
    expect(text()).toContain('1 de 2 pasa a Norte')
    expect(text()).toContain('Pasa a Norte con folio nuevo de allá')
    expect(text()).toContain('«Croqueta Prueba 20 kg» no está vinculada en Norte, así que esta se queda en Centro')
    expect(text()).toContain('Sus ventas nunca se mueven')
    expect(text()).toContain('14 ventas y sus cobros')
    expect(text()).toContain('1 borrador de Mariana Prueba se queda en Centro')
    expect(text()).toContain('queda archivado como «Movido a Norte»')
    expect(text()).not.toMatch(/PRODUCT_NOT_IN_TARGET|OPEN_DRAFTS_STAY/)
  })

  it('the reason is required (3–500): «Mover» stays disabled and the footer says why', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview())
    mountPanel()
    await flushPromises()
    expect(primary().disabled).toBe(true)
    expect(text()).toContain('Falta el motivo')
    await typeReason('ab')
    expect(primary().disabled).toBe(true)
    await typeReason('Se registró en Centro por error')
    expect(primary().disabled).toBe(false)
  })

  it('one click = one POST with CREATE_NEW (no possible duplicates) and an Idempotency-Key; emits moved', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview())
    let resolve!: (value: typeof RESULT) => void
    api.move.mockReturnValue(new Promise((done) => (resolve = done)))
    const { wrapper } = mountPanel()
    await flushPromises()
    await typeReason('  Se registró en Centro por error ')
    primary().click()
    primary().click()
    await flushPromises()
    expect(api.move).toHaveBeenCalledTimes(1)
    const [id, body, key] = api.move.mock.calls[0]!
    expect(id).toBe('c-1')
    expect(body).toEqual({ token: 'tok-1', targetTenantId: 'norte', reason: 'Se registró en Centro por error', onDuplicate: { action: 'CREATE_NEW' } })
    expect(key).toMatch(/^customer-move-/)
    expect(text()).toContain('Moviendo a Mariana Prueba a Sucursal Norte')
    resolve(RESULT)
    await flushPromises()
    expect(wrapper.emitted('moved')?.[0]?.[0]).toMatchObject({ targetTenantId: 'norte', toCustomerId: 'n-9', quotationsMoved: 1, quotationsKept: 1 })
  })
})

describe('CustomerMovePanel — possible duplicate (S11: nothing preselected)', () => {
  it('asks «¿Ya existe en Norte?» with no option chosen; «Usar este» sends LINK_EXISTING', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview({ targetMatches: [{ customerId: 'n-1', name: 'Mariana P.', matchedBy: ['phone'] }] }))
    api.move.mockResolvedValue(RESULT)
    mountPanel()
    await flushPromises()
    await typeReason('Se registró en Centro por error')
    expect(text()).toContain('¿Ya existe en Norte?')
    expect(radio('Usar «Mariana P.» de Norte')?.getAttribute('aria-checked')).toBe('false')
    expect(radio('Crear uno nuevo en Norte')?.getAttribute('aria-checked')).toBe('false')
    expect(text()).toContain('Falta 1 decisión')
    expect(primary().disabled).toBe(true)
    radio('Usar «Mariana P.» de Norte')!.click()
    await flushPromises()
    expect(primary().disabled).toBe(false)
    primary().click()
    await flushPromises()
    expect(api.move.mock.calls[0]![1]).toMatchObject({ onDuplicate: { action: 'LINK_EXISTING', customerId: 'n-1' } })
  })
})

describe('CustomerMovePanel — USE_LINKED (S11 ALREADY_LINKED_IN_TARGET)', () => {
  it('names the linked record, copies nothing and never sends onDuplicate', async () => {
    api.eligibility.mockResolvedValue({ ...ELIGIBLE, targets: [{ ...ELIGIBLE.targets[0]!, linkedCustomerId: 'n-7', mode: 'USE_LINKED' }] })
    api.preview.mockResolvedValue(preview({ copies: { data: false, fiscal: false, commercial: false, notes: false, addresses: 0, pets: 0 } }))
    api.move.mockResolvedValue(RESULT)
    mountPanel(true, { linkedBranches: [{ tenantId: 'norte', customerName: 'Mariana Torres N.' }] })
    await flushPromises()
    expect(text()).toContain('Ya tiene su ficha vinculada en Sucursal Norte')
    expect(text()).toContain('«Mariana Torres N.»')
    expect(text()).not.toContain('Qué se copia')
    expect(text()).toContain('Pasa a «Mariana Torres N.» de Norte con folio nuevo')
    await typeReason('Ya compraba en Norte')
    primary().click()
    await flushPromises()
    expect(api.move.mock.calls[0]![1]).toEqual({ token: 'tok-1', targetTenantId: 'norte', reason: 'Ya compraba en Norte' })
  })
})

describe('CustomerMovePanel — COPY_AND_LINK (board 05 caso 2)', () => {
  it('says the money stays, previews nothing and the primary opens the doc 76 copy for that branch', async () => {
    api.eligibility.mockResolvedValue({
      ...ELIGIBLE,
      mode: 'COPY_AND_LINK',
      canMove: false,
      money: { openDebtCents: 45000, storeCreditCents: 8000 },
      blockers: [{ code: 'CUSTOMER_HAS_OPEN_DEBT', message: null, cents: 45000, movedTo: null }],
    })
    const { wrapper } = mountPanel()
    await flushPromises()
    expect(api.preview).not.toHaveBeenCalled()
    expect(text()).toContain('No se puede mover: tiene dinero en Centro')
    expect(text()).toContain('Debe $450.00 y tiene $80.00 de saldo a favor aquí')
    expect(text()).toContain('El dinero se queda en Centro.')
    // A missing «Mover clientes a otra sucursal» in Sur does not stop a copy (the copy asks for «Crear clientes» itself).
    expect(radio('Sucursal Sur')?.getAttribute('aria-disabled')).not.toBe('true')
    radio('Sucursal Norte')!.click()
    await flushPromises()
    expect(primary().textContent).toContain('Copiar a Norte y vincular')
    primary().click()
    await flushPromises()
    expect(wrapper.emitted('copy')?.[0]).toEqual(['norte'])
    expect(api.move).not.toHaveBeenCalled()
  })
})

describe('CustomerMovePanel — blockers, expiry and refusals (boards 03, 08)', () => {
  it('a customer that already moved: says where, no preview, only «Cerrar»', async () => {
    api.eligibility.mockResolvedValue({ ...ELIGIBLE, canMove: false, blockers: [{ code: 'ALREADY_MOVED', message: null, cents: null, movedTo: { tenantId: 'norte', name: 'Sucursal Norte' } }] })
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Este cliente no se puede mover')
    expect(text()).toContain('Ya se movió a Sucursal Norte')
    expect(api.preview).not.toHaveBeenCalled()
    expect(q('[data-testid="customer-move-primary"]')).toBeNull()
  })

  it('a preview refused with MOVE_BLOCKED lists the reasons in words', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockRejectedValue(new CustomerMoveBlockedError([{ code: 'CUSTOMER_HAS_STORE_CREDIT', message: null, cents: 8000, movedTo: null }]))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('No se puede mover a Sucursal Norte')
    expect(text()).toContain('Tiene $80.00 de saldo a favor en Sucursal Centro')
  })

  it('the preview expires at 10 minutes: the primary becomes «Revisar de nuevo» and re-reads', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview())
    mountPanel()
    await flushPromises()
    await typeReason('Se registró en Centro por error')
    vi.advanceTimersByTime(10 * 60_000 + 1)
    await flushPromises()
    expect(text()).toContain('Esta vista previa ya venció')
    expect(primary().textContent).toContain('Revisar de nuevo')
    primary().click()
    await flushPromises()
    expect(api.move).not.toHaveBeenCalled()
    expect(api.eligibility).toHaveBeenCalledTimes(2)
  })

  it('a refusal stays in the panel in words and the primary turns into «Revisar de nuevo»', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview())
    api.move.mockRejectedValue(new CustomerMoveRequestError(409, 'CONFLICT', ['quotations']))
    mountPanel()
    await flushPromises()
    await typeReason('Se registró en Centro por error')
    primary().click()
    await flushPromises()
    const alert = q('[data-testid="customer-move-failure"]')!
    expect(alert.getAttribute('role')).toBe('alert')
    expect(alert.textContent).toContain('Cambió sus cotizaciones')
    expect(document.activeElement).toBe(alert)
    expect(primary().textContent).toContain('Revisar de nuevo')
    expect(api.move).toHaveBeenCalledTimes(1)
  })
})

describe('CustomerMovePanel — backend phase 3 (98cff68d)', () => {
  it('onDuplicate is required: «Mover» stays disabled with a hint tied to it until one is chosen', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview({ targetMatches: [{ customerId: 'n-1', name: 'Prueba Uno', matchedBy: ['phone'] }] }))
    mountPanel()
    await flushPromises()
    await typeReason('Se registró en Centro por error')
    const hint = q('#customer-move-duplicate-hint')!
    expect(hint.textContent).toContain('Elige una opción para poder mover a Norte.')
    expect(primary().disabled).toBe(true)
    expect(primary().getAttribute('aria-describedby')).toContain('customer-move-duplicate-hint')
    radio('Crear uno nuevo en Norte')!.click()
    await flushPromises()
    expect(q('#customer-move-duplicate-hint')).toBeNull()
    expect(primary().disabled).toBe(false)
  })

  it('a match you cannot read stays visible, «Usar este» disabled with the reason; «Crear uno nuevo» works', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview({ targetMatches: [{ customerId: null, name: 'Prueba Oculta', matchedBy: ['email'] }] }))
    api.move.mockResolvedValue(RESULT)
    mountPanel()
    await flushPromises()
    await typeReason('Se registró en Centro por error')
    const hidden = radio('Usar «Prueba Oculta» de Norte')!
    expect(hidden.getAttribute('aria-disabled')).toBe('true')
    expect(hidden.textContent).toContain('No puedes ver los clientes de Norte, así que no puedes usar este.')
    radio('Crear uno nuevo en Norte')!.click()
    await flushPromises()
    primary().click()
    await flushPromises()
    expect(api.move.mock.calls[0]![1]).toMatchObject({ onDuplicate: { action: 'CREATE_NEW' } })
  })

  it('the preview mode wins: USE_LINKED from the preview never sends onDuplicate', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview({ mode: 'USE_LINKED', linkedCustomerId: 'c-n' }))
    api.move.mockResolvedValue(RESULT)
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Ya tiene su ficha vinculada en Sucursal Norte')
    await typeReason('Ya compraba en Norte')
    primary().click()
    await flushPromises()
    expect('onDuplicate' in api.move.mock.calls[0]![1]).toBe(false)
  })
})

describe('CustomerMovePanel — live copy fixes (dev :3003, 2026-12-15)', () => {
  it('a server reason ending in a period reads as one sentence («Norte, así que…», never «Norte., así»)', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview({
      quotations: [{ id: 'q2', folio: 'C-1', status: 'DRAFT', totalCents: 100, movable: false, reason: { code: 'PRODUCT_NOT_IN_TARGET', message: '«Prueba LC» no está vinculada en Sucursal Norte.' } }],
    }))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('«Prueba LC» no está vinculada en Sucursal Norte, así que esta se queda en Centro')
    expect(text()).not.toContain('Norte.,')
  })

  it('without sales it never says «Sus 0 ventas» and lists only what stays', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview({ staysInOrigin: { sales: 0, drafts: 0, openOrders: 0, backorders: 0, chatbotRequests: 0 }, warnings: [] }))
    mountPanel()
    await flushPromises()
    expect(text()).not.toMatch(/\b0 (ventas|borradores|pedidos)/)
    expect(text()).toContain('No tiene ventas aquí.')
    expect(text()).toContain('Sin ventas, borradores ni pedidos')
  })
})
