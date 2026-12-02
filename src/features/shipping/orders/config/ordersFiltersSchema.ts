import { defineFiltersSchema, filter } from '@/core/shared/data-table-filters'

/**
 * Filters of «Pedidos» (design 04): method and delivery state. The guide state («Guía») arrives with
 * shipments in slice 4; until then «Sin guía» is a saved view (shipmentStatus=NONE).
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
      id: 'deliveryStatus',
      label: 'Entrega',
      param: 'deliveryStatus',
      options: [
        { value: 'PENDING', label: 'Pendiente' },
        { value: 'SHIPPED', label: 'Enviado' },
        { value: 'DELIVERED', label: 'Entregado' },
      ],
    }),
  ])
}
