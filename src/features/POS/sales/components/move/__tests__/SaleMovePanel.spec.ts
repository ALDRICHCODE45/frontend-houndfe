/**
 * ODD move-sale T2 (S2–S8; doc 79 §2, §3, §6, §11; boards 02-b, 04, 05, 07): the «Mover venta a otra
 * sucursal» panel, phase 1 — eligibility, preview, every section, blockers in words, expiry, and a
 * disabled «Mover a Sucursal Norte» («Disponible pronto»). It never calls the move itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleMovePanel from '../SaleMovePanel.vue'
import { saleMoveApi, SaleMoveBlockedError, SaleMoveRequestError } from '../../../api/saleMove.api'
import type { SaleMoveEligibility, SaleMovePreview } from '../../../interfaces/sale-move.types'

vi.mock('../../../api/saleMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/saleMove.api')>()
  return { ...actual, saleMoveApi: { eligibility: vi.fn(), preview: vi.fn() } }
})
const httpMock = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('@/core/shared/api/http', () => ({ http: httpMock }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'centro',
    user: { id: 'u-1' },
    memberships: [
      { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
      { id: 'norte', name: 'Sucursal Norte', slug: 'norte' },
      { id: 'sur', name: 'Sucursal Sur', slug: 'sur' },
    ],
  }),
}))

const api = vi.mocked(saleMoveApi)

const ELIGIBLE: SaleMoveEligibility = {
  canMove: true,
  blockers: [],
  targets: [
    { tenantId: 'norte', name: 'Sucursal Norte', canMoveHere: true, blockers: [] },
    { tenantId: 'sur', name: 'Sucursal Sur', canMoveHere: false, blockers: [{ code: 'NO_OPEN_TILL_AT_TARGET', message: null }] },
  ],
  target: null,
}

function preview(overrides: Partial<SaleMovePreview> = {}): SaleMovePreview {
  return {
    token: 'tok-1',
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    saleId: 'sale-1',
    folio: 'A-202612-000157',
    targetTenantId: 'norte',
    targetName: 'Sucursal Norte',
    nextFolio: 'A-202612-000031',
    warnings: ['NEGATIVE_STOCK'],
    lines: [
      { lineId: 'l1', name: 'Croqueta Prueba MV', variantName: null, quantity: 1, totalCents: 22900, target: { status: 'LINKED', productId: 'p1', variantId: null, stockOnHand: 6, stockAfter: 5, negativeWarning: false } },
      { lineId: 'l2', name: 'Shampoo Prueba MV', variantName: null, quantity: 1, totalCents: 14900, target: { status: 'LINKED', productId: 'p2', variantId: null, stockOnHand: 0, stockAfter: -1, negativeWarning: true } },
      {
        lineId: 'l3', name: 'Collar Prueba MV', variantName: 'Chico', quantity: 1, totalCents: 11100,
        target: { status: 'NOT_LINKED', options: ['COPY', 'LINK_EXISTING'], candidates: [{ productId: 'pc', variantId: null, name: 'Collar Kong talla S', sku: 'KNG-CO-S', barcode: '750123', matchedBy: ['SKU', 'BARCODE'], linked: false }] },
      },
    ],
    customer: {
      status: 'NOT_LINKED', targetCustomerId: null, name: 'Roberto Prueba MV', options: ['LINK_EXISTING', 'COPY', 'NO_CUSTOMER'],
      candidates: [
        { customerId: 'cn1', customerName: 'Roberto P.', branchName: 'Sucursal Norte', matchedBy: ['PHONE'], access: 'EDIT', linkable: true, linkReason: null, matchToken: 'mt1' },
        { customerId: 'cn2', customerName: 'Roberto Pérez R.', branchName: 'Sucursal Norte', matchedBy: ['EMAIL'], access: 'READ', linkable: false, linkReason: 'GROUP_CONFLICT', matchToken: 'mt2' },
      ],
    },
    payments: [
      { paymentId: 'pay-cash', method: 'CASH', amountCents: 30000, originMethodName: null, targetMethodOptions: null },
      {
        paymentId: 'pay-card', method: 'CARD_DEBIT', amountCents: 18900, originMethodName: 'Terminal BBVA',
        targetMethodOptions: [
          { paymentMethodId: 'pm-bbva', name: 'Terminal BBVA', type: 'CARD_DEBIT', suggested: true },
          { paymentMethodId: 'pm-clip', name: 'Clip', type: 'CARD_DEBIT', suggested: false },
        ],
      },
    ],
    originTill: { cashSessionId: 'cs-o', status: 'OPEN', registerName: 'Caja 1' },
    targetTills: [{ cashSessionId: 'cs-n', registerName: 'Caja 1', openedBy: 'Laura Méndez' }],
    totals: { subtotalCents: 50700, discountCents: 1800, totalCents: 48900, paidCents: 48900, changeDueCents: 0 },
    ...overrides,
  }
}

function mountPanel(open = true) {
  const props = reactive({
    open,
    saleId: 'sale-1',
    folio: 'A-202612-000157',
    totalCents: 48900,
    confirmedAt: '2026-12-14T00:42:00.000Z',
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mountWithUApp(SaleMovePanel, {
    props,
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
  })
  return { wrapper, props }
}

const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? ''
const q = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T & HTMLElement>(selector)
const primary = () => q<HTMLButtonElement>('[data-testid="sale-move-primary"]')!
// By the card title (exact), so a description that mentions the same name never wins.
const radio = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(
    (el) => el.querySelector('.hf-radio-card__title')?.textContent?.trim() === label,
  )

beforeEach(() => {
  api.eligibility.mockReset()
  api.preview.mockReset()
  httpMock.post.mockReset()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('SaleMovePanel — opening and destination', () => {
  it('asks nothing while closed', async () => {
    mountPanel(false)
    await flushPromises()
    expect(api.eligibility).not.toHaveBeenCalled()
    expect(api.preview).not.toHaveBeenCalled()
  })

  it('says what it is checking while the preview loads', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockReturnValue(new Promise(() => {}))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Revisando productos, cliente y cajas en Sucursal Norte…')
  })

  it('picks the only movable destination and previews it; a blocked one stays visible with its reason', async () => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview())
    mountPanel()
    await flushPromises()
    expect(api.eligibility).toHaveBeenCalledWith('sale-1')
    expect(api.preview).toHaveBeenCalledWith('sale-1', 'norte')
    expect(radio('Sucursal Norte')?.getAttribute('aria-checked')).toBe('true')
    const sur = radio('Sucursal Sur')!
    expect(sur.getAttribute('aria-disabled')).toBe('true')
    expect(sur.textContent).toContain('Abre tu caja en Sucursal Sur para mover esta venta.')
    expect(text()).toContain('Solo aparecen las sucursales donde eres miembro y puedes mover ventas.')
  })

  it('with two movable destinations it asks first and previews nothing until one is chosen', async () => {
    api.eligibility.mockResolvedValue({ ...ELIGIBLE, targets: [ELIGIBLE.targets[0]!, { tenantId: 'sur', name: 'Sucursal Sur', canMoveHere: true, blockers: [] }] })
    api.preview.mockResolvedValue(preview())
    mountPanel()
    await flushPromises()
    expect(api.preview).not.toHaveBeenCalled()
    radio('Sucursal Sur')!.click()
    await flushPromises()
    expect(api.preview).toHaveBeenCalledWith('sale-1', 'sur')
  })

  it('no destination available: says so, and the footer only closes', async () => {
    api.eligibility.mockResolvedValue({ ...ELIGIBLE, canMove: false, targets: [ELIGIBLE.targets[1]!] })
    mountPanel()
    await flushPromises()
    expect(text()).toContain('No hay una sucursal a la que puedas moverla')
    expect(text()).toContain('Ninguna puede recibirla ahora: cada una dice por qué.')
    expect(api.preview).not.toHaveBeenCalled()
    expect(q('[data-testid="sale-move-primary"]')).toBeNull()
    expect(q('[data-testid="sale-move-close"]')?.textContent).toContain('Cerrar')
  })
})

describe('SaleMovePanel — sale blockers (board 05)', () => {
  it('lists every reason in words with the next step, and never previews', async () => {
    api.eligibility.mockResolvedValue({
      ...ELIGIBLE,
      canMove: false,
      blockers: [{ code: 'CANCELED', message: 'La venta está cancelada.' }, { code: 'HAS_REFUNDS', message: null }],
    })
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Esta venta no se puede mover')
    expect(text()).toContain('Tiene 2 motivos')
    expect(text()).toContain('Está cancelada')
    expect(text()).toContain('Tiene una devolución o reembolso')
    expect(text()).toContain('Qué hacer:')
    expect(text()).not.toContain('CANCELED')
    expect(api.preview).not.toHaveBeenCalled()
    expect(q('[data-testid="sale-move-primary"]')).toBeNull()
  })
})

describe('SaleMovePanel — preview sections', () => {
  beforeEach(() => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview())
  })

  it('products: linked with stock before → after, negative warning in words, unlinked asks', async () => {
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Productos en Sucursal Norte')
    expect(text()).toContain('Stock 6 → 5')
    expect(text()).toContain('Norte tiene 0: quedará en −1. Se permite y queda el aviso en el kardex.')
    expect(text()).toContain('Collar Prueba MV · Chico')
    expect(text()).toContain('Falta elegir')
    expect(text()).toContain('Este producto no está en Sucursal Norte. Elige qué hacer:')
    expect(radio('Crear copia en Norte')).toBeDefined()
    radio('Vincular con uno existente')!.click()
    await flushPromises()
    const candidate = radio('Collar Kong talla S')!
    expect(candidate.textContent).toContain('Mismo SKU')
    expect(candidate.textContent).toContain('Mismo código de barras')
    candidate.click()
    await flushPromises()
    expect(text()).toContain('Se vincula')
    expect(text()).toContain('Se vinculan para siempre')
  })

  it('a copy says it starts without stock there', async () => {
    mountPanel()
    await flushPromises()
    radio('Crear copia en Norte')!.click()
    await flushPromises()
    expect(text()).toContain('Se copia')
    expect(text()).toContain('Stock 0 → −1')
  })

  it('customer: copy, link with candidates and reasons, or no customer; an unlinkable one says why', async () => {
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Roberto Prueba MV no está vinculado en Sucursal Norte.')
    expect(radio('Crear copia en Norte')).toBeDefined()
    expect(radio('Mover sin cliente')).toBeDefined()
    radio('Es el mismo que uno de Norte')!.click()
    await flushPromises()
    expect(radio('Roberto P.')?.textContent).toContain('Mismo teléfono que Roberto P. en Sucursal Norte')
    const blocked = radio('Roberto Pérez R.')!
    expect(blocked.getAttribute('aria-disabled')).toBe('true')
    expect(blocked.textContent).toContain('Ya está vinculado con otro cliente de esa sucursal')
  })

  it('a linked customer is just said', async () => {
    api.preview.mockResolvedValueOnce(preview({ customer: { status: 'LINKED', targetCustomerId: 'cn', name: 'Roberto Prueba MV', options: ['LINKED', 'NO_CUSTOMER'], candidates: [] } }))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Mismo cliente que en Sucursal Centro. La venta queda en su historial de Norte.')
    expect(text()).toContain('Vinculado en Norte')
  })

  it('a sale without customer stays without customer', async () => {
    api.preview.mockResolvedValueOnce(preview({ customer: { status: 'NONE', targetCustomerId: null, name: null, options: [], candidates: [] } }))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Venta sin cliente: en Norte también queda sin cliente.')
  })

  it('money: cash goes to your own till with the expected-cash sentence; card picks a Norte method', async () => {
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Dinero y caja')
    expect(text()).toContain('Centro esperará $300.00 menos en su caja y tu Caja 1 de Norte $300.00 más: asegúrate de que el efectivo esté ahí.')
    expect(radio('Caja 1')?.getAttribute('aria-checked')).toBe('true')
    const method = q('[data-testid="sale-move-method-pay-card"]')!
    expect(method.textContent).toContain('Terminal BBVA')
    expect(text()).toContain('El depósito llegó a la cuenta de donde se cobró.')
    expect(text()).not.toContain('el efectivo ya está donde se cobró')
  })

  it('a closed origin cut becomes a correction after the cut', async () => {
    api.preview.mockResolvedValueOnce(preview({ originTill: { cashSessionId: 'cs-o', status: 'CLOSED', registerName: 'Caja 1' } }))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('El corte de Centro ya se cerró: quedará como corrección después del corte.')
    // The payment rows and the summary never say the cut reopens.
    expect(text()).toContain('Corrección después del corte de Caja 1 de Centro')
    expect(text()).toContain('ya se cerró y no se reabre')
  })

  it('no own open till in Norte: blocked, with how to fix it', async () => {
    api.preview.mockResolvedValueOnce(preview({ targetTills: [] }))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Abre tu caja en Sucursal Norte para mover esta venta')
  })

  it('a card without a Norte method says so', async () => {
    api.preview.mockResolvedValueOnce(preview({ payments: [{ paymentId: 'pay-card', method: 'CARD_DEBIT', amountCents: 100, originMethodName: 'X', targetMethodOptions: [] }] }))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Norte no tiene un método para Tarjeta de débito')
  })

  it('folio and trail: the new folio in Norte and the origin stays «Movida a Norte»', async () => {
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Folio y rastro')
    expect(text()).toContain('A-202612-000031')
    expect(text()).toContain('Movida a Norte')
  })
})

describe('SaleMovePanel — reason, footer and the disabled move (phase 1)', () => {
  beforeEach(() => {
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(preview())
  })

  it('reason 3–500 with a live counter; the footer counts what is missing', async () => {
    mountPanel()
    await flushPromises()
    const field = q<HTMLTextAreaElement>('#sale-move-reason')!
    expect(field.getAttribute('maxlength')).toBe('500')
    expect(field.getAttribute('aria-required')).toBe('true')
    expect(text()).toContain('0 / 500')
    expect(text()).toContain('3 por resolver')
    field.value = 'Se registró en Centro por error'
    field.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(text()).toContain('31 / 500')
    expect(text()).toContain('2 por resolver')
  })

  it('«Mover a Sucursal Norte» is shown disabled with «Disponible pronto» and nothing is moved', async () => {
    mountPanel()
    await flushPromises()
    expect(primary().textContent).toContain('Mover a Sucursal Norte')
    expect(primary().disabled).toBe(true)
    const note = q(`#${primary().getAttribute('aria-describedby')?.split(' ')[0]}`)
    expect(note?.textContent).toContain('Disponible pronto')
    primary().click()
    await flushPromises()
    expect(httpMock.post).not.toHaveBeenCalled()
  })
})

describe('SaleMovePanel — expiry and failures', () => {
  beforeEach(() => api.eligibility.mockResolvedValue(ELIGIBLE))

  it('when expiresAt passes it asks to review again, keeping the reason and the choices', async () => {
    api.preview.mockResolvedValueOnce(preview({ expiresAt: new Date(Date.now() + 250).toISOString() }))
    api.preview.mockResolvedValueOnce(preview())
    mountPanel()
    await flushPromises()
    const field = q<HTMLTextAreaElement>('#sale-move-reason')!
    field.value = 'Error de sucursal'
    field.dispatchEvent(new Event('input'))
    radio('Crear copia en Norte')!.click()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 400))
    await flushPromises()
    expect(text()).toContain('Esta vista previa ya venció')
    expect(primary().textContent).toContain('Revisar de nuevo')
    expect(q('#sale-move-soon')?.getAttribute('data-tone')).toBe('warning')
    expect(primary().disabled).toBe(false)
    primary().click()
    await flushPromises()
    expect(api.preview).toHaveBeenCalledTimes(2)
    expect(text()).not.toContain('Esta vista previa ya venció')
    expect(q<HTMLTextAreaElement>('#sale-move-reason')!.value).toBe('Error de sucursal')
    expect(radio('Crear copia en Norte')?.getAttribute('aria-checked')).toBe('true')
    expect(primary().textContent).toContain('Mover a Sucursal Norte')
  })

  it('a preview blocked by the destination explains it with «Revisar de nuevo»', async () => {
    api.preview.mockRejectedValueOnce(new SaleMoveBlockedError(['TARGET_PRODUCT_HAS_LOTS'], [{ code: 'TARGET_PRODUCT_HAS_LOTS', message: '«Alimento Prueba MV» lleva lotes en Sucursal Norte.' }]))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('Un producto lleva lotes en Sucursal Norte')
    expect(text()).toContain('«Alimento Prueba MV» lleva lotes en Sucursal Norte.')
    expect(q('[data-testid="sale-move-recheck"]')).not.toBeNull()
  })

  it('any other failure: says it in words and offers to retry', async () => {
    api.preview.mockRejectedValueOnce(new SaleMoveRequestError(null, null))
    api.preview.mockResolvedValueOnce(preview())
    mountPanel()
    await flushPromises()
    expect(text()).toContain('No se pudo revisar qué pasaría en Sucursal Norte')
    q<HTMLButtonElement>('[data-testid="sale-move-retry"] button')?.click()
    await flushPromises()
    expect(api.preview).toHaveBeenCalledTimes(2)
  })
})
