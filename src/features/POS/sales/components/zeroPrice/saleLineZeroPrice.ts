/**
 * zero-price-lines (handoff 67): the cart lines' view of $0.00 lines, provided by SalesView.
 *
 * SalesView owns the approvals held for the charge (S3) and the gift requests (S4); every SaleItemRow
 * of both cart instances (desktop and phone sheet) reads them through this context instead of
 * drilling props through ActiveSalePanel. Without a provider (detail views, isolated mounts) a line
 * without price still offers «Cambiar precio», and nothing else.
 *
 * Security (risk item 2): nothing here exposes a PIN; the context only knows who approved.
 */
import type { InjectionKey } from 'vue'
import type { SaleItem } from '../../interfaces/sale.types'
import type { ZeroPriceLineState } from '../../utils/zeroPrice.utils'

export interface SaleLineZeroPriceContext {
  lineState: (saleId: string, item: SaleItem) => ZeroPriceLineState
  /** S3: opens the manager step for this line (the approval is held for the charge). */
  requestApproval: (saleId: string, item: SaleItem) => void
  /** S3: drops an approval held for the charge. */
  withdrawApproval: (saleId: string, itemId: string) => void
  /** S4: `update:Sale` (permissions, never roles). Absent = no «Regalar». */
  canGift?: () => boolean
  /** S4: opens the manager step in gift mode. */
  requestGift?: (saleId: string, item: SaleItem) => void
  /** S4: «Quitar regalo» (no PIN). */
  removeGift?: (saleId: string, itemId: string) => void
  /** Recheck N8: the line had an approval held before a reload; its PIN is gone, so it is asked again. */
  approvalLost?: (saleId: string, itemId: string) => boolean
}

export const SALE_LINE_ZERO_PRICE_KEY: InjectionKey<SaleLineZeroPriceContext> = Symbol('sale-line-zero-price')
