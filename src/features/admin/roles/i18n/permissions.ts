/**
 * Human labels and 1-liner descriptions for backend permissions.
 *
 * The backend exposes permissions as `(subject, action)` pairs (e.g.
 * `TenantMembership:create`). Those technical strings are useful for
 * debugging, support tickets, and direct correlation with backend
 * endpoints — the search still matches them — but they are NEVER rendered
 * in the role editor (owner decision S5a, 2026-12-06).
 *
 * This module maps every (subject, action) the backend exposes to:
 *   - a short, action-oriented label in neutral Spanish (the "title")
 *   - a 1-liner description explaining the implication (the "subtitle")
 *
 * Register: NEUTRAL, impersonal Spanish (Mexico client) — impersonal
 * infinitives ("Crear", "Ver", "Editar"). No voseo, no "usted"/"tú".
 *
 * It also enumerates subjects that should be HIDDEN from the role
 * permissions UI because they are not meant for role composition:
 *   - `all`     → the super-admin wildcard. Assigning it grants every
 *                 permission; not a building block for granular roles.
 *   - `Order`   → deprecated module (see backend RBAC audit § 7.3).
 *
 * Backend registry reference:
 *   houndfe-backend/docs/backend-requests/rbac-frontend-permissions-audit.md
 *   section 2.2 AppSubjects table.
 */

export const HIDDEN_SUBJECTS = ['all', 'Order'] as const

export function isSubjectHidden(subject: string): boolean {
  return (HIDDEN_SUBJECTS as readonly string[]).includes(subject)
}

/** Human label for each backend subject. */
const SUBJECT_LABELS: Record<string, string> = {
  TenantMembership: 'Miembros de la sucursal',
  User: 'Usuarios',
  Tenant: 'Sucursales',
  Role: 'Roles',
  Brand: 'Marcas',
  Category: 'Categorías',
  Product: 'Productos',
  Sale: 'Ventas',
  SaleComment: 'Comentarios de ventas',
  Customer: 'Clientes',
  Promotion: 'Promociones',
  File: 'Archivos',
  Employee: 'Colaboradores',
  EmployeeDocument: 'Documentos de colaboradores',
  EmployeeEmergencyContact: 'Contactos de emergencia',
  EmployeeSalary: 'Compensaciones',
  EmployeeTimeOff: 'Ausencias',
  EmployeeTimeOffMedical: 'Incapacidades médicas',
  GlobalPriceList: 'Listas de precios globales',
  SatKey: 'Claves del SAT',
  ReceiptEvidence: 'Comprobantes de pago',
  NotificationConfig: 'Configuración de notificaciones',
  TenantCatalogSettings: 'Tienda en línea de la sucursal',
  // sdd payment-details-admin S1 — REQ-AUTH-003: subject label surfaced in
  // the sidebar/menu AND the role permissions UI. Must stay in sync with
  // auth.types.ts AppSubject + ability.ts APP_SUBJECTS.
  PaymentDetail: 'Datos bancarios',
  // sdd custom-payment-methods S1 — REQ-PM-006: subject label surfaced in
  // the sidebar/menu AND the role permissions UI. Must stay in sync with
  // auth.types.ts AppSubject + ability.ts APP_SUBJECTS.
  PaymentMethod: 'Métodos de cobro',
  // sdd delivery-routes S1a — REQ-AUTH-DR-002: subject label surfaced in
  // the sidebar/menu AND the role permissions UI. Must stay in sync with
  // auth.types.ts AppSubject + ability.ts APP_SUBJECTS.
  DeliveryRoute: 'Rutas de entrega',
  // ODD owner-decisions-permissions T6 (handoff 63 §2): driver cash custody. Must stay in sync
  // with auth.types.ts AppSubject + ability.ts APP_SUBJECTS.
  DriverCashHandover: 'Entregas de efectivo de repartidores',
  DriverCashCustody: 'Efectivo en manos de repartidores',
  // ODD human-decisions-restock-inbox HD1: subject label surfaced in the sidebar/
  // menu AND the role permissions UI. Generic and future-safe (not RESTOCK-only).
  // Must stay in sync with auth.types.ts AppSubject + ability.ts APP_SUBJECTS.
  HumanDecision: 'Decisiones pendientes',
  // ODD chatbot-requests-inbox T1: chatbot request subjects. Must stay in sync
  // with auth.types.ts AppSubject + ability.ts APP_SUBJECTS.
  ChatbotRequest: 'Solicitudes del chatbot',
  ChatbotRequestAssignment: 'Asignación de solicitudes del chatbot',
  ChatbotConversation: 'Conversaciones del chatbot',
  ChatbotEscalation: 'Escalamientos del chatbot',
  CustomerPhone: 'Teléfono completo del cliente',
  ChatbotSettings: 'Configuración del chatbot',
  ChatbotSettingsAllBranches: 'Configuración del chatbot en todas las sucursales',
  // ODD pos-orders-shipping / shipping-support-policy: shipping subjects. Must stay in sync with
  // auth.types.ts AppSubject + ability.ts APP_SUBJECTS.
  ShippingSettings: 'Configuración de envíos',
  DeliveryZone: 'Zonas de entrega',
  Shipment: 'Guías de envío',
  ShippingCharge: 'Cobro de envío de pedidos',
  ShippingSupport: 'Apoyo de envío',
  // ODD pos-sale-ux-redesign T4h1 (handoff 44 §1). Must stay in sync with auth.types.ts AppSubject +
  // ability.ts APP_SUBJECTS.
  PosSettings: 'Ajustes del punto de venta',
  PriceOverride: 'Autorización de precios',
  // reserved-stock T2 (handoff 70 §8.2). Must stay in sync with auth.types.ts AppSubject + ability.ts.
  ReservedStockOverride: 'Venta de stock apartado',
  // customer-credit T1 (handoff 72 §8). Must stay in sync with auth.types.ts AppSubject + ability.ts.
  CustomerCredit: 'Crédito de clientes',
  CreditLimitOverride: 'Venta a crédito sobre el límite',
  // ODD pos-sale-ux-redesign T4i (handoff 44 §6.1). Must stay in sync with auth.types.ts AppSubject +
  // ability.ts APP_SUBJECTS.
  SalePromotion: 'Promociones en la venta',
  // ROLES-01: modules that reached the role editor as raw English keys. Names
  // carry the business word («caja», «compra») so the search finds them.
  Analytics: 'Resumen de ventas',
  Backorder: 'Pedidos por reposición',
  CashRegister: 'Cajas',
  CashSession: 'Turnos de caja',
  CashCount: 'Conteo de caja',
  CashIn: 'Entradas de efectivo a la caja',
  CashOut: 'Salidas de efectivo de la caja',
  CashVerification: 'Verificación de caja',
  CashHandover: 'Entregas de efectivo de caja',
  CashClosing: 'Cortes de caja',
  CashSessionAudit: 'Supervisión de cajas',
  InventoryJournal: 'Existencias y movimientos de inventario',
  InventoryAdjustment: 'Ajustes de inventario',
  ProcurementSupplier: 'Proveedores',
  ProcurementPurchaseOrder: 'Órdenes de compra',
  ProcurementOrderConfirmation: 'Confirmación de órdenes de compra',
  ProcurementOrderCancellation: 'Cancelación de órdenes de compra',
  // Handoff 69 §6: purchase receiving.
  ProcurementOrderClosure: 'Cierre de órdenes de compra con faltante',
  ProcurementGoodsReceipt: 'Recepciones de compra',
  ProcurementGoodsReceiptReversal: 'Reversa de recepciones de compra',
  ProcurementReceivingSettings: 'Configuración de recepciones de compra',
  // Handoff 71 §7: transfers between branches.
  BranchTransfer: 'Traspasos entre sucursales',
  BranchTransferSettings: 'Configuración de traspasos',
  ProductEditorialDraft: 'Fichas de la tienda en línea',
  ProductCost: 'Costos de productos',
  ProductBarcode: 'Códigos de barras',
  Quotation: 'Cotizaciones',
  SaleRefund: 'Reembolsos de ventas',
  SaleCancellation: 'Cancelaciones por WhatsApp',
  RefundBankDetails: 'Datos bancarios de reembolsos',
  RefundDeduction: 'Deducciones de reembolsos',
  CustomerStoreCredit: 'Saldo a favor de clientes',
  // linked-customers T3a (handoff 76 §8). Must stay in sync with auth.types.ts AppSubject + ability.ts.
  LinkedCustomerMoneySettings: 'Crédito y saldo a favor compartidos',
  InterBranchBalance: 'Cuentas entre sucursales',
  InterBranchSettlement: 'Liquidaciones entre sucursales',
}

