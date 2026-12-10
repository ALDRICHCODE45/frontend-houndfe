// bot-cancellations-refunds T5 (handoff 74 §3, §3.2, §5.5, §11, Log L2/L3): the cancel mutation
// forwards the refund choices of the dialog and maps the new refund errors to Spanish, also exposing
// them so the dialog can show them in place (CLABE field, deductions editor).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h } from 'vue'
import { saleApi } from '../../api/sale.api'
import { useSaleCancellation } from '../useSaleCancellation'
import type { SaleCancellationResponse } from '../../interfaces/sale.types'

vi.mock('../../api/sale.api', () => ({ saleApi: { cancelSale: vi.fn() } }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({ useSafeTenantId: () => computed(() => 'tenant-1') }))
const toastAdd = vi.fn()
vi.mock('@nuxt/ui/composables/useToast', () => ({ useToast: () => ({ add: toastAdd }) }))

const RESPONSE: SaleCancellationResponse = {
  saleId: 'sale-1',
  status: 'CANCELED',
  refundedCents: 89800,
  restockedItems: [],
  canceledAt: '2026-12-10T18:00:00.000Z',
  canceledVia: 'POS',
  refund: { refundId: 'r-1', grossCents: 89800, deductions: [], netCents: 89800, remainingCents: 89800, destination: null },
}

function mountComposable() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  let result!: ReturnType<typeof useSaleCancellation>
  mount(
    defineComponent({
      setup() {
        result = useSaleCancellation(computed(() => 'sale-1'))
        return () => h('div')
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } },
  )
  return result
}

const reject = (status: number, data: Record<string, unknown>) =>
  vi.mocked(saleApi.cancelSale).mockRejectedValue({ isAxiosError: true, response: { status, data } })

describe('useSaleCancellation — refund choices', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    toastAdd.mockReset()
  })

  it('forwards deductions, removedDeductions and refundDestination with the reason and note', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue(RESPONSE)
    const composable = mountComposable()
    const result = await composable.cancelSale('OTHER', 'Nota', {
      deductions: [{ kind: 'MANUAL', amountCents: 5000, reason: 'Mitad' }],
      removedDeductions: [{ kind: 'PERCENT', reason: 'No aplica' }],
      refundDestination: { type: 'STORE_CREDIT' },
    })
    expect(saleApi.cancelSale).toHaveBeenCalledWith('sale-1', {
      reason: 'OTHER',
      cancelNote: 'Nota',
      deductions: [{ kind: 'MANUAL', amountCents: 5000, reason: 'Mitad' }],
      removedDeductions: [{ kind: 'PERCENT', reason: 'No aplica' }],
      refundDestination: { type: 'STORE_CREDIT' },
    })
    expect(result).toEqual(RESPONSE)
  })

  it('an empty choice keeps the body of today', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue(RESPONSE)
    const composable = mountComposable()
    await composable.cancelSale('ORDER_ERROR', null, {})
    expect(saleApi.cancelSale).toHaveBeenCalledWith('sale-1', { reason: 'ORDER_ERROR' })
  })

  it('says the net and where it goes in the success toast', async () => {
    vi.mocked(saleApi.cancelSale).mockResolvedValue({
      ...RESPONSE,
      refund: { ...RESPONSE.refund!, deductions: [], netCents: 79900, destination: { type: 'STORE_CREDIT' } },
    })
    const composable = mountComposable()
    await composable.cancelSale('OTHER')
    const toast = toastAdd.mock.calls[0]![0] as { description: string }
    // T11 (doc 74 «Diferencias (T4)» 6): store credit is credited at once.
    expect(toast.description).toContain('Se abonaron $799.00 al saldo a favor')
  })

  it.each([
    [403, { error: 'REFUND_DEDUCTION_FORBIDDEN' }, 'deductions', 'No tienes permiso para cambiar las deducciones. Vuelve a las esperadas e intenta de nuevo.'],
    [400, { error: 'REFUND_DEDUCTION_REASON_REQUIRED' }, 'deductions', 'Escribe el motivo de cada deducción que cambies, agregues o quites.'],
    [422, { error: 'DEDUCTIONS_EXCEED_GROSS', details: { grossCents: 89800 } }, 'deductions', 'Las deducciones no pueden pasar de lo pagado ($898.00).'],
    // T9 / doc 74 «Diferencias (T2)» #3: MANUAL without an amount ≥ 1 or an invalid percent.
    [400, { statusCode: 400, error: 'REFUND_DEDUCTION_INVALID', message: 'REFUND_DEDUCTION_INVALID' }, 'deductions', 'Revisa las deducciones: un ajuste manual necesita un monto de al menos $0.01 y el porcentaje va de 0.01 a 100.'],
    [422, { error: 'CLABE_INVALID' }, 'clabe', 'La CLABE no es válida; revisa los 18 dígitos.'],
    [422, { error: 'STORE_CREDIT_NOT_AVAILABLE' }, 'destination', 'El saldo a favor todavía no está disponible. Elige «Mostrador» o «Transferencia».'],
    [422, { error: 'STORE_CREDIT_CUSTOMER_REQUIRED' }, 'destination', 'Para abonar a saldo a favor, la venta necesita un cliente.'],
  ])('%i %o → in place (%s) and in the toast', async (status, data, field, message) => {
    reject(status, data)
    const composable = mountComposable()
    expect(await composable.cancelSale('OTHER')).toBeUndefined()
    expect(composable.refundError.value).toEqual({ code: data.error, field, message })
    expect(toastAdd).toHaveBeenCalledExactlyOnceWith({ title: 'No se pudo cancelar la venta', description: message, color: 'error' })
  })

  // T10 / doc 74 «Diferencias (T3)» #4: `refundDestination` is validated first; a missing holder is a
  // plain validation 400 (no own code). It lands on the destination in Spanish, never in English.
  it('a 400 validation on refundDestination.holderName lands on the destination in Spanish', async () => {
    reject(400, {
      statusCode: 400,
      error: 'Bad Request',
      message: [{ property: 'refundDestination', children: [{ property: 'holderName', constraints: { isNotEmpty: 'holderName should not be empty' } }] }],
    })
    const composable = mountComposable()
    await composable.cancelSale('OTHER', null, { refundDestination: { type: 'BANK_TRANSFER', clabe: '002180700123456788', holderName: '' } })
    expect(composable.refundError.value).toEqual({
      code: 'VALIDATION',
      field: 'destination',
      message: 'Escribe el nombre del titular (2 a 120 caracteres).',
    })
    expect(JSON.stringify(toastAdd.mock.calls)).not.toContain('should not be empty')
  })

  it('a new attempt clears the previous refund error', async () => {
    reject(422, { error: 'CLABE_INVALID' })
    const composable = mountComposable()
    await composable.cancelSale('OTHER')
    expect(composable.refundError.value?.code).toBe('CLABE_INVALID')
    vi.mocked(saleApi.cancelSale).mockResolvedValue(RESPONSE)
    await composable.cancelSale('OTHER')
    expect(composable.refundError.value).toBeNull()
  })

  // T2 #3: «Un rechazo no deja la venta bloqueada: el reintento corregido se ejecuta.»
  it('after REFUND_DEDUCTION_INVALID the corrected retry is sent and succeeds', async () => {
    reject(400, { error: 'REFUND_DEDUCTION_INVALID' })
    const composable = mountComposable()
    expect(await composable.cancelSale('OTHER', null, { deductions: [{ kind: 'MANUAL', amountCents: 0, reason: 'x' }] })).toBeUndefined()
    expect(composable.refundError.value?.code).toBe('REFUND_DEDUCTION_INVALID')
    vi.mocked(saleApi.cancelSale).mockResolvedValue(RESPONSE)
    expect(await composable.cancelSale('OTHER', null, { deductions: [{ kind: 'MANUAL', amountCents: 100, reason: 'x' }] })).toEqual(RESPONSE)
    expect(saleApi.cancelSale).toHaveBeenCalledTimes(2)
    expect(vi.mocked(saleApi.cancelSale).mock.calls[1]![1]).toEqual({
      reason: 'OTHER',
      deductions: [{ kind: 'MANUAL', amountCents: 100, reason: 'x' }],
    })
    expect(composable.refundError.value).toBeNull()
  })

  it('maps 409 SALE_NOT_CANCELLABLE to Spanish', async () => {
    reject(409, { error: 'SALE_NOT_CANCELLABLE' })
    const composable = mountComposable()
    await composable.cancelSale('OTHER')
    expect(toastAdd).toHaveBeenCalledExactlyOnceWith({
      title: 'No se pudo cancelar la venta',
      description: 'Esta venta ya no se puede cancelar. Actualizamos el estado de la venta.',
      color: 'error',
    })
  })
})
