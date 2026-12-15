// ODD move-sale T4 Part B item 1 (doc 79 §2, §3, §6, §7.2): in the panel, a closed origin cut is a
// correction after the cut (never a block), said in the money section and the summary; CLOSED_TILL_TOO_OLD
// blocks with the branch limit in words (the setting when the person can read it, else the server's number).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleMovePanel from '../SaleMovePanel.vue'
import { saleMoveApi, SaleMoveBlockedError } from '../../../api/saleMove.api'
import type { SaleMoveEligibility, SaleMovePreview } from '../../../interfaces/sale-move.types'

vi.mock('../../../api/saleMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/saleMove.api')>()
  return { ...actual, saleMoveApi: { eligibility: vi.fn(), preview: vi.fn(), move: vi.fn(), targetProducts: vi.fn() } }
})
vi.mock('../../../api/sale.api', () => ({ saleApi: { getById: vi.fn() } }))
const httpMock = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('@/core/shared/api/http', () => ({ http: httpMock }))
const can = vi.hoisted(() => ({ readPosSettings: true }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'centro',
    user: { id: 'u-1' },
    memberships: [
      { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
      { id: 'norte', name: 'Sucursal Norte', slug: 'norte' },
    ],
    userCan: (action: string, subject: string) => action === 'read' && subject === 'PosSettings' && can.readPosSettings,
  }),
}))

const api = vi.mocked(saleMoveApi)
const SENTENCE = 'El corte de Centro ya se cerró: la salida quedará como corrección después del corte; el corte original no cambia.'
const TOO_OLD = {
  code: 'CLOSED_TILL_TOO_OLD',
  message: 'La caja donde está el dinero de la venta cerró su corte hace más de 30 días (límite de la sucursal): ya no se puede corregir moviendo la venta.',
}

const ELIGIBLE: SaleMoveEligibility = {
  canMove: true,
  blockers: [],
  targets: [{ tenantId: 'norte', name: 'Sucursal Norte', canMoveHere: true, blockers: [] }],
  target: null,
}

const PREVIEW: SaleMovePreview = {
  token: 'tok-1',
  expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  saleId: 'sale-1',
  folio: 'A-202612-000161',
  targetTenantId: 'norte',
  targetName: 'Sucursal Norte',
  nextFolio: 'A-202612-000020',
  warnings: ['POST_CLOSE_CORRECTION'],
  lines: [{ lineId: 'l1', name: 'Croqueta Prueba MV', variantName: null, quantity: 1, totalCents: 30000, target: { status: 'LINKED', productId: 'p1', variantId: null, stockOnHand: 6, stockAfter: 5, negativeWarning: false } }],
  customer: { status: 'NONE', targetCustomerId: null, name: null, options: [], candidates: [] },
  payments: [{ paymentId: 'pay-cash', method: 'CASH', amountCents: 30000, originMethodName: null, targetMethodOptions: null }],
  originTill: { cashSessionId: 'cs-o', status: 'CLOSED', registerName: 'Prueba MV Caja Centro' },
  targetTills: [{ cashSessionId: 'cs-n', registerName: 'Prueba MV Caja Norte', openedBy: 'Manager Norte' }],
  totals: { subtotalCents: 30000, discountCents: 0, totalCents: 30000, paidCents: 30000, changeDueCents: 0 },
}

function mountPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return mountWithUApp(SaleMovePanel, {
    props: { open: true, saleId: 'sale-1', folio: 'A-202612-000161', totalCents: 30000, confirmedAt: '2026-12-14T00:42:00.000Z' },
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
  })
}

const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? ''
const primary = () => document.querySelector<HTMLButtonElement>('[data-testid="sale-move-primary"]')!

beforeEach(() => {
  api.eligibility.mockReset()
  api.preview.mockReset()
  httpMock.get.mockReset()
  can.readPosSettings = true
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('SaleMovePanel · closed origin cut (B1)', () => {
  it('a correction after the cut: said in the money section and the summary, and the move is possible', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(PREVIEW)
    mountPanel()
    await flushPromises()
    const reason = document.querySelector<HTMLTextAreaElement>('#sale-move-reason')!
    reason.value = 'Prueba MV: se registró en Centro por error'
    reason.dispatchEvent(new Event('input'))
    await flushPromises()
    const money = document.querySelector('[data-testid="sale-move-money"]')!.textContent!.replace(/\s+/g, ' ')
    expect(money).toContain(SENTENCE)
    expect(document.querySelector('[aria-label="Qué va a pasar"]')!.textContent).toContain(SENTENCE)
    expect(text()).not.toContain('por ahora no se puede mover')
    expect(text()).toContain('Todo listo')
    expect(primary().disabled).toBe(false)
    expect(primary().textContent).toContain('Mover a Sucursal Norte')
  })

  it('CLOSED_TILL_TOO_OLD on the sale: the branch limit from the setting, in words', async () => {
    api.eligibility.mockResolvedValue({ ...ELIGIBLE, canMove: false, blockers: [TOO_OLD] })
    httpMock.get.mockImplementation(async (url: string) => {
      if (url === '/tenants/centro/pos-settings') return { data: { manualPriceManagerApprovalPercent: null, saleMoveClosedTillCorrectionMaxDays: 15, updatedAt: null } }
      throw new Error(`unexpected ${url}`)
    })
    mountPanel()
    await flushPromises()
    expect(text()).toContain('El corte se cerró hace más de 15 días: no se puede mover')
    expect(api.preview).not.toHaveBeenCalled()
  })

  it('without read:PosSettings the server number is used and the setting is never asked', async () => {
    can.readPosSettings = false
    api.eligibility.mockResolvedValue({ ...ELIGIBLE, canMove: false, blockers: [TOO_OLD] })
    mountPanel()
    await flushPromises()
    expect(text()).toContain('El corte se cerró hace más de 30 días: no se puede mover')
    expect(httpMock.get).not.toHaveBeenCalled()
  })

  it('the preview refused (422 MOVE_BLOCKED, the limit changed meanwhile): said in words', async () => {
    can.readPosSettings = false
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockRejectedValue(new SaleMoveBlockedError(['CLOSED_TILL_TOO_OLD'], [TOO_OLD]))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('El corte se cerró hace más de 30 días: no se puede mover')
  })

  it('a sale without a closed cut never asks the setting', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue({ ...PREVIEW, warnings: [], originTill: { ...PREVIEW.originTill!, status: 'OPEN' } })
    mountPanel()
    await flushPromises()
    expect(httpMock.get).not.toHaveBeenCalled()
    expect(text()).not.toContain('corrección después del corte')
  })
})