export function getSubjectLabel(subject: string): string {
  return SUBJECT_LABELS[subject] ?? subject
}

export interface PermissionArea {
  id: string
  label: string
}

/**
 * Business areas of the role editor (ROLES-04), in the same order as the
 * side menu: POS (split in sales, catalog, cash and shipping), Chatbot,
 * Compras, Personal, Administración and Configuración. Unknown subjects go
 * to «Otros», last.
 */
export const PERMISSION_AREAS: readonly PermissionArea[] = [
  { id: 'sales', label: 'Ventas y clientes' },
  { id: 'catalog', label: 'Productos e inventario' },
  { id: 'cash', label: 'Caja' },
  { id: 'shipping', label: 'Envíos y entregas' },
  { id: 'chatbot', label: 'Chatbot' },
  { id: 'procurement', label: 'Compras' },
  { id: 'hr', label: 'Personal' },
  { id: 'admin', label: 'Administración' },
  { id: 'system', label: 'Configuración' },
  { id: 'other', label: 'Otros' },
]

/**
 * A business «module» of the role editor: one collapsible row that gathers
 * one or more backend subjects (owner decision S5b, 2026-12-06).
 */
export interface PermissionModule {
  id: string
  label: string
  /** Id of a PERMISSION_AREAS entry. */
  area: string
  /** Backend subjects, in the order their permissions are listed. */
  subjects: readonly string[]
}

/**
 * Modules in workflow order inside each area (never alphabetical), areas in
 * PERMISSION_AREAS order. Every visible backend subject belongs to exactly
 * one module; a subject missing here becomes its own module (see
 * getPermissionModule).
 */
export const PERMISSION_MODULES: readonly PermissionModule[] = [
  { id: 'sales-summary', label: 'Resumen de ventas', area: 'sales', subjects: ['Analytics'] },
  { id: 'sales', label: 'Ventas', area: 'sales', subjects: ['Sale', 'SalePromotion', 'PriceOverride', 'ReservedStockOverride', 'CreditLimitOverride'] },
  { id: 'sale-comments', label: 'Comentarios en ventas', area: 'sales', subjects: ['SaleComment'] },
  { id: 'quotations', label: 'Cotizaciones', area: 'sales', subjects: ['Quotation'] },
  { id: 'promotions', label: 'Promociones', area: 'sales', subjects: ['Promotion'] },
  { id: 'customers', label: 'Clientes', area: 'sales', subjects: ['Customer', 'CustomerPhone', 'CustomerCredit', 'CustomerStoreCredit', 'LinkedCustomerMoneySettings'] },
  // Handoff 76 §9.8: what one branch owes another for store credit used across branches.
  { id: 'inter-branch-accounts', label: 'Cuentas entre sucursales', area: 'sales', subjects: ['InterBranchBalance', 'InterBranchSettlement'] },
  { id: 'receipts', label: 'Comprobantes de pago', area: 'sales', subjects: ['ReceiptEvidence'] },
  { id: 'refunds', label: 'Reembolsos', area: 'sales', subjects: ['SaleRefund', 'RefundDeduction', 'RefundBankDetails', 'SaleCancellation'] },
  { id: 'backorders', label: 'Pedidos por reposición', area: 'sales', subjects: ['Backorder'] },

  { id: 'products', label: 'Productos', area: 'catalog', subjects: ['Product', 'ProductBarcode', 'ProductCost'] },
  {
    id: 'inventory',
    label: 'Inventario',
    area: 'catalog',
    subjects: ['InventoryJournal', 'InventoryAdjustment'],
  },
  // Handoff 71 §7: next to inventory, like «Traspasos» in the «Inventario» menu (audit B1).
  { id: 'branch-transfers', label: 'Traspasos entre sucursales', area: 'catalog', subjects: ['BranchTransfer', 'BranchTransferSettings'] },
  { id: 'brands', label: 'Marcas', area: 'catalog', subjects: ['Brand'] },
  { id: 'categories', label: 'Categorías', area: 'catalog', subjects: ['Category'] },
  { id: 'price-lists', label: 'Listas de precios', area: 'catalog', subjects: ['GlobalPriceList'] },
  {
    id: 'online-store-listings',
    label: 'Tienda en línea: fichas de producto',
    area: 'catalog',
    subjects: ['ProductEditorialDraft'],
  },
  { id: 'files', label: 'Fotos y archivos', area: 'catalog', subjects: ['File'] },
  { id: 'sat-keys', label: 'Claves del SAT', area: 'catalog', subjects: ['SatKey'] },

  { id: 'cash-registers', label: 'Cajas', area: 'cash', subjects: ['CashRegister'] },
  {
    id: 'cash-sessions',
    label: 'Turnos de caja',
    area: 'cash',
    subjects: ['CashSession', 'CashIn', 'CashOut', 'CashCount', 'CashClosing'],
  },
  { id: 'cash-handovers', label: 'Entregas de efectivo', area: 'cash', subjects: ['CashHandover'] },
  {
    id: 'cash-supervision',
    label: 'Supervisión de cajas',
    area: 'cash',
    subjects: ['CashSessionAudit', 'CashVerification'],
  },

  { id: 'delivery-routes', label: 'Rutas de reparto', area: 'shipping', subjects: ['DeliveryRoute'] },
  {
    id: 'driver-cash',
    label: 'Efectivo de repartidores',
    area: 'shipping',
    subjects: ['DriverCashHandover', 'DriverCashCustody'],
  },
  { id: 'delivery-zones', label: 'Zonas de entrega', area: 'shipping', subjects: ['DeliveryZone'] },
  {
    id: 'shipments',
    label: 'Guías y cobro de envío',
    area: 'shipping',
    subjects: ['Shipment', 'ShippingCharge'],
  },
  { id: 'shipping-support', label: 'Apoyo de envío', area: 'shipping', subjects: ['ShippingSupport'] },
  {
    id: 'shipping-settings',
    label: 'Configuración de envíos',
    area: 'shipping',
    subjects: ['ShippingSettings'],
  },

  {
    id: 'chatbot-requests',
    label: 'Solicitudes del chatbot',
    area: 'chatbot',
    subjects: ['ChatbotRequest', 'ChatbotConversation', 'ChatbotRequestAssignment', 'ChatbotEscalation'],
  },
  { id: 'human-decisions', label: 'Decisiones pendientes', area: 'chatbot', subjects: ['HumanDecision'] },
  {
    id: 'chatbot-settings',
    label: 'Configuración del chatbot',
    area: 'chatbot',
    subjects: ['ChatbotSettings', 'ChatbotSettingsAllBranches'],
  },

  { id: 'suppliers', label: 'Proveedores', area: 'procurement', subjects: ['ProcurementSupplier'] },
  {
    id: 'purchase-orders',
    label: 'Órdenes de compra',
    area: 'procurement',
    subjects: ['ProcurementPurchaseOrder', 'ProcurementOrderConfirmation', 'ProcurementOrderCancellation', 'ProcurementOrderClosure'],
  },
  {
    id: 'goods-receipts',
    label: 'Recepciones de compra',
    area: 'procurement',
    subjects: ['ProcurementGoodsReceipt', 'ProcurementGoodsReceiptReversal', 'ProcurementReceivingSettings'],
  },

  { id: 'employees', label: 'Colaboradores', area: 'hr', subjects: ['Employee'] },
  { id: 'employee-documents', label: 'Documentos', area: 'hr', subjects: ['EmployeeDocument'] },
  {
    id: 'emergency-contacts',
    label: 'Contactos de emergencia',
    area: 'hr',
    subjects: ['EmployeeEmergencyContact'],
  },
  { id: 'salaries', label: 'Sueldos y compensaciones', area: 'hr', subjects: ['EmployeeSalary'] },
  {
    id: 'time-off',
    label: 'Ausencias e incapacidades',
    area: 'hr',
    subjects: ['EmployeeTimeOff', 'EmployeeTimeOffMedical'],
  },

  { id: 'users', label: 'Usuarios', area: 'admin', subjects: ['User', 'TenantMembership'] },
  { id: 'roles', label: 'Roles', area: 'admin', subjects: ['Role'] },
  { id: 'branches', label: 'Sucursales', area: 'admin', subjects: ['Tenant'] },
  { id: 'payment-methods', label: 'Métodos de cobro', area: 'admin', subjects: ['PaymentMethod'] },
  { id: 'bank-accounts', label: 'Cuentas bancarias', area: 'admin', subjects: ['PaymentDetail'] },

  { id: 'online-store', label: 'Tienda en línea', area: 'system', subjects: ['TenantCatalogSettings'] },
  { id: 'pos-settings', label: 'Punto de venta', area: 'system', subjects: ['PosSettings'] },
  { id: 'notifications', label: 'Notificaciones', area: 'system', subjects: ['NotificationConfig'] },
]

