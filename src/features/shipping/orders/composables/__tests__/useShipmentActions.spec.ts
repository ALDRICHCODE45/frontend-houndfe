// T5 (S4): reconcile an uncertain purchase (handoff 37 §4) and download label / policy PDFs as blobs (§3).
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h, ref } from 'vue'
import { useShipmentReconcile } from '../useShipmentReconcile'
import { useShipmentDocuments } from '../useShipmentDocuments'
import { useLabelPendingRefresh } from '../useLabelPendingRefresh'

const api = vi.hoisted(() => ({ reconcile: vi.fn(), getLabel: vi.fn(), getInsurancePolicy: vi.fn() }))
vi.mock('../../api/shipments.api', () => ({ shipmentsApi: api }))
vi.mock('@/features/auth/composables/useSafeTenantId', () => ({
  useSafeTenantId: () => computed(() => 'tenant-1'),
}))
const save = vi.hoisted(() => vi.fn())
vi.mock('@/core/shared/utils/downloadFile', () => ({ saveBlobAsFile: save }))

function httpError(status: number | null, data?: unknown): AxiosError {
  const error = new AxiosError('fail', status === null ? 'ERR_NETWORK' : 'ERR_BAD_RESPONSE')
  if (status !== null) error.response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return error
}

function withSetup<T>(fn: () => T) {
  const queryClient = new QueryClient()
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
  let result: T | undefined
  mount(defineComponent({ setup() { result = fn(); return () => h('div') } }), {
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  })
  return { result: result!, invalidateQueries }
}

beforeEach(() => vi.clearAllMocks())

describe('useShipmentReconcile', () => {
  it('asks the provider first ({}) and returns the resolved shipment, refreshing the sale', async () => {
    const resolved = { id: 'shp-1', status: 'PURCHASED', trackingNumber: '4410229031', reconciliation: { resolution: 'provider_found' } }
    api.reconcile.mockResolvedValue(resolved)
    const { result, invalidateQueries } = withSetup(() => useShipmentReconcile(() => 'sale-1'))

    const outcome = await result.reconcile('shp-1', {})

    expect(api.reconcile).toHaveBeenCalledWith('shp-1', {})
    expect(outcome).toEqual({ kind: 'resolved', shipment: resolved })
    expect(invalidateQueries).toHaveBeenCalled()
  })

  it('409 RECONCILE_RESOLUTION_REQUIRED asks for the manual choice', async () => {
    api.reconcile.mockRejectedValue(httpError(409, { code: 'RECONCILE_RESOLUTION_REQUIRED', details: { provider: 'ENVIOS_PERROS' } }))
    const { result } = withSetup(() => useShipmentReconcile(() => 'sale-1'))
    expect(await result.reconcile('shp-1', {})).toEqual({ kind: 'manual_required', provider: 'ENVIOS_PERROS' })
  })

  it('manual «purchased» sends tracking and reason; errors are Spanish and SHIPMENT_NOT_UNKNOWN closes', async () => {
    api.reconcile.mockRejectedValueOnce(httpError(422, { code: 'TRACKING_NUMBER_REQUIRED' }))
    api.reconcile.mockRejectedValueOnce(httpError(409, { code: 'SHIPMENT_NOT_UNKNOWN', details: { status: 'PURCHASED' } }))
    const { result } = withSetup(() => useShipmentReconcile(() => 'sale-1'))
    const body = { resolution: 'purchased' as const, trackingNumber: 'x', reason: 'Visto en el panel' }

    const first = await result.reconcile('shp-1', body)
    expect(api.reconcile).toHaveBeenCalledWith('shp-1', body)
    expect(first).toMatchObject({ kind: 'error', code: 'TRACKING_NUMBER_REQUIRED' })
    expect((first as { message: string }).message).toContain('número de guía')

    expect(await result.reconcile('shp-1', body)).toMatchObject({ kind: 'error', code: 'SHIPMENT_NOT_UNKNOWN', closes: true })
  })
})

