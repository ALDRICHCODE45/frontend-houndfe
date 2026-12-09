/**
 * Live audit M5 (handoff 70 §8.1): the add-time stock warning of a cart line, provided by SalesView so
 * both cart instances (desktop and phone sheet) show it on the line. Without a provider: nothing.
 */
import type { InjectionKey } from 'vue'

export type SaleLineStockNotice = (saleId: string, itemId: string) => string | null

export const SALE_LINE_STOCK_NOTICE_KEY: InjectionKey<SaleLineStockNotice> = Symbol('sale-line-stock-notice')