const MODULE_BY_SUBJECT = new Map(
  PERMISSION_MODULES.flatMap((module) => module.subjects.map((subject) => [subject, module] as const)),
)

const MODULE_BY_ID = new Map(PERMISSION_MODULES.map((module) => [module.id, module]))

/** Position of a curated module in PERMISSION_MODULES; fallback modules sort after them. */
export function getPermissionModuleIndex(moduleId: string): number {
  const module = MODULE_BY_ID.get(moduleId)
  return module ? PERMISSION_MODULES.indexOf(module) : PERMISSION_MODULES.length
}

/**
 * Module of a backend subject. A subject without a curated module becomes
 * its own module (id and subject = the subject, label = its subject label)
 * under «Otros».
 */
export function getPermissionModule(subject: string): PermissionModule {
  return (
    MODULE_BY_SUBJECT.get(subject) ?? {
      id: subject,
      label: getSubjectLabel(subject),
      area: 'other',
      subjects: [subject],
    }
  )
}

/** Module by id; an unknown id is treated as the fallback module of that subject. */
export function getPermissionModuleById(moduleId: string): PermissionModule {
  return MODULE_BY_ID.get(moduleId) ?? getPermissionModule(moduleId)
}

export function getSubjectArea(subject: string): PermissionArea {
  const id = getPermissionModule(subject).area
  return (
    PERMISSION_AREAS.find((area) => area.id === id) ?? PERMISSION_AREAS[PERMISSION_AREAS.length - 1]!
  )
}

/**
 * Action order inside a module (S5c): read, start, create, update, validate,
 * publish, export, delete, batch_delete; an unknown action next; `manage`
 * («todo») always last. `start` («Iniciar mis rutas asignadas») sits right
 * after `read` (owner decisions T6). The transfer verbs (handoff 71 §7) follow
 * `create` in workflow order: send, receive, resolve, cancel.
 */
const ACTION_ORDER = [
  'read',
  'start',
  'create',
  'send',
  'receive',
  'resolve',
  'cancel',
  'update',
  'validate',
  'approve',
  // ODD move-user-customer: «Mover … a otra sucursal» right after the editing verbs.
  'move',
  'publish',
  'export',
  'delete',
  'batch_delete',
] as const

function actionRank(action: string): number {
  if (action === 'manage') return ACTION_ORDER.length + 1
  const index = (ACTION_ORDER as readonly string[]).indexOf(action)
  return index === -1 ? ACTION_ORDER.length : index
}

export function comparePermissionActions(a: string, b: string): number {
  return actionRank(a) - actionRank(b)
}

interface PermissionCopy {
  label: string
  description: string
}

/**
 * Per (subject, action) copy.
 *
 * Conventions:
 *   - Labels are action-oriented and use neutral, impersonal infinitives
 *     ("Crear", "Agregar", "Editar", "Quitar", "Ver"). Avoid passive phrasing.
 *   - Descriptions explain WHAT the permission unlocks and any caveat
 *     worth knowing (e.g. "La cuenta del usuario sigue existiendo").
 *   - `manage` is the backend wildcard; label it «Acceso total a …» (S5d).
 */