// T9 (handoff 37 §4, L35): Skydropx bought the label and is still generating it.
describe('useShipmentReconcile — SHIPMENT_LABEL_PENDING', () => {
  it('409 SHIPMENT_LABEL_PENDING is a Spanish error that keeps the dialog and refreshes the sale', async () => {
    api.reconcile.mockRejectedValue(httpError(409, { code: 'SHIPMENT_LABEL_PENDING', details: { providerShipmentId: '01afda5b', workflowStatus: 'in_progress' } }))
    const { result, invalidateQueries } = withSetup(() => useShipmentReconcile(() => 'sale-1'))
    expect(await result.reconcile('shp-1', {})).toEqual({
      kind: 'error',
      code: 'SHIPMENT_LABEL_PENDING',
      message: 'Skydropx todavía está generando la guía. Se completará sola.',
    })
    expect(invalidateQueries).toHaveBeenCalled()
  })
})

// T9: while LABEL_PENDING the sale is refreshed every 60 s so the label shows up when ready.
describe('useLabelPendingRefresh', () => {
  it('invalidates the sale detail every 60 s only while active, and stops when it resolves', async () => {
    vi.useFakeTimers()
    const active = ref(true)
    const { invalidateQueries } = withSetup(() => useLabelPendingRefresh(() => 'sale-1', active))
    expect(invalidateQueries).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(invalidateQueries).toHaveBeenCalledTimes(1)
    expect(invalidateQueries.mock.calls[0]![0]).toMatchObject({ queryKey: expect.arrayContaining(['sale-1']) })
    active.value = false
    await vi.advanceTimersByTimeAsync(180_000)
    expect(invalidateQueries).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})

describe('useShipmentDocuments', () => {
  it('downloads the label blob through the API and saves it as a PDF with its server name', async () => {
    const blob = new Blob(['%PDF'])
    api.getLabel.mockResolvedValue({ blob, fileName: 'guia-0010-letter.pdf' })
    const { result } = withSetup(() => useShipmentDocuments())

    const outcome = await result.downloadLabel('shp-1', 'letter')

    expect(api.getLabel).toHaveBeenCalledWith('shp-1', 'letter')
    expect(save).toHaveBeenCalledWith(blob, 'guia-0010-letter.pdf')
    expect(outcome).toEqual({ ok: true })
    expect(result.downloading.value).toBeNull()
  })

  it('LABEL_FORMAT_NOT_SUPPORTED returns the supported formats and a Spanish message; nothing is saved', async () => {
    api.getLabel.mockRejectedValue(httpError(422, { code: 'LABEL_FORMAT_NOT_SUPPORTED', details: { provider: 'SKYDROPX', supported: ['thermal_4x6'] } }))
    const { result } = withSetup(() => useShipmentDocuments())

    const outcome = await result.downloadLabel('shp-1', 'letter')

    expect(outcome).toMatchObject({ ok: false, code: 'LABEL_FORMAT_NOT_SUPPORTED', supported: ['thermal_4x6'] })
    expect((outcome as { message: string }).message).toContain('Térmica 4 × 6')
    expect(save).not.toHaveBeenCalled()
  })

  it('downloads the insurance policy', async () => {
    const blob = new Blob(['%PDF'])
    api.getInsurancePolicy.mockResolvedValue({ blob, fileName: 'poliza-POL-1.pdf' })
    const { result } = withSetup(() => useShipmentDocuments())
    expect(await result.downloadPolicy('shp-1')).toEqual({ ok: true })
    expect(save).toHaveBeenCalledWith(blob, 'poliza-POL-1.pdf')
  })

  it('ignores a second click while a download runs', async () => {
    let resolve!: (v: unknown) => void
    api.getLabel.mockReturnValue(new Promise((r) => (resolve = r)))
    const { result } = withSetup(() => useShipmentDocuments())
    const first = result.downloadLabel('shp-1')
    expect(result.downloading.value).toBe('label')
    expect(await result.downloadLabel('shp-1')).toEqual({ ok: false, code: 'PENDING', message: '' })
    resolve({ blob: new Blob(['x']), fileName: 'a.pdf' })
    await first
    expect(api.getLabel).toHaveBeenCalledTimes(1)
  })
})
