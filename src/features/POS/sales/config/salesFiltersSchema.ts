import { defineFiltersSchema, filter, type FilterOption } from '@/core/shared/data-table-filters'
import {
  SALE_DELIVERY_STATUS,
  SALE_PAYMENT_STATUS,
  SALE_STATUS,
  SALE_DETAIL_PAYMENT_METHOD,
} from '../constants/sale.constants' // sdd/magic-string-constants slice 3 — swap ONLY the `value` (logic) side, leave `label` (UI copy) untouched.

type SalesFilterSchemaSources = {
  customerOptions: FilterOption[]
  customerLoading: boolean
  cashierOptions: FilterOption[]
  cashierLoading: boolean
}

export function createSalesFiltersSchema(sources: SalesFilterSchemaSources) {
  return defineFiltersSchema([
    filter.multiText({ id: 'folio', label: 'Folio', param: 'folio', placeholder: 'A-202612-000015 o 15 (este mes) y Enter', max: 200, parse: { stripPrefix: '#' } }),
    // VENTAS-10: drafts are not part of the history (empty rows that open «No encontramos la venta»).
    // VENTAS-22: the field is not called «Estado» again under the «Estado» section.
    filter.multiEnum({ id: 'status', section: 'Estado', label: 'Estado de la venta', param: 'status', options: [
        { value: SALE_STATUS.CONFIRMED, label: 'Confirmada' },
        { value: SALE_STATUS.CANCELED, label: 'Cancelada' },
        // ODD move-sale T4 (doc 79 §7.2): moved sales leave the default list like cancelled ones.
        { value: SALE_STATUS.MOVED, label: 'Movida' },
      ] }),
    filter.multiEnum({ id: 'paymentStatus', section: 'Estado', label: 'Estado de pago', param: 'paymentStatus', options: [
        { value: SALE_PAYMENT_STATUS.PAID, label: 'Pagada' },
        { value: SALE_PAYMENT_STATUS.PARTIAL, label: 'Parcial' },
        { value: SALE_PAYMENT_STATUS.CREDIT, label: 'A crédito' },
      ] }),
    filter.multiEnum({ id: 'paymentMethod', section: 'Estado', label: 'Método de pago', param: 'paymentMethod', includeNull: { param: 'paymentMethodIncludeNull', label: 'Sin método' }, options: [
        { value: SALE_DETAIL_PAYMENT_METHOD.CASH, label: 'Efectivo' },
        { value: SALE_DETAIL_PAYMENT_METHOD.CARD_DEBIT, label: 'Tarjeta débito' },
        { value: SALE_DETAIL_PAYMENT_METHOD.CARD_CREDIT, label: 'Tarjeta crédito' },
        { value: SALE_DETAIL_PAYMENT_METHOD.TRANSFER, label: 'Transferencia' },
        { value: SALE_DETAIL_PAYMENT_METHOD.VOUCHER, label: 'Vales' },
        { value: SALE_DETAIL_PAYMENT_METHOD.OTHER, label: 'Otro' },
      ] }),
    filter.multiEnum({ id: 'deliveryStatus', section: 'Estado', label: 'Entrega', param: 'deliveryStatus', options: [
        // VENTAS-07: the same word as the row badge («No entregada»).
        { value: SALE_DELIVERY_STATUS.PENDING, label: 'No entregada' },
        // sdd delivery-routes S1a — REQ-SALES-DR-003: SHIPPED filter option.
        // Singular-feminine 'Enviada' to match 'No entregada' / 'Entregada'.
        // The wire literal is the uppercase value (see SALE_DELIVERY_STATUS
        // in sale.constants.ts); the label is the UI copy.
        { value: SALE_DELIVERY_STATUS.SHIPPED, label: 'Enviada' },
        { value: SALE_DELIVERY_STATUS.DELIVERED, label: 'Entregada' },
      ] }),
    filter.multiAsync({ id: 'customerId', section: 'Personas', label: 'Cliente', param: 'customerId', includeNull: { param: 'customerIncludeNull', label: 'Incluir Público en general' }, options: sources.customerOptions, loading: sources.customerLoading, loadingLabel: 'Cargando clientes...', placeholder: 'Buscar cliente' }),
    filter.multiAsync({ id: 'cashierUserId', section: 'Personas', label: 'Cajero', param: 'cashierUserId', options: sources.cashierOptions, loading: sources.cashierLoading, loadingLabel: 'Cargando cajeros...', placeholder: 'Buscar cajero' }),
    filter.numericRange({ id: 'totalCents', section: 'Montos', label: 'Total', minParam: 'totalMin', maxParam: 'totalMax', unit: '$', formatAs: 'currency', step: 100 }),
    filter.numericRange({ id: 'debtCents', section: 'Montos', label: 'Deuda', minParam: 'debtMin', maxParam: 'debtMax', unit: '$', formatAs: 'currency', step: 100 }),
    filter.dateRange({ id: 'confirmedAt', section: 'Fechas', label: 'Fecha de venta', fromParam: 'confirmedFrom', toParam: 'confirmedTo', presets: true }),
    filter.dateRange({ id: 'dueDate', section: 'Fechas', label: 'Vencimiento', fromParam: 'dueDateFrom', toParam: 'dueDateTo', presets: true, includeNull: { param: 'dueDateIncludeNull', label: 'Incluir ventas sin vencimiento' } }),
    // Handoff 70 §8.3: sales whose reserved units were sold with a manager PIN (`hasStockShortage=true`,
    // a page filter: counts and summary do not change).
    filter.singleEnum({ id: 'hasStockShortage', section: 'Estado', label: 'Stock', options: [{ value: 'true', label: 'Con faltante de stock' }] }),
  ])
}