const PERMISSION_COPY: Record<string, Record<string, PermissionCopy>> = {
  TenantMembership: {
    create: {
      label: 'Agregar miembros a la sucursal',
      description: 'Invitar usuarios existentes y asignarles un rol dentro de esta sucursal.',
    },
    read: {
      label: 'Ver miembros de la sucursal',
      description: 'Listar quiénes pertenecen a esta sucursal y con qué rol.',
    },
    update: {
      label: 'Cambiar rol de miembros',
      description: 'Modificar el rol que un usuario tiene dentro de esta sucursal.',
    },
    delete: {
      label: 'Quitar miembros de la sucursal',
      description: 'Sacar a un usuario de esta sucursal. La cuenta del usuario sigue existiendo.',
    },
    manage: {
      label: 'Acceso total a miembros',
      description:
        'Agregar, ver, cambiar rol y quitar miembros de esta sucursal sin restricciones.',
    },
  },

  User: {
    create: {
      label: 'Crear usuarios nuevos',
      description: 'Dar de alta una cuenta nueva en la plataforma (email, contraseña, nombre).',
    },
    read: {
      label: 'Ver listado de usuarios',
      description: 'Listar todos los usuarios de la sucursal actual.',
    },
    update: {
      label: 'Editar usuarios',
      description: 'Modificar datos básicos de un usuario, como el nombre.',
    },
    delete: {
      label: 'Desactivar usuarios',
      description: 'Marcar un usuario como inactivo. No se borra; puede reactivarse.',
    },
    manage: {
      label: 'Acceso total a usuarios',
      // S10 #5 (doc 80 §7.5): `manage` includes every action, moving included.
      description:
        'Crear, ver, editar y desactivar cualquier usuario sin restricciones. Incluye moverlos a otra sucursal («Mover empleados a otra sucursal»).',
    },
    // ODD move-user-customer (doc 80 §2): needed in the two branches.
    move: {
      label: 'Mover empleados a otra sucursal',
      description:
        'Corregir a un empleado registrado en la sucursal equivocada: pasa sus roles a otra sucursal y reasigna su trabajo pendiente. Se necesita en las dos sucursales.',
    },
  },

  Tenant: {
    create: {
      label: 'Crear sucursales',
      description: 'Dar de alta una sucursal nueva en la plataforma.',
    },
    read: {
      label: 'Ver sucursales',
      description: 'Listar todas las sucursales existentes.',
    },
    update: {
      label: 'Editar sucursales',
      description: 'Modificar datos de una sucursal (nombre, estado, etc).',
    },
    delete: {
      label: 'Desactivar sucursales',
      description:
        'Marcar una sucursal como inactiva. Los datos se conservan pero queda inaccesible.',
    },
    manage: {
      label: 'Acceso total a sucursales',
      description:
        'Crear, editar y desactivar cualquier sucursal sin restricciones. Asignar con extremo cuidado.',
    },
  },

  Role: {
    create: {
      label: 'Crear roles',
      description: 'Definir un nuevo rol con su combinación de permisos para asignar a usuarios.',
    },
    read: {
      label: 'Ver roles',
      description: 'Listar todos los roles disponibles y los permisos que tienen.',
    },
    update: {
      label: 'Editar roles',
      description: 'Modificar el nombre, descripción o permisos de un rol existente.',
    },
    delete: {
      label: 'Eliminar roles',
      description:
        'Borrar un rol. Los usuarios que lo tengan asignado pueden quedar sin permisos en esta sucursal.',
    },
    manage: {
      label: 'Acceso total a roles',
      description:
        'Crear, editar y eliminar roles, y asignarles cualquier combinación de permisos.',
    },
  },

  Brand: {
    create: {
      label: 'Crear marcas',
      description: 'Dar de alta marcas nuevas en el catálogo compartido de productos.',
    },
    read: {
      label: 'Ver marcas',
      description: 'Listar todas las marcas disponibles en el catálogo.',
    },
    update: {
      label: 'Editar marcas',
      description: 'Modificar el nombre o datos de una marca existente.',
    },
    delete: {
      label: 'Eliminar marcas',
      description: 'Borrar una marca. Los productos asociados pueden verse afectados.',
    },
    manage: {
      label: 'Acceso total a marcas',
      description: 'Crear, editar y eliminar marcas sin restricciones.',
    },
  },

  Category: {
    create: {
      label: 'Crear categorías',
      description: 'Dar de alta categorías nuevas en el catálogo compartido.',
    },
    read: {
      label: 'Ver categorías',
      description: 'Listar todas las categorías de productos disponibles.',
    },
    update: {
      label: 'Editar categorías',
      description: 'Modificar el nombre o datos de una categoría existente.',
    },
    delete: {
      label: 'Eliminar categorías',
      description: 'Borrar una categoría. Los productos asociados pueden verse afectados.',
    },
    manage: {
      label: 'Acceso total a categorías',
      description: 'Crear, editar y eliminar categorías sin restricciones.',
    },
  },

  Product: {
    create: {
      label: 'Crear productos',
      description: 'Dar de alta productos nuevos en el catálogo de la sucursal.',
    },
    read: {
      label: 'Ver productos',
      description:
        'Listar productos del catálogo, incluyendo variantes, lotes, precios e imágenes.',
    },
    update: {
      label: 'Editar productos',
      description:
        'Modificar productos, variantes, lotes, precios e imágenes. También cubre operaciones de inventario.',
    },
    delete: {
      label: 'Eliminar productos',
      description: 'Borrar productos del catálogo de la sucursal.',
    },
    manage: {
      label: 'Acceso total a productos',
      description:
        'Crear, ver, editar y eliminar productos y todo lo relacionado (variantes, lotes, precios, imágenes).',
    },
  },

  Sale: {
    create: {
      label: 'Registrar ventas',
      description: 'Abrir borradores de venta y cobrarlos en el POS.',
    },
    read: {
      label: 'Ver ventas',
      description: 'Consultar el listado y detalle de ventas de la sucursal.',
    },
    update: {
      label: 'Editar ventas',
      description:
        'Modificar borradores, agregar pagos a ventas con deuda, asignar vendedor, cambiar fecha de vencimiento.',
    },
    delete: {
      label: 'Eliminar ventas',
      description: 'Borrar borradores de venta antes de cobrarlos.',
    },
    manage: {
      label: 'Acceso total a ventas',
      description:
        'Registrar, ver, editar y eliminar ventas sin restricciones, incluyendo pagos y vendedores.',
    },
    // ODD move-sale T2 (doc 79 §8): needed in the two branches, plus being a member of both.
    move: {
      label: 'Mover ventas a otra sucursal',
      description:
        'Corregir una venta registrada en la sucursal equivocada: pasa su stock, dinero, folio y cliente a otra sucursal. Se necesita en las dos sucursales.',
    },
  },

  SaleComment: {
    create: {
      label: 'Comentar en ventas',
      description: 'Agregar comentarios a una venta para dejar notas internas.',
    },
    read: {
      label: 'Ver comentarios de ventas',
      description: 'Leer los comentarios que otros usuarios dejaron en una venta.',
    },
    update: {
      label: 'Editar comentarios propios',
      description: 'Modificar los comentarios de venta que uno mismo creó.',
    },
    delete: {
      label: 'Eliminar comentarios propios',
      description:
        'Borrar los comentarios de venta que uno mismo creó. Los de otros usuarios no se tocan.',
    },
    manage: {
      label: 'Acceso total a comentarios',
      description:
        'Crear, ver, editar y eliminar cualquier comentario de venta, incluso de otros usuarios.',
    },
  },

  Customer: {
    create: {
      label: 'Crear clientes',
      description: 'Dar de alta clientes nuevos en la sucursal, con sus direcciones.',
    },
    read: {
      label: 'Ver clientes',
      description: 'Listar y consultar el detalle de clientes de la sucursal.',
    },
    update: {
      label: 'Editar clientes',
      description: 'Modificar datos de clientes y sus direcciones.',
    },
    delete: {
      label: 'Eliminar clientes',
      description: 'Borrar clientes de la sucursal.',
    },
    manage: {
      label: 'Acceso total a clientes',
      // S10 #5 (doc 80 §7.5): `manage` includes every action, moving included (export is apart).
      description:
        'Crear, ver, editar y eliminar clientes y sus direcciones. Incluye moverlos a otra sucursal («Mover clientes a otra sucursal»).',
    },
    // ODD move-user-customer (doc 80 §2): needed in the two branches.
    move: {
      label: 'Mover clientes a otra sucursal',
      description:
        'Corregir a un cliente registrado en la sucursal equivocada: lo pasa a otra sucursal con sus datos y cotizaciones abiertas; sus ventas se quedan donde se hicieron. Se necesita en las dos sucursales.',
    },
    // customers-bulk-actions: explicit permission; `manage:Customer` does not include it.
    export: {
      label: 'Exportar clientes',
      description:
        'Descargar en CSV los datos de los clientes seleccionados. Requiere «Ver clientes»; «Acceso total a clientes» no lo incluye.',
    },
  },

  Promotion: {
    create: {
      label: 'Crear promociones',
      description: 'Dar de alta promociones nuevas para la sucursal.',
    },
    read: {
      label: 'Ver promociones',
      description: 'Listar y consultar el detalle de promociones de la sucursal.',
    },
    update: {
      label: 'Editar promociones',
      description: 'Modificar promociones existentes, incluyendo finalizarlas manualmente.',
    },
    delete: {
      label: 'Eliminar promociones',
      description: 'Borrar promociones de la sucursal.',
    },
    manage: {
      label: 'Acceso total a promociones',
      description: 'Crear, ver, editar y eliminar promociones sin restricciones.',
    },
    batch_delete: {
      label: 'Eliminar varias promociones a la vez',
      description: 'Seleccionar varias promociones en la lista y eliminarlas juntas.',
    },
  },

  File: {
    create: {
      label: 'Subir archivos',
      description: 'Cargar archivos nuevos (imágenes, documentos) en la sucursal.',
    },
    read: {
      label: 'Ver fotos y archivos',
      description: 'Ver las fotos y documentos cargados.',
    },
    delete: {
      label: 'Eliminar archivos',
      description: 'Borrar archivos cargados, tanto del almacenamiento como del registro.',
    },
    manage: {
      label: 'Acceso total a fotos y archivos',
      description: 'Subir, ver y eliminar archivos sin restricciones.',
    },
  },

  Employee: {
    create: {
      label: 'Registrar colaboradores',
      description: 'Dar de alta colaboradores nuevos con sus datos personales y laborales.',
    },
    read: {
      label: 'Ver colaboradores',
      description: 'Consultar el listado y perfil detallado de colaboradores.',
    },
    update: {
      label: 'Editar colaboradores',
      description: 'Modificar datos personales, laborales y de contacto de colaboradores.',
    },
    delete: {
      label: 'Desactivar colaboradores',
      description: 'Dar de baja a un colaborador. Los datos históricos se conservan.',
    },
    manage: {
      label: 'Acceso total a colaboradores',
      description: 'Registrar, ver, editar y desactivar colaboradores sin restricciones.',
    },
    batch_delete: {
      label: 'Eliminar varios colaboradores a la vez',
      description: 'Seleccionar varios colaboradores en la lista y eliminarlos juntos.',
    },
  },

  EmployeeDocument: {
    create: {
      label: 'Subir documentos de colaboradores',
      description: 'Cargar documentos (INE, CURP, contratos, etc.) al expediente del colaborador.',
    },
    read: {
      label: 'Ver documentos de colaboradores',
      description: 'Consultar y descargar documentos del expediente del colaborador.',
    },
    delete: {
      label: 'Eliminar documentos de colaboradores',
      description: 'Borrar documentos del expediente del colaborador.',
    },
    manage: {
      label: 'Acceso total a documentos',
      description: 'Subir, ver y eliminar documentos de colaboradores sin restricciones.',
    },
  },

  EmployeeEmergencyContact: {
    create: {
      label: 'Agregar contactos de emergencia',
      description: 'Registrar contactos de emergencia para un colaborador.',
    },
    read: {
      label: 'Ver contactos de emergencia',
      description: 'Consultar los contactos de emergencia registrados.',
    },
    update: {
      label: 'Editar contactos de emergencia',
      description: 'Modificar datos de los contactos de emergencia de un colaborador.',
    },
    delete: {
      label: 'Eliminar contactos de emergencia',
      description: 'Borrar un contacto de emergencia del expediente.',
    },
    manage: {
      label: 'Acceso total a contactos de emergencia',
      description: 'Agregar, ver, editar y eliminar contactos de emergencia sin restricciones.',
    },
  },

  EmployeeSalary: {
    create: {
      label: 'Registrar ajustes salariales',
      description: 'Crear registros de compensación (alta, aumento, ajuste) para un colaborador.',
    },
    read: {
      label: 'Ver historial de compensaciones',
      description: 'Consultar el historial salarial y ajustes de un colaborador.',
    },
    manage: {
      label: 'Acceso total a compensaciones',
      description: 'Registrar y consultar compensaciones sin restricciones. Información sensible.',
    },
  },

  EmployeeTimeOff: {
    create: {
      label: 'Solicitar ausencias',
      description: 'Crear solicitudes de ausencia (vacaciones, permiso, etc.) para colaboradores.',
    },
    read: {
      label: 'Ver ausencias',
      description: 'Consultar las solicitudes de ausencia y su estado de aprobación.',
    },
    update: {
      label: 'Aprobar o rechazar ausencias',
      description: 'Cambiar el estado de una solicitud de ausencia (aprobar, rechazar).',
    },
    delete: {
      label: 'Cancelar ausencias',
      description: 'Eliminar una solicitud de ausencia pendiente.',
    },
    manage: {
      label: 'Acceso total a ausencias',
      description: 'Solicitar, ver, aprobar y cancelar ausencias de cualquier colaborador.',
    },
  },

  EmployeeTimeOffMedical: {
    read: {
      label: 'Ver incapacidades médicas',
      description:
        'Consultar las incapacidades médicas de colaboradores. Información confidencial.',
    },
  },

  GlobalPriceList: {
    create: {
      label: 'Crear listas de precios globales',
      description: 'Dar de alta listas de precios que se comparten entre todas las sucursales.',
    },
    read: {
      label: 'Ver listas de precios globales',
      description: 'Consultar las listas de precios disponibles para los productos.',
    },
    update: {
      label: 'Editar listas de precios globales',
      description: 'Modificar listas de precios existentes.',
    },
    delete: {
      label: 'Eliminar listas de precios globales',
      description: 'Borrar listas de precios completas.',
    },
    manage: {
      label: 'Acceso total a listas de precios',
      description: 'Crear, ver, editar y eliminar listas de precios globales sin restricciones.',
    },
  },

  // SatKey — catálogo nacional del SAT (solo lectura).
  SatKey: {
    read: {
      label: 'Ver claves del SAT',
      description: 'Consultar el catálogo de claves de productos y servicios del SAT.',
    },
  },

  // ReceiptEvidence — revisión de comprobantes de pago (confirmar/rechazar).
  ReceiptEvidence: {
    read: {
      label: 'Ver comprobantes de pago',
      description: 'Consultar los comprobantes de pago enviados para revisión.',
    },
    update: {
      label: 'Revisar comprobantes de pago',
      description: 'Confirmar o rechazar los comprobantes de pago enviados para revisión.',
    },
    manage: {
      label: 'Acceso total a comprobantes',
      description: 'Ver, confirmar y rechazar comprobantes de pago sin restricciones.',
    },
  },

  // NotificationConfig — configuración de notificaciones por sucursal
  // (alertas de bajo stock). Backend solo expone read + update.
  TenantCatalogSettings: {
    read: {
      label: 'Ver configuración de la tienda en línea',
      description: 'Consultar la publicación y los contextos públicos de la tienda en línea de la sucursal.',
    },
    update: {
      label: 'Editar configuración de la tienda en línea',
      description:
        'Modificar la publicación, los contextos públicos y la presentación de stock de la tienda en línea.',
    },
  },

  NotificationConfig: {
    read: {
      label: 'Ver configuración de notificaciones',
      description: 'Consultar la configuración de notificaciones y alertas de la sucursal.',
    },
    update: {
      label: 'Editar configuración de notificaciones',
      description:
        'Modificar qué notificaciones y alertas se envían y quiénes las reciben en la sucursal.',
    },
  },

  // sdd payment-details-admin S1 — REQ-AUTH-003: PaymentDetail registers
  // exactly the 4 CRUD actions (create / read / update / delete). NO `manage`,
  // NO `batch_delete` — the backend RBAC registry exposes only these four;
  // any other key would surface in the role UI as a permission the backend never
  // seeds. Curated copy follows the same neutral-Spanish convention.
  PaymentDetail: {
    create: {
      label: 'Crear datos bancarios',
      description: 'Dar de alta cuentas bancarias para recibir transferencias.',
    },
    read: {
      label: 'Ver datos bancarios',
      description: 'Listar las cuentas bancarias de la sucursal.',
    },
    update: {
      label: 'Editar datos bancarios',
      description: 'Modificar banco, beneficiario, CLABE o número de cuenta.',
    },
    delete: {
      label: 'Desactivar datos bancarios',
      description:
        'Dar de baja una cuenta. El bot deja de mostrarla en el mensaje de transferencia.',
    },
  },

  // sdd custom-payment-methods S1 — REQ-PM-006: PaymentMethod registers
  // exactly the 4 CRUD actions (create / read / update / delete). NO
  // `manage`, NO `batch_delete` — the backend RBAC registry exposes only
  // these four; any other key would surface in the role UI as a
  // permission the backend never seeds. Curated copy follows the same
  // neutral-Spanish convention. Reactivation happens via the edit
  // slideover's `isActive` toggle (REQ-PM-003), NOT as a separate kebab
  // action; "delete" here is the logical baja.
  PaymentMethod: {
    create: {
      label: 'Crear métodos de cobro',
      description:
        'Dar de alta métodos personalizados para recibir pagos (Mercado Pago, SPEI, etc.).',
    },
    read: {
      label: 'Ver métodos de cobro',
      description: 'Listar el catálogo de métodos de cobro activos e inactivos de la sucursal.',
    },
    update: {
      label: 'Editar métodos de cobro',
      description: 'Modificar el nombre, categoría o estado activo/inactivo de un método de cobro.',
    },
    delete: {
      label: 'Desactivar métodos de cobro',
      description:
        'Dar de baja un método de cobro. El sistema deja de ofrecerlo al cobrar, pero los datos se conservan.',
    },
  },

  // sdd delivery-routes S1a — REQ-AUTH-DR-002 + REQ-AUTH-DR-004: DeliveryRoute
  // registers the 4 CRUD actions (create / read / update / delete) plus `start`
  // (handoff 59, owner decisions T6).
  // NO `manage`, NO `batch_delete` — the backend RBAC registry exposes only
  // these four; any other key would surface in the role UI as a permission
  // the backend never seeds. `create` and `delete` together are the
  // manager-discriminator (§9.1); `read`-only callers are drivers.
  DeliveryRoute: {
    create: {
      label: 'Crear rutas de entrega',
      description:
        'Agrupar ventas pendientes o enviadas en una ruta, asignar un repartidor y administrar cualquier ruta. Junto con «Editar rutas de entrega», iniciar cualquier ruta.',
    },
    read: {
      label: 'Ver rutas de entrega',
      description: 'Listar y consultar rutas de entrega (propias para repartidores).',
    },
    // ODD owner-decisions-permissions T6 (handoff 59 §1 rows 3-4): new code.
    start: {
      label: 'Iniciar mis rutas asignadas',
      description:
        'Iniciar solo las rutas en las que uno mismo es el repartidor asignado. Requiere también «Ver rutas de entrega».',
    },
    update: {
      label: 'Editar rutas de entrega',
      description:
        'Registrar llegadas, saltar paradas y cobrar en las paradas de las rutas propias; con «Crear rutas de entrega», en cualquier ruta.',
    },
    delete: {
      label: 'Eliminar rutas de entrega',
      description: 'Eliminar rutas en borrador sin paradas.',
    },
  },

  // ODD owner-decisions-permissions T6 (handoff 63 §2): exactly the three backend codes.
  DriverCashHandover: {
    create: {
      label: 'Entregar efectivo de ruta',
      description:
        'Ver el efectivo cobrado en las rutas propias que sigue en manos del repartidor y entregárselo a un cajero con caja abierta.',
    },
    update: {
      label: 'Recibir efectivo de repartidores',
      description:
        'Recibir en la caja abierta propia el efectivo que entrega un repartidor y anotar cuánto se contó. Entra a esa caja y a su corte.',
    },
  },

  DriverCashCustody: {
    read: {
      label: 'Ver quién tiene efectivo de ruta',
      description: 'Consultar qué repartidores tienen efectivo cobrado pendiente de entregar y cuánto.',
    },
  },

  // ODD human-decisions-restock-inbox HD1: HumanDecision registers exactly the two
  // backend actions (read / update). NO create/delete/manage/batch_delete. Copy is
  // generic and future-safe: it describes consulting human-intervention decisions
  // and registering authorized responses, and never claims the domain mutation is
  // performed by the frontend.
  HumanDecision: {
    read: {
      label: 'Ver decisiones pendientes',
      description:
        'Consultar las decisiones que requieren intervención humana y el contexto autorizado de cada una.',
    },
    update: {
      label: 'Resolver decisiones pendientes',
      description:
        'Registrar la respuesta autorizada a una decisión pendiente, sin alterar por sí sola el estado del negocio.',
    },
  },

  // ODD chatbot-requests-inbox T1: exactly the backend codes from houndfe-backend
  // docs/chatbot-requests-permissions.md (read/update only, NO manage). Copy
  // follows the «What it enables» column of that table.
  ChatbotRequest: {
    read: {
      label: 'Ver solicitudes del chatbot',
      description:
        'Consultar la bandeja, el historial, los contadores y el detalle de las solicitudes, sin la conversación. Las tomadas por otra persona se ven en modo lectura.',
    },
    update: {
      label: 'Atender solicitudes del chatbot',
      description:
        'Tomar, liberar las propias, resolver, responder, chatear, enviar archivos y plantillas, finalizar y reagendar. Requiere también Ver solicitudes del chatbot.',
    },
  },

  ChatbotRequestAssignment: {
    update: {
      label: 'Reasignar solicitudes del chatbot',
      description:
        'Reasignar o liberar solicitudes que atiende otra persona y forzar que vuelvan al bot.',
    },
  },

  ChatbotConversation: {
    read: {
      label: 'Ver conversaciones del chatbot',
      description:
        'Consultar la conversación con el bot, sus archivos y audios. Sin este permiso, en una atención en vivo solo se ven los mensajes de la propia sesión.',
    },
  },

  ChatbotEscalation: {
    read: {
      label: 'Recibir escalamientos del chatbot',
      description:
        'Recibir avisos de solicitudes por vencer, vencidas o sin respuesta durante 15 minutos.',
    },
  },

  CustomerPhone: {
    read: {
      label: 'Ver teléfono completo del cliente',
      description:
        'Ver el número de teléfono del cliente sin enmascarar en las solicitudes y en los avisos.',
    },
  },

  ChatbotSettings: {
    read: {
      label: 'Ver configuración del chatbot',
      description:
        'Consultar el horario de atención, los días cerrados, los tiempos límite y la agenda de la sucursal.',
    },
    update: {
      label: 'Editar configuración del chatbot',
      description:
        'Modificar el horario de atención, los días cerrados, los tiempos límite y la agenda de la sucursal.',
    },
  },

  ChatbotSettingsAllBranches: {
    update: {
      label: 'Aplicar configuración del chatbot a todas las sucursales',
      description:
        'Copiar la configuración del chatbot a cada sucursal donde se tiene este mismo permiso.',
    },
  },

  Shipment: {
    read: {
      label: 'Ver guías de envío',
      description: 'Ver las guías de paquetería de los pedidos, su rastreo y descargar el PDF.',
    },
    create: {
      label: 'Generar guías de envío',
      description: 'Comprar guías con el saldo del proveedor, pedir recolecciones y cambiar la tarifa de un pedido cobrado.',
    },
    delete: {
      label: 'Cancelar guías de envío',
      description: 'Cancelar una guía comprada; el reembolso va al saldo del proveedor.',
    },
    manage: {
      label: 'Acceso total a guías de envío',
      description: 'Todo lo anterior y conciliar compras con resultado incierto.',
    },
  },

  ShippingCharge: {
    update: {
      label: 'Ajustar cobro de envío de pedidos',
      description:
        'Cambiar lo que paga el cliente por el envío de un pedido (envío gratis, porcentaje, monto) y corregir las medidas del paquete, con motivo.',
    },
  },

  ShippingSupport: {
    read: {
      label: 'Ver apoyo de envío',
      description: 'Ver la política de apoyo de envío, probarla con un pedido, su historial y el reporte de apoyo otorgado.',
    },
    manage: {
      label: 'Configurar apoyo de envío',
      description:
        'Cambiar y publicar la política de apoyo de envío que usan el punto de venta y el chatbot. Incluye ver.',
    },
  },

  PosSettings: {
    read: {
      label: 'Ver ajustes del punto de venta',
      description: 'Ver desde qué porcentaje de baja de precio la venta pide la autorización de un gerente.',
    },
    update: {
      label: 'Editar ajustes del punto de venta',
      description:
        'Cambiar o quitar el porcentaje de baja de precio que pide la autorización de un gerente en esta sucursal.',
    },
  },

  PriceOverride: {
    validate: {
      label: 'Autorizar precios y descuentos manuales',
      description:
        'Aprobar con un PIN personal los precios y descuentos manuales que bajan más del límite, y crear o cambiar ese PIN.',
    },
  },

  // customer-credit T1 (handoff 72 §8).
  CustomerCredit: {
    read: {
      label: 'Ver el crédito de los clientes',
      description:
        'Ver el límite, el plazo, la deuda y el crédito disponible de cada cliente aunque no se puedan ver las ventas, y recibir los avisos de deuda vencida y de ventas del bot fuera del crédito.',
    },
    update: {
      label: 'Editar el crédito de los clientes',
      description: 'Dar o quitar crédito a un cliente y cambiar su límite, su plazo y su nota de crédito.',
    },
  },

  CreditLimitOverride: {
    approve: {
      label: 'Autorizar ventas a crédito sobre el límite o con deuda vencida',
      description:
        'Aprobar con un PIN personal una venta a crédito que pasa el límite del cliente o cuando tiene deuda vencida, si la sucursal lo pide. También deja crear o cambiar ese PIN.',
    },
  },

  ReservedStockOverride: {
    approve: {
      label: 'Autorizar la venta de stock apartado',
      description:
        'Aprobar con un PIN personal que se venda stock apartado para ventas por entregar; esa venta queda con faltante. También deja crear o cambiar ese PIN.',
    },
  },

  // ROLES-01 — copy for the modules that showed «Permiso del sistema para este recurso.»
  Analytics: {
    read: {
      label: 'Ver el resumen de ventas',
      description: 'Consultar el tablero con ventas, cobros y tendencias de la sucursal.',
    },
  },

  Backorder: {
    read: {
      label: 'Ver pedidos por reposición',
      description: 'Consultar los pedidos que esperan mercancía y recibir sus avisos.',
    },
    update: {
      label: 'Cancelar pedidos por reposición',
      description: 'Cancelar un pedido por reposición que está en espera o con mercancía apartada.',
    },
  },

  CashRegister: {
    create: {
      label: 'Crear cajas',
      description: 'Dar de alta una caja nueva en la sucursal.',
    },
    read: {
      label: 'Ver cajas',
      description: 'Consultar las cajas de la sucursal y si tienen un turno abierto.',
    },
    update: {
      label: 'Renombrar o desactivar cajas',
      description: 'Cambiar el nombre de una caja o desactivarla para que ya no se use.',
    },
  },

  CashSession: {
    create: {
      label: 'Abrir turno de caja',
      description: 'Abrir un turno en una caja con su fondo inicial.',
    },
    read: {
      label: 'Ver turnos de caja',
      description: 'Consultar los turnos de caja y sus movimientos.',
    },
  },

  CashCount: {
    create: {
      label: 'Contar el efectivo de la caja',
      description: 'Declarar a ciegas el efectivo contado al terminar el turno.',
    },
  },

  CashIn: {
    create: {
      label: 'Registrar entradas de efectivo',
      description: 'Registrar dinero que entra a la caja sin ser una venta, por ejemplo, para tener cambio.',
    },
  },

  CashOut: {
    create: {
      label: 'Registrar salidas de efectivo',
      description: 'Registrar dinero que sale de la caja sin ser un reembolso, por ejemplo, un gasto.',
    },
  },

  CashVerification: {
    create: {
      label: 'Verificar el conteo del cajero',
      description: 'Recontar por separado el efectivo que declaró el cajero y confirmar o anotar la diferencia.',
    },
  },

  CashHandover: {
    create: {
      label: 'Entregar efectivo',
      description: 'Registrar la entrega de efectivo de la caja a otra persona, por ejemplo, al gerente.',
    },
    read: {
      label: 'Ver entregas de efectivo',
      description: 'Consultar las entregas pendientes de recibir y el fondo disponible para entregar.',
    },
    update: {
      label: 'Recibir entregas de efectivo',
      description: 'Confirmar que se recibió el efectivo que entregó otra persona.',
    },
  },

  CashClosing: {
    create: {
      label: 'Hacer corte de caja',
      description: 'Cerrar un turno de caja con su corte.',
    },
    read: {
      label: 'Ver cortes de caja',
      description: 'Consultar los cortes de caja y el historial de cada caja.',
    },
  },

  CashSessionAudit: {
    read: {
      label: 'Ver los turnos de todos los cajeros',
      description: 'Consultar los turnos de caja y los movimientos de cualquier cajero, no solo los propios.',
    },
  },

  InventoryJournal: {
    read: {
      label: 'Ver existencias y movimientos de inventario',
      description: 'Consultar las existencias de cada producto y el historial de entradas y salidas.',
    },
  },

  InventoryAdjustment: {
    create: {
      label: 'Ajustar existencias',
      description: 'Registrar entradas, salidas o correcciones de existencias con su motivo.',
    },
  },

  ProcurementSupplier: {
    create: {
      label: 'Crear proveedores',
      description: 'Dar de alta proveedores nuevos.',
    },
    read: {
      label: 'Ver proveedores',
      description: 'Consultar el listado y los datos de los proveedores.',
    },
    update: {
      label: 'Editar, archivar y reactivar proveedores',
      description: 'Cambiar los datos de un proveedor, archivarlo o volver a activarlo.',
    },
    delete: {
      label: 'Eliminar proveedores',
      description: 'Borrar un proveedor de forma definitiva.',
    },
  },

  ProcurementPurchaseOrder: {
    create: {
      label: 'Crear órdenes de compra',
      description: 'Armar borradores de órdenes de compra para los proveedores.',
    },
    read: {
      label: 'Ver órdenes de compra',
      description: 'Consultar el listado y el detalle de las órdenes de compra.',
    },
    update: {
      label: 'Editar órdenes de compra',
      description: 'Cambiar los productos, cantidades y costos de una orden en borrador.',
    },
    delete: {
      label: 'Descartar órdenes de compra',
      description: 'Eliminar una orden de compra que sigue en borrador.',
    },
  },

  ProcurementOrderConfirmation: {
    create: {
      label: 'Confirmar órdenes de compra',
      description: 'Confirmar una orden de compra para pedirla al proveedor. Después ya no se puede editar.',
    },
  },

  ProcurementOrderCancellation: {
    create: {
      label: 'Cancelar órdenes de compra',
      description: 'Cancelar una orden de compra ya confirmada.',
    },
  },

  // Handoff 69 §6: none of these is granted by default; each is assigned like the rest.
  ProcurementOrderClosure: {
    create: {
      label: 'Cerrar órdenes de compra con faltante',
      description: 'Dar por terminada una orden que no llegó completa; lo pendiente queda cancelado.',
    },
  },

  ProcurementGoodsReceipt: {
    read: {
      label: 'Ver recepciones de compra',
      description: 'Consultar las recepciones de mercancía, sus costos y su estado de pago.',
    },
    create: {
      label: 'Recibir mercancía y registrar compras directas',
      description: 'Registrar la mercancía que llega, contra una orden o sin orden, y sumarla al inventario.',
    },
    update: {
      label: 'Cambiar el estado de pago de las recepciones',
      description: 'Marcar una recepción como pagada o por pagar y su fecha de vencimiento.',
    },
  },

  ProcurementGoodsReceiptReversal: {
    create: {
      label: 'Revertir recepciones de compra',
      description: 'Restar del inventario todo lo que entró con una recepción. El costo de los productos no se revierte.',
    },
  },

  ProcurementReceivingSettings: {
    read: {
      label: 'Ver la configuración de recepciones',
      description: 'Consultar el folio, la política de sobre-recepción y la política de costo de la sucursal.',
    },
    update: {
      label: 'Cambiar la configuración de recepciones',
      description: 'Cambiar el folio, la política de sobre-recepción y la política de costo de la sucursal.',
    },
  },

  // Handoff 71 §7: only the factory Manager has them by default; each is assigned like the rest.
  BranchTransfer: {
    read: {
      label: 'Ver traspasos',
      description: 'Consultar los traspasos que la sucursal envía y los que le llegan, y el directorio de sucursales.',
    },
    create: {
      label: 'Armar borradores de traspaso',
      description: 'Crear, editar y eliminar borradores. Un borrador todavía no mueve stock.',
    },
    send: {
      label: 'Enviar traspasos',
      description: 'Enviar un borrador: descuenta el stock de esta sucursal en ese momento.',
    },
    receive: {
      label: 'Recibir traspasos',
      description: 'Recibir lo que otra sucursal envió: suma el stock aquí y puede crear la copia de un producto. Recibe el aviso de traspaso por recibir.',
    },
    cancel: {
      label: 'Cancelar traspasos o recuperar envíos',
      description: 'Cancelar un borrador, o recuperar un envío que no se ha recibido: el stock regresa a los mismos lotes.',
    },
    resolve: {
      label: 'Resolver faltantes de traspasos',
      description: 'Decidir si lo que no llegó regresa al stock de esta sucursal o se da de baja.',
    },
  },

  BranchTransferSettings: {
    read: {
      label: 'Ver la configuración de traspasos',
      description: 'Consultar el folio, los días para marcar un traspaso como atorado y qué pasa al recibir productos nuevos.',
    },
    update: {
      label: 'Cambiar la configuración de traspasos',
      description: 'Cambiar el folio, los días para marcar un traspaso como atorado, las copias de productos y el costo al recibir.',
    },
  },

  ProductEditorialDraft: {
    read: {
      label: 'Ver fichas de la tienda en línea',
      description: 'Consultar el texto, las fotos y los datos del producto que ven los clientes en la tienda en línea.',
    },
    update: {
      label: 'Editar fichas de la tienda en línea',
      description: 'Cambiar el borrador de la ficha del producto para la tienda en línea.',
    },
    publish: {
      label: 'Publicar fichas en la tienda en línea',
      description: 'Publicar el borrador de la ficha para que lo vean los clientes.',
    },
  },

  // ODD barcode-assignment (handoff 65 §1): only the barcode, never the rest of the product.
  ProductBarcode: {
    update: {
      label: 'Asignar códigos de barras',
      description: 'Asignar o cambiar el código de barras de un producto sin editar el resto del producto.',
    },
  },

  // D3 (handoff 51 §5): cost, margin and profit of products.
  ProductCost: {
    read: {
      label: 'Ver costos de productos',
      description: 'Ver el costo de compra, el margen y la ganancia de los productos.',
    },
  },

  Quotation: {
    create: {
      label: 'Crear cotizaciones',
      description: 'Abrir cotizaciones nuevas para clientes.',
    },
    read: {
      label: 'Ver cotizaciones',
      description: 'Consultar el listado y el detalle de las cotizaciones.',
    },
    update: {
      label: 'Editar cotizaciones',
      description: 'Cambiar el cliente, la lista de precios y los productos de una cotización.',
    },
    delete: {
      label: 'Cancelar o eliminar cotizaciones',
      description: 'Cancelar una cotización o eliminar un borrador.',
    },
  },

  SaleCancellation: {
    approve: {
      label: 'Aprobar cancelaciones por WhatsApp',
      description:
        'Aprobar o rechazar las cancelaciones que un cliente pide por WhatsApp cuando la sucursal exige aprobación. También recibe los avisos y recordatorios de esas solicitudes.',
    },
  },
  RefundBankDetails: {
    read: {
      label: 'Ver la CLABE completa',
      description:
        'Ver la CLABE completa del cliente para hacerle la transferencia del reembolso. Sin este permiso solo se ven los últimos 4 dígitos, el banco y el titular.',
    },
  },
  RefundDeduction: {
    update: {
      label: 'Cambiar las deducciones de un reembolso',
      description:
        'Cambiar o quitar el descuento que calcula la sucursal al cancelar (envío o porcentaje) y agregar otros, siempre con motivo. Aplica al cancelar en el POS, al aprobar una cancelación y en el reembolso.',
    },
  },
  CustomerStoreCredit: {
    read: {
      label: 'Ver los movimientos del saldo a favor',
      description: 'Consultar de dónde viene y en qué se usó el saldo a favor de cada cliente. El saldo en sí se ve sin este permiso.',
    },
    update: {
      label: 'Ajustar el saldo a favor',
      description:
        'Sumar o restar saldo a favor a mano, o pasarlo a una transferencia, siempre con motivo. Cada cambio queda en los movimientos del cliente.',
    },
  },
  // linked-customers T3a (handoff 76 §9.4, §9.8).
  LinkedCustomerMoneySettings: {
    update: {
      label: 'Cambiar si el crédito y el saldo a favor se comparten',
      description:
        'Prender o apagar el crédito compartido y el saldo a favor compartido entre clientes vinculados de varias sucursales. Hace falta en todas las sucursales activas; cambiarlo no mueve dinero.',
    },
  },
  InterBranchBalance: {
    read: {
      label: 'Ver lo que se deben las sucursales',
      description:
        'Consultar cuánto le debe una sucursal a otra porque un cliente usó en una el saldo a favor de la otra, con sus movimientos. Solo de las sucursales donde se tiene este permiso.',
    },
  },
  InterBranchSettlement: {
    create: {
      label: 'Registrar liquidaciones entre sucursales',
      description:
        'Dejar registrado que una sucursal ya le pagó a otra lo que le debía. Es solo el registro: no mueve caja ni saldo a favor.',
    },
  },
  SaleRefund: {
    read: {
      label: 'Ver reembolsos pendientes',
      description: 'Consultar el dinero que se debe devolver a clientes por ventas canceladas.',
    },
    update: {
      label: 'Liquidar reembolsos',
      description: 'Registrar que se devolvió el dinero al cliente.',
    },
  },

  DeliveryZone: {
    read: {
      label: 'Ver zonas de entrega',
      description: 'Consultar las zonas de reparto por código postal y lo que cuesta cada una.',
    },
    manage: {
      label: 'Gestionar zonas de entrega',
      description: 'Crear, editar y desactivar zonas de reparto por código postal.',
    },
    validate: {
      label: 'Validar códigos postales sin zona',
      description: 'Aprobar o rechazar los códigos postales que piden entrega y todavía no tienen zona.',
    },
  },

  ShippingSettings: {
    read: {
      label: 'Ver configuración de envíos',
      description: 'Consultar las cajas estándar y la dirección de origen de los envíos.',
    },
    update: {
      label: 'Editar configuración de envíos',
      description: 'Cambiar las cajas estándar y la dirección de origen de los envíos.',
    },
  },

  SalePromotion: {
    delete: {
      label: 'Quitar promociones automáticas de una venta',
      description:
        'Quitar de una venta una promoción que se aplicó sola, escribiendo el motivo, y volver a aplicarla. Queda registrado quién y por qué.',
    },
  },
}

