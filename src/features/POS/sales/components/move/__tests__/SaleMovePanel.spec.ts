/**
 * ODD move-sale T2 (S2–S8; doc 79 §2, §3, §6, §11; boards 02-b, 04, 05, 07): the «Mover venta a otra
 * sucursal» panel — eligibility, preview, every section, blockers in words, expiry; T3: the move
 * itself (one click = one request, refusals in words, a lost answer resolved through the sale).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleMovePanel from '../SaleMovePanel.vue'
import { saleMoveApi, SaleMoveBlockedError, SaleMoveRequestError } from '../../../api/saleMove.api'
import { saleApi } from '../../../api/sale.api'
import type { SaleMoveEligibility, SaleMovePreview } from '../../../interfaces/sale-move.types'

vi.mock('../../../api/saleMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/saleMove.api')>()
  return { ...actual, saleMoveApi: { eligibility: vi.fn(), preview: vi.fn(), move: vi.fn(), targetProducts: vi.fn() } }
})
vi.mock('../../../api/sale.api', () => ({ saleApi: { getById: vi.fn() } }))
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
const getSale = vi.mocked(saleApi.getById)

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
  api.move.mockReset()
  api.targetProducts.mockReset()
  getSale.mockReset()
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

  it('a closed origin cut (T4 B1, phase 3): a correction after the cut, said up front, never a block', async () => {
    api.preview.mockResolvedValueOnce(preview({ warnings: ['NEGATIVE_STOCK', 'POST_CLOSE_CORRECTION'], originTill: { cashSessionId: 'cs-o', status: 'CLOSED', registerName: 'Caja 1' } }))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('El corte de Centro ya se cerró: la salida quedará como corrección después del corte; el corte original no cambia.')
    // Never claims the cut reopens.
    expect(text()).not.toContain('se reabre:')
    expect(text()).not.toContain('por ahora no se puede mover')
    expect(text()).toContain('Sale de Caja 1 de Centro como corrección después del corte')
  })

  // ODD move-sale T3 Part A (L7-L1): the tendered cash and what moves, consistent with the sentence.
  it('L1: a cash payment with change shows what was received, the change and what moves', async () => {
    api.preview.mockResolvedValueOnce(
      preview({
        payments: [
          { paymentId: 'pay-cash', method: 'CASH', amountCents: 50000, originMethodName: null, targetMethodOptions: null },
          preview().payments[1]!,
        ],
        totals: { subtotalCents: 50700, discountCents: 1800, totalCents: 48900, paidCents: 68900, changeDueCents: 20000 },
      }),
    )
    mountPanel()
    await flushPromises()
    const row = q('#sale-move-pay-pay-cash')!
    expect(row.textContent).toContain('Recibido $500.00 · cambio $200.00 · se mueve $300.00')
    expect(row.querySelector('.sale-move-amt')?.textContent?.trim()).toBe('$300.00')
    expect(text()).toContain('Centro esperará $300.00 menos en su caja')
  })

  // L7-L2: the summary only claims what leaves the origin till, per method.
  it('L2: the «Dinero» summary names per method what leaves the origin till and untracked payments in words', async () => {
    mountPanel()
    await flushPromises()
    const impact = q('.sale-move-impact')!.textContent!.replace(/\s+/g, ' ')
    expect(impact).toContain('Lo que esta venta dejó en Caja 1 de Centro (Efectivo $300.00, Tarjeta de débito $189.00) sale de su registro')
    expect(impact).toContain('Un pago que no quedó registrado en esa caja no mueve dinero de caja.')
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

describe('SaleMovePanel — reason and footer', () => {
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

  it('«Mover a Sucursal Norte» stays disabled while something is missing; nothing is sent', async () => {
    mountPanel()
    await flushPromises()
    expect(primary().textContent).toContain('Mover a Sucursal Norte')
    expect(primary().disabled).toBe(true)
    const note = q(`#${primary().getAttribute('aria-describedby')?.split(' ')[0]}`)
    expect(note?.textContent).toContain('Todo o nada: si algo falla, no cambia nada en ninguna sucursal.')
    primary().click()
    await flushPromises()
    expect(api.move).not.toHaveBeenCalled()
  })
})

// ODD move-sale T3 (doc 79 §4, §11; risk item 1): the move.
async function readyPanel(overrides: Partial<SaleMovePreview> = {}) {
  api.eligibility.mockResolvedValue(ELIGIBLE)
  api.preview.mockResolvedValue(preview(overrides))
  const mounted = mountPanel()
  await flushPromises()
  const field = q<HTMLTextAreaElement>('#sale-move-reason')!
  field.value = 'Se registró en Centro por error'
  field.dispatchEvent(new Event('input'))
  radio('Crear copia en Norte')!.click()
  await flushPromises()
  radio('Mover sin cliente')!.click()
  await flushPromises()
  return mounted
}

describe('SaleMovePanel — moving (T3)', () => {
  it('everything resolved: one click sends ONE request with the decisions and a key; success emits `moved` and closes', async () => {
    let resolve!: (value: unknown) => void
    api.move.mockReturnValueOnce(new Promise((r) => (resolve = r)) as never)
    const { wrapper } = await readyPanel()
    expect(primary().disabled).toBe(false)
    primary().click()
    primary().click()
    await flushPromises()
    expect(api.move).toHaveBeenCalledTimes(1)
    const [saleId, body, key] = api.move.mock.calls[0]!
    expect(saleId).toBe('sale-1')
    expect(body).toEqual({
      targetTenantId: 'norte',
      targetCashSessionId: 'cs-n',
      reason: 'Se registró en Centro por error',
      token: 'tok-1',
      productResolutions: [{ lineId: 'l3', mode: 'COPY' }],
      customerResolution: { mode: 'NO_CUSTOMER' },
      paymentMethodResolutions: [{ paymentId: 'pay-card', targetPaymentMethodId: 'pm-bbva' }],
    })
    expect(key).toMatch(/^sale-move-/)
    // «Moviendo…»: everything locked, no ✕, Cancelar disabled.
    expect(primary().textContent).toContain('Moviendo…')
    expect(text()).toContain('Moviendo la venta a Sucursal Norte')
    expect(q<HTMLFieldSetElement>('[data-testid="sale-move-panel"]')!.disabled).toBe(true)
    expect(q<HTMLButtonElement>('[data-testid="sale-move-cancel"]')!.disabled).toBe(true)
    expect(document.querySelector('[aria-label="Cerrar sin mover"]')).toBeNull()
    resolve({ originSaleId: 'sale-1', targetSaleId: 'sale-n', targetFolio: 'A-202612-000031', warnings: ['NEGATIVE_STOCK'] })
    await flushPromises()
    expect(wrapper.emitted('moved')?.[0]?.[0]).toEqual({
      targetSaleId: 'sale-n', targetFolio: 'A-202612-000031', warnings: ['NEGATIVE_STOCK'], confirmedByRead: false, targetTenantId: 'norte', targetName: 'Sucursal Norte',
    })
    expect(wrapper.emitted('update:open')?.at(-1)).toEqual([false])
  })

  it('409 CONFLICT: says what changed, nothing resent, «Revisar de nuevo» marks «Cambió» and keeps the choices; the next move gets a new key', async () => {
    api.move.mockRejectedValueOnce(new SaleMoveRequestError(409, 'CONFLICT', 'x', { changed: ['STOCK', 'TILLS'] }))
    await readyPanel()
    primary().click()
    await flushPromises()
    expect(api.move).toHaveBeenCalledTimes(1)
    const alert = q('[data-testid="sale-move-failure"]')!
    expect(alert.getAttribute('role')).toBe('alert')
    expect(alert.textContent).toContain('La venta cambió mientras revisabas: revisa de nuevo')
    expect(alert.textContent).toContain('Cambió el stock y las cajas. No se movió nada.')
    expect(document.activeElement).toBe(alert)
    expect(primary().textContent).toContain('Revisar de nuevo')
    primary().click()
    await flushPromises()
    expect(api.preview).toHaveBeenCalledTimes(2)
    expect(api.move).toHaveBeenCalledTimes(1)
    expect(q('[data-testid="sale-move-products"] [data-testid="sale-move-changed"]')).not.toBeNull()
    expect(q('[data-testid="sale-move-money"] [data-testid="sale-move-changed"]')).not.toBeNull()
    expect(q('[data-testid="sale-move-customer"] [data-testid="sale-move-changed"]')).toBeNull()
    expect(radio('Crear copia en Norte')?.getAttribute('aria-checked')).toBe('true')
    expect(primary().textContent).toContain('Mover a Sucursal Norte')
    api.move.mockResolvedValueOnce({ originSaleId: 'sale-1', targetSaleId: 'sale-n', targetFolio: 'A-31', warnings: [] })
    primary().click()
    await flushPromises()
    expect(api.move).toHaveBeenCalledTimes(2)
    expect(api.move.mock.calls[1]![2]).not.toBe(api.move.mock.calls[0]![2])
  })

  it('network failure after the server moved it: reads the sale, shows success, never a second POST', async () => {
    api.move.mockRejectedValueOnce(new SaleMoveRequestError(null, null))
    getSale.mockResolvedValueOnce({ id: 'sale-1', status: 'MOVED' } as never)
    const { wrapper } = await readyPanel()
    primary().click()
    await flushPromises()
    expect(api.move).toHaveBeenCalledTimes(1)
    expect(getSale).toHaveBeenCalledWith('sale-1')
    expect(wrapper.emitted('moved')?.[0]?.[0]).toMatchObject({ confirmedByRead: true, targetTenantId: 'norte' })
  })

  it('network failure and the sale cannot be read: «No sabemos si se movió», only a read is offered', async () => {
    api.move.mockRejectedValueOnce(new SaleMoveRequestError(null, null))
    getSale.mockRejectedValueOnce(new Error('offline'))
    await readyPanel()
    primary().click()
    await flushPromises()
    expect(text()).toContain('No sabemos si la venta se movió')
    expect(primary().textContent).toContain('Comprobar si se movió')
    // T4 (L10 L2): the read still shows it unmoved → softened, and «Comprobar» stays (never a resend).
    getSale.mockResolvedValueOnce({ id: 'sale-1', status: 'CONFIRMED' } as never)
    primary().click()
    await flushPromises()
    expect(api.move).toHaveBeenCalledTimes(1)
    expect(text()).toContain('Todavía no se ve movida; vuelve a comprobar en un momento')
    expect(text()).not.toContain('No se movió la venta')
    expect(primary().textContent).toContain('Comprobar si se movió')
  })

  it('TARGET_TILL_CLOSED re-reads the tills at once (a preview, not the move)', async () => {
    api.move.mockRejectedValueOnce(new SaleMoveRequestError(409, 'TARGET_TILL_CLOSED'))
    await readyPanel()
    primary().click()
    await flushPromises()
    expect(text()).toContain('Caja 1 de Norte se cerró mientras revisabas')
    expect(api.preview).toHaveBeenCalledTimes(2)
    expect(api.move).toHaveBeenCalledTimes(1)
  })

  it('RESOLUTION_REQUIRED focuses what is missing', async () => {
    api.move.mockRejectedValueOnce(new SaleMoveRequestError(400, 'RESOLUTION_REQUIRED', 'x', { missing: { lines: [], customer: true, payments: [] } }))
    await readyPanel()
    primary().click()
    await flushPromises()
    expect(text()).toContain('Falta decidir: el cliente. No se movió nada.')
    expect(q('#sale-move-customer')!.contains(document.activeElement)).toBe(true)
  })

  // Item 8 (doc 79 §3.1): «Buscar uno de Norte» when no candidate fits (or none came).
  it('«Vincular con uno existente» without candidates searches Norte; the pick goes in the move body', async () => {
    const noCandidates = preview().lines.map((line) =>
      line.target.status === 'NOT_LINKED' ? { ...line, target: { ...line.target, candidates: [] } } : line,
    )
    // T4 (M1): «Collar Prueba MV · Chico» is a variant line: a plain row is never offered, the variant row is.
    api.targetProducts.mockResolvedValue({
      items: [
        { productId: 'p-plain', name: 'Collar liso', variantId: null, variantName: null, sku: 'K-0', barcode: null, linked: false, stock: 3 },
        { productId: 'p-found', name: 'Collar Kong', variantId: 'v-found', variantName: 'Chico', sku: 'K-1', barcode: null, linked: false, stock: 3 },
      ],
      nextCursor: null,
    })
    api.move.mockResolvedValueOnce({ originSaleId: 'sale-1', targetSaleId: 'sale-n', targetFolio: 'A-31', warnings: [] })
    await readyPanel({ lines: noCandidates })
    const link = radio('Vincular con uno existente')!
    expect(link.disabled).toBe(false)
    link.click()
    await flushPromises()
    expect(text()).toContain('Buscar uno de Norte')
    const input = q<HTMLInputElement>('[data-testid="sale-move-target-search"]')!
    input.value = 'kong'
    input.dispatchEvent(new Event('input'))
    await new Promise((resolve) => setTimeout(resolve, 350))
    await flushPromises()
    expect(api.targetProducts).toHaveBeenCalledWith('sale-1', 'norte', 'kong', null)
    expect(document.querySelectorAll('[data-testid="sale-move-target-result"]')).toHaveLength(1)
    q('[data-testid="sale-move-target-result"]')!.click()
    await flushPromises()
    expect(text()).toContain('En Sucursal Norte: vincular con «Collar Kong · Chico»')
    primary().click()
    await flushPromises()
    expect(api.move.mock.calls[0]![1].productResolutions).toEqual([
      { lineId: 'l3', mode: 'LINK_EXISTING', targetProductId: 'p-found', targetVariantId: 'v-found' },
    ])
  })

  it('a closed origin cut no longer blocks (T4 B1): the move goes as a correction after the cut', async () => {
    api.move.mockResolvedValueOnce({ originSaleId: 'sale-1', targetSaleId: 'sale-n', targetFolio: 'A-31', warnings: [] })
    await readyPanel({ originTill: { cashSessionId: 'cs-o', status: 'CLOSED', registerName: 'Caja 1' } })
    expect(primary().disabled).toBe(false)
    expect(text()).toContain('Todo listo')
    primary().click()
    await flushPromises()
    expect(api.move).toHaveBeenCalledTimes(1)
  })
})

// ODD move-sale T3 Part A (L7-I1): the eligibility failure says why, like the preview does.
describe('SaleMovePanel — eligibility failures in words (I1)', () => {
  it.each([
    [403, 'No tienes permiso para revisar si esta venta se puede mover.'],
    [404, 'Esta venta ya no está en esta sucursal. No se cambió nada.'],
    [null, 'Revisa tu conexión e intenta de nuevo. No se cambió nada.'],
    [500, 'Intenta de nuevo en un momento. No se cambió nada.'],
  ])('status %s', async (status, words) => {
    api.eligibility.mockRejectedValueOnce(new SaleMoveRequestError(status as number | null, null))
    mountPanel()
    await flushPromises()
    expect(text()).toContain('No se pudo revisar si esta venta se puede mover')
    expect(text()).toContain(words)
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
