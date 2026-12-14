import type { NavAction, NavGroup } from './navigation.types'
import { BACKORDERS_PATH } from '@/features/POS/backorders/constants'
import { ORDERS_PATH } from '@/features/shipping/orders/constants'

export { ORDERS_PATH }

/**
 * Single source of truth for the app module tree.
 *
 * Both the sidebar (`useSidebar`) and the command palette (`useDashboard`)
 * derive their navigation from this registry, so adding a module here makes it
 * appear in both places automatically. Keep this file PURE data — no Vue, no
 * store imports.
 */
/** «Reembolsos pendientes»; the shell decorates this entry with the pending count. */
export const PENDING_REFUNDS_PATH = '/pos/reembolsos'
// ODD shipping-settings T1 (S2): Envíos tabs and the zone validations queue.
export const SHIPPING_SETTINGS_PATH = '/sistema/envios'
export const ZONE_VALIDATIONS_PATH = '/sistema/envios/validaciones'
/** «Solicitudes»; the shell decorates it with the pending CANCELLATION approvals (handoff 74 §4.3). */
export const CHATBOT_REQUESTS_PATH = '/chatbot/solicitudes'

export const navigationGroups: NavGroup[] = [
  {
    id: 'pos',
    label: 'POS',
    icon: 'i-lucide-shopping-cart',
    defaultOpen: true,
    children: [
      {
        id: 'pos-sales',
        label: 'Ventas',
        icon: 'i-lucide-shopping-cart',
        to: '/pos/ventas',
        permission: ['read', 'Sale'],
      },
      // ODD pos-orders-shipping T4b (S11): «Pedidos» (carrier, own route, store pickup) next to
      // Ventas, gated by read:Sale; the route guard repeats the check at /pos/pedidos.
      {
        id: 'pos-orders',
        label: 'Pedidos',
        icon: 'i-lucide-package-open',
        to: ORDERS_PATH,
        permission: ['read', 'Sale'],
      },
      // T19: money still owed for cancelled sales, gated by read:SaleRefund.
      {
        id: 'pos-refunds',
        label: 'Reembolsos pendientes',
        icon: 'i-lucide-rotate-ccw',
        to: PENDING_REFUNDS_PATH,
        permission: ['read', 'SaleRefund'],
      },
      // linked-customers T3a (handoff 76 §9.8): what one branch owes another for store credit used across
      // branches; next to «Reembolsos pendientes» (money owed that comes from sales).
      {
        id: 'pos-inter-branch-accounts',
        label: 'Cuentas entre sucursales',
        icon: 'i-lucide-scale',
        to: '/pos/cuentas-entre-sucursales',
        permission: ['read', 'InterBranchBalance'],
      },
      {
        id: 'pos-products',
        label: 'Productos',
        icon: 'i-lucide-package',
        to: '/pos/products',
        permission: ['read', 'Product'],
      },
      {
        id: 'pos-customers',
        label: 'Clientes',
        icon: 'i-lucide-users',
        to: '/pos/customers',
        permission: ['read', 'Customer'],
      },
      // Operational Caja stays register-gated; recipient custody has its own
      // entry below and never requires register/session/audit access.
      {
        id: 'pos-cash-register',
        label: 'Caja',
        icon: 'i-lucide-banknote',
        to: '/pos/caja',
        permission: ['read', 'CashRegister'],
      },
      {
        id: 'pos-cash-reception',
        label: 'Recepciones de caja',
        icon: 'i-lucide-hand-coins',
        to: '/pos/caja/recepciones',
        permission: ['read', 'CashHandover'],
      },
      {
        id: 'pos-promotions',
        label: 'Promociones',
        icon: 'i-lucide-tag',
        to: '/pos/promociones',
        permission: ['read', 'Promotion'],
      },
      // sdd-quotations-crud S1 (REQ-QTN-001): sidebar entry gated by
      // read:Quotation. Hidden for users without the permission; the route
      // guard repeats the same check at /pos/cotizaciones.
      {
        id: 'pos-quotations',
        label: 'Cotizaciones',
        icon: 'i-lucide-file-text',
        to: '/pos/cotizaciones',
        permission: ['read', 'Quotation'],
      },
      // restock-backorder T1 (S1, S2): the shell decorates this entry with the RESERVED count.
      {
        id: 'pos-backorders',
        label: 'Pedidos por reposición',
        icon: 'i-lucide-package-check',
        to: BACKORDERS_PATH,
        permission: ['read', 'Backorder'],
      },
      // sdd delivery-routes S1a (REQ-AUTH-DR-005 + §9.2): sidebar entry
      // gated by read:DeliveryRoute. The route guard repeats the same
      // check at /pos/rutas-de-entrega. The view itself discriminates
      // manager vs driver rendering from the role composable.
      {
        id: 'pos-delivery-routes',
        label: 'Rutas de entrega',
        icon: 'i-lucide-truck',
        to: '/pos/rutas-de-entrega',
        permission: ['read', 'DeliveryRoute'],
      },
    ],
  },
  {
    id: 'chatbot',
    label: 'Chatbot',
    icon: 'i-lucide-bot',
    defaultOpen: true,
    children: [
      // The request inbox. The old /pos/decisiones-pendientes URL redirects here (no entry of its own).
      {
        id: 'chatbot-requests',
        label: 'Solicitudes',
        icon: 'i-lucide-inbox',
        to: CHATBOT_REQUESTS_PATH,
        permission: ['read', 'ChatbotRequest'],
      },
    ],
  },
  // Handoff 71 §11 and artboard 01 (audit B1): «Traspasos» lives in «Inventario», before «Compras».
  {
    id: 'inventory',
    label: 'Inventario',
    icon: 'i-lucide-warehouse',
    defaultOpen: true,
    children: [{
      id: 'inventory-transfers',
      label: 'Traspasos',
      icon: 'i-lucide-arrow-left-right',
      to: '/inventory/transfers',
      permission: ['read', 'BranchTransfer'],
    }],
  },
  {
    id: 'procurement',
    label: 'Compras',
    icon: 'i-lucide-package-plus',
    defaultOpen: true,
    children: [{
      id: 'procurement-suppliers',
      label: 'Proveedores',
      icon: 'i-lucide-building-2',
      to: '/procurement/suppliers',
      permission: ['read', 'ProcurementSupplier'],
    }, {
      id: 'procurement-purchase-orders',
      label: 'Órdenes de compra',
      icon: 'i-lucide-clipboard-list',
      to: '/procurement/purchase-orders',
      permission: ['read', 'ProcurementPurchaseOrder'],
    }, {
      // Handoff 69: goods receipts and direct purchases.
      id: 'procurement-receipts',
      label: 'Recepciones',
      icon: 'i-lucide-package-check',
      to: '/procurement/receipts',
      permission: ['read', 'ProcurementGoodsReceipt'],
    }],
  },
  // ODD dashboard-analytics D1: the "Analítica" navigation group and the
  // "/analytics/resumen-ventas" entry were removed. The Dashboard nav item
  // is exported from `navigation.landing.ts` as a top-level extra consumed by
  // the sidebar and the command palette. See resolveLandingDestination() for
  // the canonical first-accessible destination contract.
  {
    id: 'rrhh',
    // T7 / S5: same word as the role editor (was «RR.HH.»); id and routes unchanged.
    label: 'Personal',
    icon: 'i-lucide-users-round',
    defaultOpen: true,
    children: [
      {
        id: 'rrhh-colaboradores',
        label: 'Colaboradores',
        icon: 'i-lucide-user-check',
        to: '/admin/colaboradores',
        permission: ['read', 'Employee'],
      },
      {
        id: 'rrhh-vencimientos',
        label: 'Documentos por vencer',
        icon: 'i-lucide-file-clock',
        to: '/admin/colaboradores/documentos-vencer',
        permission: ['read', 'EmployeeDocument'],
      },
      // S5 (hr-validation-notifications): label reframe to the voseo/tenant-wide
      // concept "Validaciones pendientes". The path and the CASL permission are
      // intentionally kept — this is a label-only change.
      {
        id: 'rrhh-aprobaciones',
        label: 'Validaciones pendientes',
        icon: 'i-lucide-calendar-check',
        to: '/admin/colaboradores/aprobaciones-pendientes',
        permission: ['read', 'EmployeeTimeOff'],
      },
    ],
  },
  {
    id: 'admin',
    label: 'Admin',
    icon: 'i-lucide-shield-check',
    defaultOpen: true,
    children: [
      {
        id: 'admin-users',
        label: 'Usuarios',
        icon: 'i-lucide-users',
        to: '/admin/users',
        permission: ['read', 'User'],
      },
      {
        id: 'admin-roles',
        label: 'Roles',
        icon: 'i-lucide-user-cog',
        to: '/admin/roles',
        permission: ['read', 'Role'],
      },
      {
        id: 'admin-tenants',
        label: 'Sucursales',
        icon: 'i-lucide-building-2',
        to: '/admin/tenants',
        requiresSuperAdmin: true,
      },
      // sdd payment-details-admin S3 (REQ-PD-007): sidebar entry gated by read:PaymentDetail.
      // Hidden for users without the permission; the route guard repeats the check at /admin/payment-details.
      {
        id: 'admin-payment-details',
        label: 'Datos bancarios',
        icon: 'i-lucide-credit-card',
        to: '/admin/payment-details',
        permission: ['read', 'PaymentDetail'],
      },
      // sdd custom-payment-methods S2B (REQ-PM-006): sidebar entry gated by read:PaymentMethod.
      // Hidden for users without the permission; the route guard repeats the check at /admin/payment-methods.
      {
        id: 'admin-payment-methods',
        label: 'Métodos de cobro',
        icon: 'i-lucide-wallet',
        to: '/admin/payment-methods',
        permission: ['read', 'PaymentMethod'],
      },
    ],
  },
  {
    id: 'sistema',
    // T7 / S5: same word as the role editor (was «Sistema»); id and routes unchanged.
    label: 'Configuración',
    icon: 'i-lucide-settings',
    defaultOpen: true,
    children: [
      {
        id: 'sistema-notificaciones',
        label: 'Notificaciones',
        icon: 'i-lucide-bell',
        to: '/sistema/configuracion/notificaciones',
        permission: ['read', 'NotificationConfig'],
      },
      // sdd online-catalog-backoffice WU3A (REQ-3): Sistema entry gated by
      // read:TenantCatalogSettings; the route guard repeats the same check
      // at /system/catalog-settings.
      {
        id: 'sistema-catalog-settings',
        label: 'Tienda en línea',
        icon: 'i-lucide-globe',
        to: '/system/catalog-settings',
        permission: ['read', 'TenantCatalogSettings'],
      },
      // ODD chatbot-requests-inbox T5.S: the route guard repeats read:ChatbotSettings.
      {
        id: 'sistema-chatbot-settings',
        label: 'Atención del chatbot',
        icon: 'i-lucide-bot',
        to: '/sistema/atencion-chatbot',
        permission: ['read', 'ChatbotSettings'],
      },
      // ODD pos-sale-ux-redesign T4h1 (handoff 44 §2): the route guard repeats read:PosSettings.
      {
        id: 'sistema-pos-settings',
        label: 'Punto de venta',
        icon: 'i-lucide-store',
        to: '/sistema/punto-de-venta',
        permission: ['read', 'PosSettings'],
      },
      // linked-customers T3a (handoff 76 §9.4): shared credit and store credit for linked customers. The
      // route opens with read:Customer (read only); the entry shows to whoever can change the switch or
      // read the inter-branch report, so a cashier's menu does not grow.
      {
        id: 'sistema-linked-customers',
        label: 'Clientes vinculados',
        icon: 'i-lucide-link',
        to: '/sistema/clientes-vinculados',
        permission: [
          ['update', 'LinkedCustomerMoneySettings'],
          ['read', 'InterBranchBalance'],
        ],
      },
      // ODD shipping-settings T1 (S2 «Envíos + Validaciones aparte»): the route
      // guards repeat both checks; the Zonas tab also needs read:DeliveryZone.
      {
        id: 'sistema-shipping',
        label: 'Envíos',
        icon: 'i-lucide-truck',
        to: SHIPPING_SETTINGS_PATH,
        // Any of (ODD shipping-support-policy T5): settings OR shipping-support permissions.
        permission: [
          ['read', 'ShippingSettings'],
          ['read', 'ShippingSupport'],
          ['manage', 'ShippingSupport'],
        ],
      },
      {
        id: 'sistema-zone-validations',
        label: 'Validaciones de zona',
        icon: 'i-lucide-map-pin-check',
        to: ZONE_VALIDATIONS_PATH,
        permission: ['validate', 'DeliveryZone'],
      },
    ],
  },
]

/** Create-shortcuts rendered in the command palette "Acciones" group. */
export const quickActions: NavAction[] = [
  {
    id: 'new-product',
    label: 'Nuevo producto',
    icon: 'i-lucide-plus',
    to: '/pos/products/new',
    permission: ['create', 'Product'],
  },
  {
    id: 'new-sale',
    label: 'Nueva venta',
    icon: 'i-lucide-receipt-text',
    to: '/pos/ventas/nueva',
    // Same permission as the route and POST /sales/drafts (ROLES-06).
    permission: ['create', 'Sale'],
  },
  {
    id: 'new-customer',
    label: 'Nuevo cliente',
    icon: 'i-lucide-user-plus',
    to: '/pos/customers',
    permission: ['create', 'Customer'],
  },
  {
    id: 'new-promotion',
    label: 'Nueva promoción',
    icon: 'i-lucide-percent',
    to: '/pos/promociones',
    permission: ['create', 'Promotion'],
  },
  {
    id: 'new-employee',
    label: 'Nuevo colaborador',
    icon: 'i-lucide-user-plus',
    to: '/admin/colaboradores',
    permission: ['create', 'Employee'],
  },
]