/** Generic fallback labels for actions when the (subject, action) pair is unknown. */
const ACTION_FALLBACK_LABELS: Record<string, string> = {
  create: 'Crear',
  read: 'Ver',
  update: 'Editar',
  delete: 'Eliminar',
  manage: 'Acceso total',
  batch_delete: 'Eliminar varios',
  validate: 'Validar',
  approve: 'Autorizar',
  publish: 'Publicar',
  export: 'Exportar',
  start: 'Iniciar',
  send: 'Enviar',
  receive: 'Recibir',
  resolve: 'Resolver',
  cancel: 'Cancelar',
  move: 'Mover',
}

export function getPermissionLabel(subject: string, action: string): string {
  const subjectCopy = PERMISSION_COPY[subject]
  const exact = subjectCopy?.[action]
  if (exact) return exact.label

  const actionLabel = ACTION_FALLBACK_LABELS[action] ?? action
  const subjectLabel = getSubjectLabel(subject)
  return `${actionLabel}: ${subjectLabel}`
}

export function getPermissionDescription(subject: string, action: string): string {
  return PERMISSION_COPY[subject]?.[action]?.description ?? ''
}

/**
 * Neutral-Spanish generic shown when a (subject, action) has no curated
 * description. Used as the safety net so the UI never falls back to the
 * backend-provided English `description`.
 */
export const GENERIC_PERMISSION_DESCRIPTION = 'Permiso del sistema para este recurso.'

/**
 * Resolve the description to render in the role-permission UI.
 *
 * Returns the curated neutral-Spanish description when available, otherwise a
 * neutral-Spanish generic. It NEVER returns empty and — critically — never the
 * backend's English `description`. Call this from the UI instead of
 * `getPermissionDescription(...) || permission.description`, which leaked raw
 * backend English for any unmapped (subject, action) pair.
 */
export function getPermissionDescriptionOrFallback(subject: string, action: string): string {
  return getPermissionDescription(subject, action) || GENERIC_PERMISSION_DESCRIPTION
}
