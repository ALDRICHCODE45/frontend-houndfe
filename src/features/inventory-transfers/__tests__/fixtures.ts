import type { BranchTransfer, ReceivePreview, TransferLine, TransferSettings } from '../interfaces/transfer.types'

// Handoff 71 §4 objects with the dev products of design/branch-transfers (CEDIS → IKAAN PETS).
export function transferLine(patch: Partial<TransferLine> & { id: string }): TransferLine {
  return {
    position: 0, sourceProductId: `p-${patch.id}`, sourceVariantId: null, productName: 'Producto', variantName: null, sku: null, unit: 'UNIDAD',
    quantity: 1, requestedLots: null, sentLots: null, untrackedQuantity: null, receivedQuantity: null, shortageQuantity: null, surplusQuantity: null,
    surplusNote: null, destinationProductId: null, destinationVariantId: null, shortageResolution: null, warnings: [], ...patch,
  }
}

export const lines = {
  arena: transferLine({ id: 'arena', position: 0, productName: 'Arena aglutinante para gato Ever Clean 9 kg', sku: 'ARE-EC9', quantity: 24 }),
  croqueta: transferLine({ id: 'croqueta', position: 1, productName: 'Croqueta Diamond Naturals Cordero y Arroz 13.6 kg', sku: 'DIA-CA136', quantity: 10 }),
  arnes: transferLine({ id: 'arnes', position: 2, productName: 'Arnés Acolchado para Paseo', variantName: 'Mediano', sourceVariantId: 'v-arnes-m', sku: 'ARN-ACO-M', quantity: 6 }),
  amox: transferLine({ id: 'amox', position: 3, productName: 'Antibiótico Veterinario Amoxicilina 250 mg', sku: 'AMX-250', quantity: 12,
    sentLots: [{ lotId: 'lot-1', lotNumber: 'AMX-2611', expirationDate: '2027-11-30', quantity: 8 }, { lotId: 'lot-2', lotNumber: 'AMX-2702', expirationDate: '2028-02-28', quantity: 4 }], untrackedQuantity: 0 }),
}

export function transfer(patch: Partial<BranchTransfer> = {}): BranchTransfer {
  return {
    id: 't-235', folio: 'T-0235', status: 'SENT', version: 2, direction: 'INCOMING',
    source: { tenantId: 'cedis', name: 'CEDIS' }, destination: { tenantId: 'ikaan', name: 'IKAAN PETS' },
    notes: 'Para el fin de semana', stale: false, totalQuantity: 52,
    lines: [lines.arena, lines.croqueta, lines.arnes, lines.amox],
    createdBy: { displayName: 'Rita Hernández' }, createdAt: '2026-12-09T16:31:00.000Z', updatedAt: '2026-12-09T16:40:00.000Z',
    sentAt: '2026-12-09T16:40:00.000Z', sentBy: { displayName: 'Rita Hernández' },
    cancelledAt: null, cancelledBy: null, cancelReason: null, receivedAt: null, receivedBy: null, ...patch,
  }
}

export function preview(copyPolicy: 'ASK' | 'AUTO' = 'ASK'): ReceivePreview {
  return {
    transferId: 't-235', version: 2, copyPolicy,
    lines: [
      { lineId: 'arena', quantity: 24, proposal: { mode: 'MATCH', matchedBy: 'BARCODE', productId: 'd-arena', variantId: null, productName: 'Arena aglutinante para gato Ever Clean 9 kg', variantName: null }, lots: [], untrackedQuantity: 24, warnings: [] },
      { lineId: 'croqueta', quantity: 10, proposal: { mode: 'MATCH', matchedBy: 'LINK', productId: 'd-croqueta', variantId: null, productName: 'Croqueta Diamond Naturals Cordero y Arroz 13.6 kg', variantName: null }, lots: [], untrackedQuantity: 10, warnings: [] },
      { lineId: 'arnes', quantity: 6, proposal: { mode: 'COPY', matchedBy: 'NONE', productId: null, variantId: null, productName: 'Arnés Acolchado para Paseo', variantName: 'Mediano' }, lots: [], untrackedQuantity: 6, warnings: [] },
      { lineId: 'amox', quantity: 12, proposal: { mode: 'MATCH', matchedBy: 'SKU', productId: 'd-amox', variantId: null, productName: 'Antibiótico Veterinario Amoxicilina 250 mg', variantName: null },
        lots: [{ lotNumber: 'AMX-2611', expirationDate: '2027-11-30', quantity: 8 }, { lotNumber: 'AMX-2702', expirationDate: '2028-02-28', quantity: 4 }], untrackedQuantity: 0, warnings: ['DESTINATION_WITHOUT_LOTS'] },
    ],
  }
}

export const settings: TransferSettings = { folioPrefix: 'T-', nextFolioNumber: 236, staleDays: 3, copyPolicy: 'ASK', copyPrices: true, costPolicy: 'LAST_COST', version: 4 }

export const httpError = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  Object.assign(new Error(error), { response: { status, data: { statusCode: status, error, ...extra } } })
