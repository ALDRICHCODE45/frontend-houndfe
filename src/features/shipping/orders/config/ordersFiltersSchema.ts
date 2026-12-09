import { defineFiltersSchema, filter } from '@/core/shared/data-table-filters'

/**
 * Filters of «Pedidos» (design 04): method, guide state (GET /sales `shipmentStatus`, handoff 37 §6;
 * carrier orders only) and delivery state.
 */
export function createOrdersFiltersSchema() {
  return defineFiltersSchema([
    filter.multiEnum({
      id: 'deliveryMethod',
      label: 'Método',
      param: 'deliveryMethod',
      options: [
        { value: 'CARRIER', label: 'Paquetería' },
        { value: 'OWN_ROUTE', label: 'Reparto propio' },
        { value: 'STORE_PICKUP', label: 'Recoger en tienda' },
      ],
    }),
    filter.multiEnum({
      id: 'shipmentStatus',
      label: 'Guía',
      param: 'shipmentStatus',
      options: [
        { value: 'NONE', label: 'Sin guía' },
        { value: 'PURCHASING', label: 'Comprando' },
        { value: 'PURCHASE_UNKNOWN', label: 'Resultado incierto' },
        { value: 'ACTIVE', label: 'Activa' },
        { value: 'DELIVERED', label: 'Entregada' },
        { value: 'CANCELLED', label: 'Cancelada' },
      ],
    }),
    filter.multiEnum({
      id: 'deliveryStatus',
      label: 'Entrega',
      param: 'deliveryStatus',
      options: [
        { value: 'PENDING', label: 'Pendiente' },
        { value: 'SHIPPED', label: 'Enviado' },
        { value: 'DELIVERED', label: 'Entregado' },
      ],
    }),
    // Handoff 70 §8.3: orders that lost reserved units to a manager-approved sale.
    filter.singleEnum({
      id: 'hasStockShortage',
      label: 'Stock',
      options: [{ value: 'true', label: 'Con faltante de stock' }],
    }),
  ])
}
