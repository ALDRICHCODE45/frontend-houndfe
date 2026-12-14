/**
 * Context line and extra search words for each registry page (keyed by the
 * registry `id`). The row reads «Ventas» over «POS · Historial de ventas de la
 * sucursal» instead of the old «POS / Ventas» label (S2 (5)). A spec checks
 * that every registry entry has copy here.
 */
export interface PageCopy {
  description: string
  keywords?: readonly string[]
}

export const PAGE_COPY: Record<string, PageCopy> = {
  dashboard: { description: 'Indicadores de ventas y operación', keywords: ['inicio', 'dashboard', 'analitica'] },
  'pos-sales': { description: 'Historial de ventas de la sucursal', keywords: ['tickets', 'folio', 'cobranza'] },
  'pos-orders': { description: 'Paquetería, reparto propio y recoger en tienda', keywords: ['envios', 'entregas', 'guias'] },
  'pos-refunds': { description: 'Dinero por devolver de ventas canceladas', keywords: ['devoluciones', 'reembolso'] },
  'pos-products': { description: 'Catálogo, precios e inventario', keywords: ['inventario', 'existencias', 'sku'] },
  'pos-inter-branch-accounts': { description: 'Lo que se deben las sucursales por saldo a favor usado en otra', keywords: ['liquidacion', 'deuda entre sucursales', 'saldo a favor'] },
  'pos-customers': { description: 'Fichas, mascotas y saldos', keywords: ['mascotas', 'telefono'] },
  'pos-cash-register': { description: 'Abrir caja, movimientos y corte', keywords: ['turno', 'corte', 'efectivo'] },
  'pos-cash-reception': { description: 'Efectivo por recibir de otras cajas', keywords: ['entregas de efectivo', 'custodia'] },
  'pos-promotions': { description: 'Descuentos y promociones vigentes', keywords: ['descuentos', 'ofertas'] },
  'pos-quotations': { description: 'Cotizaciones a clientes', keywords: ['presupuestos'] },
  'pos-backorders': { description: 'Apartados y productos por surtir', keywords: ['apartados', 'reposicion'] },
  'pos-delivery-routes': { description: 'Rutas de reparto y repartidores', keywords: ['reparto', 'repartidor'] },
  'chatbot-requests': { description: 'Solicitudes que llegaron por el chatbot', keywords: ['whatsapp', 'bandeja'] },
  'procurement-suppliers': { description: 'Proveedores y sus datos de contacto' },
  'procurement-purchase-orders': { description: 'Pedidos a proveedores', keywords: ['compras', 'oc'] },
  'procurement-receipts': {
    description: 'Mercancía recibida y compras directas',
    keywords: ['recepción', 'recibir mercancía', 'compra directa', 'entrada'],
  },
  'inventory-transfers': {
    description: 'Mercancía entre tus sucursales: enviar, recibir y resolver faltantes',
    keywords: ['traspaso', 'traspasos', 'transferencia', 'enviar a sucursal', 'cedis'],
  },
  'rrhh-colaboradores': { description: 'Equipo, expedientes y contratos', keywords: ['empleados', 'personal'] },
  'rrhh-vencimientos': { description: 'Documentos de colaboradores por vencer' },
  'rrhh-aprobaciones': { description: 'Vacaciones y permisos por validar', keywords: ['vacaciones', 'permisos'] },
  'admin-users': { description: 'Cuentas de acceso al sistema', keywords: ['cuentas', 'accesos'] },
  'admin-roles': { description: 'Permisos por rol', keywords: ['permisos'] },
  'admin-tenants': { description: 'Alta y configuración de sucursales' },
  'admin-payment-details': { description: 'Cuentas para transferencias y depósitos', keywords: ['clabe', 'banco'] },
  'admin-payment-methods': { description: 'Formas de pago que acepta la caja', keywords: ['formas de pago', 'tarjeta'] },
  'sistema-linked-customers': { description: 'Crédito y saldo a favor compartidos entre sucursales', keywords: ['clientes vinculados', 'saldo compartido', 'credito compartido'] },
  'sistema-notificaciones': { description: 'Qué avisos se envían y a quién', keywords: ['avisos', 'alertas'] },
  'sistema-catalog-settings': { description: 'Tienda en línea y su catálogo público', keywords: ['tienda en linea', 'web'] },
  'sistema-chatbot-settings': { description: 'Horario y respuestas del chatbot', keywords: ['whatsapp'] },
  'sistema-pos-settings': { description: 'Aprobaciones y reglas de la caja', keywords: ['configuracion', 'aprobaciones'] },
  'sistema-shipping': { description: 'Paqueterías, zonas y políticas de envío', keywords: ['paqueteria', 'zonas'] },
  'sistema-zone-validations': { description: 'Direcciones del chatbot por validar', keywords: ['zonas', 'cobertura'] },
}
