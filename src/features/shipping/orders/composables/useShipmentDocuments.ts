import { ref } from 'vue'
import { saveBlobAsFile } from '@/core/shared/utils/downloadFile'
import { shipmentsApi } from '../api/shipments.api'
import type { LabelFormat } from '../interfaces/shipments.types'
import { labelErrorMessage, readShipmentError } from '../utils/shipmentErrors'

export type DocumentResult =
  | { ok: true }
  | { ok: false; code: string; message: string; supported?: string[] }

/**
 * Label and insurance-policy PDFs (handoff 37 §3, `read:Shipment`). The bytes come from the shared
 * authenticated client as a blob and are saved with the server's file name; one download at a time.
 */
export function useShipmentDocuments() {
  const downloading = ref<'label' | 'policy' | null>(null)

  async function run(kind: 'label' | 'policy', load: () => ReturnType<typeof shipmentsApi.getLabel>): Promise<DocumentResult> {
    if (downloading.value) return { ok: false, code: 'PENDING', message: '' }
    downloading.value = kind
    try {
      const file = await load()
      saveBlobAsFile(file.blob, file.fileName)
      return { ok: true }
    } catch (error) {
      const { code, details } = readShipmentError(error)
      const supported = Array.isArray(details?.supported)
        ? details.supported.filter((value): value is string => typeof value === 'string')
        : undefined
      return { ok: false, code, message: labelErrorMessage(code, details), ...(supported ? { supported } : {}) }
    } finally {
      downloading.value = null
    }
  }

  /** Without `format`, the format it was bought in. */
  function downloadLabel(shipmentId: string, format?: LabelFormat): Promise<DocumentResult> {
    return run('label', () => (format ? shipmentsApi.getLabel(shipmentId, format) : shipmentsApi.getLabel(shipmentId)))
  }

  function downloadPolicy(shipmentId: string): Promise<DocumentResult> {
    return run('policy', () => shipmentsApi.getInsurancePolicy(shipmentId))
  }

  return { downloadLabel, downloadPolicy, downloading }
}
