import { describe, expect, it } from 'vitest'
import {
  GENERIC_PERMISSION_DESCRIPTION,
  HIDDEN_SUBJECTS,
  getPermissionDescription,
  getPermissionDescriptionOrFallback,
  comparePermissionActions,
  getPermissionLabel,
  getPermissionModule,
  getSubjectArea,
  getSubjectLabel,
  isSubjectHidden,
  PERMISSION_AREAS,
  PERMISSION_MODULES,
} from '../permissions'

describe('permissions i18n', () => {
  describe('catalog authorization copy', () => {
    it('exposes TenantCatalogSettings with exactly read and update copy', () => {
      expect(getSubjectLabel('TenantCatalogSettings')).toBe('Tienda en línea de la sucursal')
      expect(isSubjectHidden('TenantCatalogSettings')).toBe(false)
      for (const action of ['read', 'update'] as const) {
        expect(getPermissionLabel('TenantCatalogSettings', action)).not.toContain(
          'TenantCatalogSettings',
        )
        expect(getPermissionDescription('TenantCatalogSettings', action).length).toBeGreaterThan(20)
      }
      expect(getPermissionLabel('TenantCatalogSettings', 'create')).toContain(
        'Tienda en línea de la sucursal',
      )
    })

    it('keeps GlobalPriceList visible with backend action copy', () => {
      expect(getSubjectLabel('GlobalPriceList')).toBe('Listas de precios globales')
      expect(isSubjectHidden('GlobalPriceList')).toBe(false)
      expect(getPermissionDescription('GlobalPriceList', 'read').length).toBeGreaterThan(20)
    })
  })

  describe('HIDDEN_SUBJECTS', () => {
    it('includes "all" (super-admin wildcard, not meant for role composition)', () => {
      expect(HIDDEN_SUBJECTS).toContain('all')
    })

    it('includes "Order" (deprecated per backend RBAC audit)', () => {
      expect(HIDDEN_SUBJECTS).toContain('Order')
    })

    it('does not hide Tenant (valid permission to assign with care)', () => {
      expect(HIDDEN_SUBJECTS).not.toContain('Tenant')
    })

    it('does not hide TenantMembership', () => {
      expect(HIDDEN_SUBJECTS).not.toContain('TenantMembership')
    })
  })

  describe('isSubjectHidden', () => {
    it('returns true for hidden subjects (case-sensitive match to backend)', () => {
      expect(isSubjectHidden('all')).toBe(true)
      expect(isSubjectHidden('Order')).toBe(true)
    })

    it('returns false for visible subjects', () => {
      expect(isSubjectHidden('Tenant')).toBe(false)
      expect(isSubjectHidden('TenantMembership')).toBe(false)
      expect(isSubjectHidden('User')).toBe(false)
      expect(isSubjectHidden('Sale')).toBe(false)
    })
  })

  describe('getSubjectLabel', () => {
    it('returns the human label for a known subject', () => {
      expect(getSubjectLabel('TenantMembership')).toBe('Miembros de la sucursal')
      expect(getSubjectLabel('User')).toBe('Usuarios')
      expect(getSubjectLabel('Tenant')).toBe('Sucursales')
      expect(getSubjectLabel('Brand')).toBe('Marcas')
      expect(getSubjectLabel('Category')).toBe('Categorías')
      expect(getSubjectLabel('Product')).toBe('Productos')
      expect(getSubjectLabel('Sale')).toBe('Ventas')
      expect(getSubjectLabel('SaleComment')).toBe('Comentarios de ventas')
      expect(getSubjectLabel('Customer')).toBe('Clientes')
      expect(getSubjectLabel('Promotion')).toBe('Promociones')
      expect(getSubjectLabel('File')).toBe('Archivos')
      expect(getSubjectLabel('GlobalPriceList')).toBe('Listas de precios globales')
      expect(getSubjectLabel('Role')).toBe('Roles')
      expect(getSubjectLabel('Employee')).toBe('Colaboradores')
      expect(getSubjectLabel('EmployeeDocument')).toBe('Documentos de colaboradores')
      expect(getSubjectLabel('EmployeeEmergencyContact')).toBe('Contactos de emergencia')
      expect(getSubjectLabel('EmployeeSalary')).toBe('Compensaciones')
      expect(getSubjectLabel('EmployeeTimeOff')).toBe('Ausencias')
      expect(getSubjectLabel('EmployeeTimeOffMedical')).toBe('Incapacidades médicas')
    })

    it('falls back to the raw subject string for unknown subjects', () => {
      expect(getSubjectLabel('UnknownThing')).toBe('UnknownThing')
    })
  })

  describe('getPermissionLabel', () => {
    it('returns the human label for known (subject, action) pairs', () => {
      expect(getPermissionLabel('TenantMembership', 'create')).toBe(
        'Agregar miembros a la sucursal',
      )
      expect(getPermissionLabel('TenantMembership', 'read')).toBe('Ver miembros de la sucursal')
      expect(getPermissionLabel('TenantMembership', 'update')).toBe('Cambiar rol de miembros')
      expect(getPermissionLabel('TenantMembership', 'delete')).toBe(
        'Quitar miembros de la sucursal',
      )

      expect(getPermissionLabel('User', 'create')).toBe('Crear usuarios nuevos')
      expect(getPermissionLabel('User', 'read')).toBe('Ver listado de usuarios')
      expect(getPermissionLabel('User', 'update')).toBe('Editar usuarios')
      expect(getPermissionLabel('User', 'delete')).toBe('Desactivar usuarios')
    })

    it('falls back to a sensible default for unknown (subject, action) pairs', () => {
      const result = getPermissionLabel('UnknownSubject', 'create')
      // Just verify it returns SOMETHING readable — not undefined or empty
      expect(result).toBeTruthy()
      expect(typeof result).toBe('string')
    })

    it('handles the "manage" action distinctly from CRUD', () => {
      // manage:Subject is a wildcard that implies create+read+update+delete
      // It should have a label that conveys "full control"
      const result = getPermissionLabel('Brand', 'manage')
      expect(result.toLowerCase()).toMatch(/gestión|completo|total|todo/)
    })

    // S5d: «Acceso total a …» replaces «Gestión completa de …».
    it('labels every manage permission «Acceso total a …», never «Gestión completa»', () => {
      expect(getPermissionLabel('Brand', 'manage')).toBe('Acceso total a marcas')
      expect(getPermissionLabel('Customer', 'manage')).toBe('Acceso total a clientes')
      expect(getPermissionLabel('TenantMembership', 'manage')).toBe('Acceso total a miembros')
      expect(getPermissionLabel('Shipment', 'manage')).toBe('Acceso total a guías de envío')
      expect(getPermissionLabel('File', 'manage')).toBe('Acceso total a fotos y archivos')
      for (const subject of Object.keys(BACKEND_PERMISSION_REGISTRY)) {
        for (const action of BACKEND_PERMISSION_REGISTRY[subject]!) {
          expect(getPermissionLabel(subject, action)).not.toMatch(/gestión completa/i)
          expect(getPermissionDescription(subject, action)).not.toMatch(/gestión completa/i)
        }
      }
      // An uncurated manage keeps the same wording through the generic fallback.
      expect(getPermissionLabel('UnknownSubject', 'manage')).toBe('Acceso total: UnknownSubject')
    })
  })

  describe('getPermissionDescription', () => {
    it('returns a 1-liner description for known (subject, action) pairs', () => {
      const desc = getPermissionDescription('TenantMembership', 'create')
      expect(desc).toBeTruthy()
      expect(typeof desc).toBe('string')
      expect(desc.length).toBeGreaterThan(20)
    })

    it('returns empty string for unknown pairs (caller can hide)', () => {
      expect(getPermissionDescription('UnknownSubject', 'whatever')).toBe('')
    })
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Regression: "permission descriptions showing in English" (i18n coverage gaps)
//
// GET /admin/permissions ships EVERY seeded (subject, action) pair with an
// ENGLISH `description`. The role slideover renders them verbatim, so any
// (subject, action) missing from the neutral-Spanish registry used to fall back
// to that backend English. These suites lock in the closed gaps + the hardened,
// never-English description resolver.
// ─────────────────────────────────────────────────────────────────────────────

describe('permissions i18n — closed coverage gaps (neutral Spanish)', () => {
  describe('NotificationConfig (primary reported gap; backend actions: read, update)', () => {
    it('maps the subject to a neutral-Spanish group label, not the raw identifier', () => {
      expect(getSubjectLabel('NotificationConfig')).toBe('Configuración de notificaciones')
      expect(getSubjectLabel('NotificationConfig')).not.toBe('NotificationConfig')
    })

    it('maps read + update to Spanish labels (never "Ver: NotificationConfig")', () => {
      expect(getPermissionLabel('NotificationConfig', 'read')).toBe(
        'Ver configuración de notificaciones',
      )
      expect(getPermissionLabel('NotificationConfig', 'update')).toBe(
        'Editar configuración de notificaciones',
      )
      expect(getPermissionLabel('NotificationConfig', 'read')).not.toContain('NotificationConfig')
      expect(getPermissionLabel('NotificationConfig', 'update')).not.toContain('NotificationConfig')
    })

    it('maps read + update to non-empty Spanish descriptions', () => {
      expect(getPermissionDescription('NotificationConfig', 'read').length).toBeGreaterThan(20)
      expect(getPermissionDescription('NotificationConfig', 'update').length).toBeGreaterThan(20)
    })
  })

  describe('SatKey (backend read-only SAT catalog subject; backend actions: read)', () => {
    it('maps the subject to a neutral-Spanish group label', () => {
      expect(getSubjectLabel('SatKey')).toBe('Claves del SAT')
      expect(getSubjectLabel('SatKey')).not.toBe('SatKey')
    })

    it('maps read to a Spanish label + description', () => {
      expect(getPermissionLabel('SatKey', 'read')).toBe('Ver claves del SAT')
      expect(getPermissionLabel('SatKey', 'read')).not.toContain('SatKey')
      expect(getPermissionDescription('SatKey', 'read').length).toBeGreaterThan(20)
    })
  })

  describe('ReceiptEvidence (backend receipt-review subject; backend actions: read, update, manage)', () => {
    it('maps the subject to a neutral-Spanish group label', () => {
      expect(getSubjectLabel('ReceiptEvidence')).toBe('Comprobantes de pago')
      expect(getSubjectLabel('ReceiptEvidence')).not.toBe('ReceiptEvidence')
    })

    it('maps read + update + manage to Spanish labels + descriptions', () => {
      for (const action of ['read', 'update', 'manage'] as const) {
        expect(getPermissionLabel('ReceiptEvidence', action)).not.toContain('ReceiptEvidence')
        expect(getPermissionDescription('ReceiptEvidence', action).length).toBeGreaterThan(20)
      }
    })

    it('describes manage as full control', () => {
      expect(getPermissionLabel('ReceiptEvidence', 'manage').toLowerCase()).toMatch(
        /acceso total/,
      )
    })
  })
})

describe('getPermissionDescriptionOrFallback — hardened resolver, no English ever leaks', () => {
  it('returns the mapped neutral-Spanish description for a known pair', () => {
    const mapped = getPermissionDescription('NotificationConfig', 'read')
    expect(getPermissionDescriptionOrFallback('NotificationConfig', 'read')).toBe(mapped)
    expect(getPermissionDescriptionOrFallback('NotificationConfig', 'read')).not.toBe(
      GENERIC_PERMISSION_DESCRIPTION,
    )
  })

  it('falls back to a neutral-Spanish generic (NOT backend English) for an unmapped pair', () => {
    // The strict getter returns '' — the OLD template then rendered the
    // backend English `description`. The hardened resolver must instead return
    // curated Spanish so no English ever reaches the UI.
    expect(getPermissionDescription('UnknownSubject', 'read')).toBe('')

    const shown = getPermissionDescriptionOrFallback('UnknownSubject', 'read')
    expect(shown).toBe(GENERIC_PERMISSION_DESCRIPTION)
    expect(shown.length).toBeGreaterThan(0)
    // Representative backend English strings must never be what we render.
    expect(shown).not.toBe('View SAT catalog keys')
    expect(shown).not.toBe('Confirm or reject receipt evidence')
    expect(shown).not.toBe('View per-tenant notification configuration')
  })

  it('never returns an empty string (always shows Spanish copy)', () => {
    expect(
      getPermissionDescriptionOrFallback('AnythingWeird', 'frobnicate').length,
    ).toBeGreaterThan(0)
  })
})

// Mirror of the backend PERMISSION_REGISTRY
// (houndfe-backend/src/auth/authorization/domain/permission.ts) — every
// (subject, action) that GET /admin/permissions can emit. The role slideover
// renders these verbatim, so each VISIBLE pair MUST resolve to curated
// neutral-Spanish copy or English leaks into the UI (the reported bug).
const BACKEND_PERMISSION_REGISTRY: Record<string, readonly string[]> = {
  all: ['manage'],
  Product: ['create', 'read', 'update', 'delete', 'manage'],
  Order: ['create', 'read', 'update', 'delete', 'manage'],
  // ODD move-user-customer (doc 80 §2): move:User and move:Customer.
  User: ['create', 'read', 'update', 'delete', 'manage', 'move'],
  Role: ['create', 'read', 'update', 'delete', 'manage'],
  Tenant: ['create', 'read', 'update', 'delete'],
  Promotion: ['create', 'read', 'update', 'delete', 'manage'],
  Customer: ['create', 'read', 'update', 'delete', 'manage', 'export', 'move'],
  // ODD move-sale T2 (doc 79 §8): move:Sale.
  Sale: ['create', 'read', 'update', 'delete', 'manage', 'move'],
  SatKey: ['read'],
  ReceiptEvidence: ['read', 'update', 'manage'],
  SaleComment: ['create', 'read', 'update', 'delete', 'manage'],
  Brand: ['create', 'read', 'update', 'delete', 'manage'],
  Category: ['create', 'read', 'update', 'delete', 'manage'],
  GlobalPriceList: ['create', 'read', 'update', 'delete', 'manage'],
  TenantMembership: ['create', 'read', 'update', 'delete', 'manage'],
  File: ['create', 'read', 'delete', 'manage'],
  Employee: ['create', 'read', 'update', 'delete', 'manage'],
  EmployeeDocument: ['create', 'read', 'delete', 'manage'],
  EmployeeSalary: ['create', 'read', 'manage'],
  EmployeeTimeOff: ['create', 'read', 'update', 'delete', 'manage'],
  EmployeeTimeOffMedical: ['read'],
  EmployeeEmergencyContact: ['create', 'read', 'update', 'delete', 'manage'],
  NotificationConfig: ['read', 'update'],
  TenantCatalogSettings: ['read', 'update'],
  // ROLES-01: the 20 modules that reached the editor as raw English keys, plus
  // the actions that showed their technical verb (batch_delete, validate, publish).
  Analytics: ['read'],
  Backorder: ['read', 'update'],
  CashRegister: ['create', 'read', 'update'],
  CashSession: ['create', 'read'],
  CashCount: ['create'],
  CashIn: ['create'],
  CashOut: ['create'],
  CashVerification: ['create'],
  CashHandover: ['create', 'read', 'update'],
  CashClosing: ['create', 'read'],
  CashSessionAudit: ['read'],
  InventoryJournal: ['read'],
  InventoryAdjustment: ['create'],
  ProcurementSupplier: ['create', 'read', 'update', 'delete'],
  ProcurementPurchaseOrder: ['create', 'read', 'update', 'delete'],
  ProcurementOrderConfirmation: ['create'],
  ProcurementOrderCancellation: ['create'],
  // Handoff 69 §6.
  ProcurementOrderClosure: ['create'],
  ProcurementGoodsReceipt: ['create', 'read', 'update'],
  ProcurementGoodsReceiptReversal: ['create'],
  ProcurementReceivingSettings: ['read', 'update'],
  // Handoff 71 §7: send, receive, cancel and resolve are new verbs.
  BranchTransfer: ['read', 'create', 'send', 'receive', 'cancel', 'resolve'],
  BranchTransferSettings: ['read', 'update'],
  ProductEditorialDraft: ['read', 'update', 'publish'],
  Quotation: ['create', 'read', 'update', 'delete'],
  SaleRefund: ['read', 'update'],
  DeliveryZone: ['read', 'manage', 'validate'],
  ReservedStockOverride: ['approve'],
  // customer-credit (handoff 72 §8).
  CustomerCredit: ['read', 'update'],
  CreditLimitOverride: ['approve'],
  ShippingSettings: ['read', 'update'],
  // ODD owner-decisions-permissions T6 (handoffs 59 §4 and 63 §2).
  DeliveryRoute: ['create', 'read', 'update', 'delete', 'start'],
  DriverCashHandover: ['create', 'update'],
  DriverCashCustody: ['read'],
  // ODD barcode-assignment (handoff 65 §1).
  ProductBarcode: ['update'],
}

// Actions the backend adds on top of CRUD for subjects already listed above.
const EXTRA_BACKEND_ACTIONS: Array<[string, string]> = [
  ['Promotion', 'batch_delete'],
  ['Employee', 'batch_delete'],
]

describe('backend registry coverage — no English leaks in the role UI', () => {
  const visibleSubjects = Object.keys(BACKEND_PERMISSION_REGISTRY).filter(
    (subject) => !isSubjectHidden(subject),
  )

  it.each(visibleSubjects)('maps subject "%s" to a neutral-Spanish group label', (subject) => {
    const label = getSubjectLabel(subject)
    expect(label).not.toBe(subject) // never the raw English identifier
    expect(label.length).toBeGreaterThan(0)
  })

  it('resolves every visible (subject, action) to non-empty Spanish copy (no English fallback)', () => {
    const gaps: string[] = []
    for (const subject of visibleSubjects) {
      for (const action of BACKEND_PERMISSION_REGISTRY[subject]!) {
        if (!getPermissionDescription(subject, action)) gaps.push(`${action}:${subject}`)
        if (getPermissionLabel(subject, action).includes(subject))
          gaps.push(`label ${action}:${subject}`)
      }
    }
    expect(gaps).toEqual([])
  })

  it('never shows a technical verb (batch_delete, validate, publish) as the label', () => {
    const pairs: Array<[string, string]> = [
      ...EXTRA_BACKEND_ACTIONS,
      ['DeliveryZone', 'validate'],
      ['ProductEditorialDraft', 'publish'],
    ]
    for (const [subject, action] of pairs) {
      expect(getPermissionLabel(subject, action)).not.toMatch(/batch_delete|validate|publish|:/)
      expect(getPermissionDescription(subject, action)).not.toBe('')
    }
  })

  it('names the cash, quotation and purchasing modules in business words', () => {
    expect(getSubjectLabel('CashSession')).toMatch(/caja/i)
    expect(getSubjectLabel('CashClosing')).toMatch(/caja/i)
    expect(getSubjectLabel('Quotation')).toBe('Cotizaciones')
    expect(getSubjectLabel('SaleRefund')).toMatch(/reembolsos/i)
    expect(getSubjectLabel('ProcurementSupplier')).toMatch(/proveedores/i)
    expect(getPermissionLabel('CashSession', 'create')).toBe('Abrir turno de caja')
    expect(getPermissionLabel('CashClosing', 'create')).toBe('Hacer corte de caja')
  })

  // CAJA-16: the cash screens name these permissions with the same words.
  // S5e: plain-language names for the cash supervision permissions.
  it('uses plain-language cash permission names', () => {
    expect(getPermissionLabel('CashClosing', 'read')).toBe('Ver cortes de caja')
    expect(getPermissionLabel('CashVerification', 'create')).toBe('Verificar el conteo del cajero')
    expect(getPermissionLabel('CashSessionAudit', 'read')).toBe('Ver los turnos de todos los cajeros')
    expect(getPermissionLabel('CashHandover', 'read')).toBe('Ver entregas de efectivo')
  })
})

// S5e: plain-language fixes that keep every factual claim.
describe('permissions i18n — plain-language copy (S5e)', () => {
  it('names read:File «Ver fotos y archivos»', () => {
    expect(getPermissionLabel('File', 'read')).toBe('Ver fotos y archivos')
    expect(getPermissionDescription('File', 'read')).toBe('Ver las fotos y documentos cargados.')
  })

  it('explains delete:User without «base»', () => {
    const description = getPermissionDescription('User', 'delete')
    expect(description).not.toMatch(/base/i)
    expect(description).toMatch(/inactivo/)
    expect(description).toMatch(/reactivarse/)
  })

  it('says «tienda en línea», never «catálogo online», for TenantCatalogSettings', () => {
    for (const action of ['read', 'update'] as const) {
      expect(getPermissionLabel('TenantCatalogSettings', action)).toMatch(/tienda en línea/)
      expect(getPermissionLabel('TenantCatalogSettings', action)).not.toMatch(/online/i)
      expect(getPermissionDescription('TenantCatalogSettings', action)).not.toMatch(/online/i)
    }
  })
})

// ROLES-04: subjects are grouped by business area, in the same order as the menu.
describe('permission areas', () => {
  it('names the areas «Personal» and «Configuración» (S5b)', () => {
    expect(PERMISSION_AREAS.map((area) => area.label)).toEqual([
      'Ventas y clientes',
      'Productos e inventario',
      'Caja',
      'Envíos y entregas',
      'Chatbot',
      'Compras',
      'Personal',
      'Administración',
      'Configuración',
      'Otros',
    ])
  })

  it('moves the chatbot settings under «Chatbot»', () => {
    expect(getSubjectArea('ChatbotSettings').id).toBe('chatbot')
    expect(getSubjectArea('ChatbotSettingsAllBranches').id).toBe('chatbot')
  })

  it('puts each subject in its business area', () => {
    expect(getSubjectArea('CashSession')).toEqual({ id: 'cash', label: 'Caja' })
    expect(getSubjectArea('Quotation').id).toBe('sales')
    expect(getSubjectArea('Brand').id).toBe('catalog')
    expect(getSubjectArea('ProcurementSupplier').id).toBe('procurement')
    expect(getSubjectArea('Employee').id).toBe('hr')
    expect(getSubjectArea('User').id).toBe('admin')
    expect(getSubjectArea('NotificationConfig').id).toBe('system')
    expect(getSubjectArea('ChatbotRequest').id).toBe('chatbot')
    expect(getSubjectArea('DeliveryZone').id).toBe('shipping')
  })

  it('sends an unknown subject to «Otros», after every known area', () => {
    expect(getSubjectArea('Mystery')).toEqual({ id: 'other', label: 'Otros' })
    expect(PERMISSION_AREAS[PERMISSION_AREAS.length - 1]?.id).toBe('other')
  })

  it('covers every visible backend subject with a known area', () => {
    const unplaced = Object.keys(BACKEND_PERMISSION_REGISTRY)
      .filter((subject) => !isSubjectHidden(subject))
      .filter((subject) => getSubjectArea(subject).id === 'other')
    expect(unplaced).toEqual([])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// sdd payment-details-admin S1 — REQ-AUTH-003 + REQ-PD-007
//
// Sub-registro de PaymentDetail en SUBJECT_LABELS + PERMISSION_COPY.
// El subject debe aparecer con la etiqueta "Datos bancarios" y EXACTAMENTE las
// cuatro acciones create/read/update/delete (sin manage, sin batch_delete).
// HIDDEN_SUBJECTS queda intacto para que el subject sea visible.
// ─────────────────────────────────────────────────────────────────────────────

describe('permissions i18n — PaymentDetail subject (sdd payment-details-admin S1, REQ-AUTH-003)', () => {
  it('exposes PaymentDetail with the canonical "Datos bancarios" label', () => {
    expect(getSubjectLabel('PaymentDetail')).toBe('Datos bancarios')
    expect(getSubjectLabel('PaymentDetail')).not.toBe('PaymentDetail')
  })

  it('does NOT hide PaymentDetail (HIDDEN_SUBJECTS untouched)', () => {
    expect(isSubjectHidden('PaymentDetail')).toBe(false)
  })

  it('exposes exactly the four CRUD actions for PaymentDetail (no manage, no batch_delete)', () => {
    // The four standard actions must resolve to curated Spanish labels — they
    // do NOT fall through to the "{actionLabel}: {subjectLabel}" default
    // (which would yield "Crear: Datos bancarios", not the curated copy).
    for (const action of ['create', 'read', 'update', 'delete'] as const) {
      const label = getPermissionLabel('PaymentDetail', action)
      const fallback = `${getPermissionLabel('Other', action).split(':')[0]?.trim()}: Datos bancarios`
      expect(label).not.toBe(fallback)
    }

    // 'manage' and 'batch_delete' MUST fall back to the generic concatenation
    // — proving the curated copy does NOT contain those action keys. This is
    // the cheapest way to assert "no manage, no batch_delete" using the
    // public API only.
    const manageLabel = getPermissionLabel('PaymentDetail', 'manage')
    expect(manageLabel).toContain('Datos bancarios')
    expect(manageLabel.startsWith('Acceso total')).toBe(true) // generic prefix from ACTION_FALLBACK_LABELS
    const batchDeleteLabel = getPermissionLabel('PaymentDetail', 'batch_delete')
    // The generic fallback names the action in Spanish too (ROLES-01), never the raw verb.
    expect(batchDeleteLabel.startsWith('Eliminar varios:')).toBe(true)
  })

  it('resolves each PaymentDetail CRUD action to a neutral-Spanish label without leaking the raw subject', () => {
    for (const action of ['create', 'read', 'update', 'delete'] as const) {
      const label = getPermissionLabel('PaymentDetail', action)
      expect(label).toBeTruthy()
      expect(label).not.toBe('')
      expect(label).not.toContain('PaymentDetail')
    }
  })

  it('returns a non-empty Spanish description for every PaymentDetail CRUD action', () => {
    for (const action of ['create', 'read', 'update', 'delete'] as const) {
      const desc = getPermissionDescription('PaymentDetail', action)
      expect(desc.length).toBeGreaterThan(20)
    }
  })
})

// ──────────────────────────────────────────────────────────────────────────
// sdd delivery-routes S1a — REQ-AUTH-DR-002 + REQ-AUTH-DR-004
//
// Sub-registro de DeliveryRoute en SUBJECT_LABELS + PERMISSION_COPY.
// El subject debe aparecer con la etiqueta "Rutas de entrega" y EXACTAMENTE
// las cuatro acciones create/read/update/delete (sin manage, sin
// batch_delete — backend registry expone solo CRUD).
// HIDDEN_SUBJECTS queda intacto para que el subject sea visible.
// ──────────────────────────────────────────────────────────────────────────

describe('permissions i18n — DeliveryRoute subject (sdd delivery-routes S1a, REQ-AUTH-DR-002)', () => {
  it('exposes DeliveryRoute with the canonical "Rutas de entrega" label', () => {
    expect(getSubjectLabel('DeliveryRoute')).toBe('Rutas de entrega')
    expect(getSubjectLabel('DeliveryRoute')).not.toBe('DeliveryRoute')
  })

  it('does NOT hide DeliveryRoute (HIDDEN_SUBJECTS untouched, REQ-AUTH-DR-004)', () => {
    // The role-permissions UI MUST render DeliveryRoute — otherwise the
    // manager cannot assign the subject and the manager-only list view
    // would never open. Asserting the negative here freezes the
    // not-hidden invariant.
    expect(isSubjectHidden('DeliveryRoute')).toBe(false)
    expect(HIDDEN_SUBJECTS).not.toContain('DeliveryRoute')
  })

  it('exposes exactly the four CRUD actions for DeliveryRoute (no manage, no batch_delete)', () => {
    // The four standard actions must resolve to curated Spanish labels —
    // they do NOT fall through to the "{actionLabel}: {subjectLabel}"
    // default (which would yield "Crear: Rutas de entrega", not the
    // curated copy).
    for (const action of ['create', 'read', 'update', 'delete'] as const) {
      const label = getPermissionLabel('DeliveryRoute', action)
      const fallback = `${getPermissionLabel('Other', action).split(':')[0]?.trim()}: Rutas de entrega`
      expect(label).not.toBe(fallback)
    }

    // 'manage' and 'batch_delete' MUST fall back to the generic
    // concatenation — proving the curated copy does NOT contain those
    // action keys. This is the cheapest way to assert "no manage, no
    // batch_delete" using the public API only.
    const manageLabel = getPermissionLabel('DeliveryRoute', 'manage')
    expect(manageLabel).toContain('Rutas de entrega')
    expect(manageLabel.startsWith('Acceso total')).toBe(true) // generic prefix from ACTION_FALLBACK_LABELS
    const batchDeleteLabel = getPermissionLabel('DeliveryRoute', 'batch_delete')
    // The generic fallback names the action in Spanish too (ROLES-01), never the raw verb.
    expect(batchDeleteLabel.startsWith('Eliminar varios:')).toBe(true)
  })

  it('resolves each DeliveryRoute CRUD action to a neutral-Spanish label without leaking the raw subject', () => {
    for (const action of ['create', 'read', 'update', 'delete'] as const) {
      const label = getPermissionLabel('DeliveryRoute', action)
      expect(label).toBeTruthy()
      expect(label).not.toBe('')
      expect(label).not.toContain('DeliveryRoute')
    }
  })

  it('returns a non-empty Spanish description for every DeliveryRoute CRUD action', () => {
    for (const action of ['create', 'read', 'update', 'delete'] as const) {
      const desc = getPermissionDescription('DeliveryRoute', action)
      expect(desc.length).toBeGreaterThan(20)
    }
  })

  it('keeps DeliveryRoute alongside PaymentDetail/PaymentMethod without disturbing their copy', () => {
    // Lock-step invariant: adding a new subject MUST NOT break the
    // existing ones. A regression in SUBJECT_LABELS / PERMISSION_COPY
    // shape would surface as PaymentDetail/PaymentMethod labels suddenly
    // returning empty strings.
    for (const action of ['create', 'read', 'update', 'delete'] as const) {
      expect(getPermissionDescription('PaymentDetail', action).length).toBeGreaterThan(20)
      expect(getPermissionDescription('PaymentMethod', action).length).toBeGreaterThan(20)
    }
  })
})

// ──────────────────────────────────────────────────────────────────────────
// ODD human-decisions-restock-inbox HD1 — HumanDecision registration
//
// `HumanDecision` registers EXACTLY the backend's two actions (read / update).
// The subject stays VISIBLE and the copy is generic + future-safe: it describes
// consulting human-intervention decisions and registering authorized responses,
// never a RESTOCK-only label and never a claimed domain effect (no stock
// mutation, no customer delivery).
// ──────────────────────────────────────────────────────────────────────────

describe('permissions i18n — HumanDecision subject (ODD human-decisions-restock-inbox HD1)', () => {
  it('exposes HumanDecision with the generic "Decisiones pendientes" label', () => {
    expect(getSubjectLabel('HumanDecision')).toBe('Decisiones pendientes')
    expect(getSubjectLabel('HumanDecision')).not.toBe('HumanDecision')
  })

  it('does NOT hide HumanDecision (HIDDEN_SUBJECTS untouched)', () => {
    expect(isSubjectHidden('HumanDecision')).toBe(false)
    expect(HIDDEN_SUBJECTS).not.toContain('HumanDecision')
  })

  it('maps read + update to the approved Spanish labels without leaking the identifier', () => {
    expect(getPermissionLabel('HumanDecision', 'read')).toBe('Ver decisiones pendientes')
    expect(getPermissionLabel('HumanDecision', 'update')).toBe('Resolver decisiones pendientes')
    expect(getPermissionLabel('HumanDecision', 'read')).not.toContain('HumanDecision')
    expect(getPermissionLabel('HumanDecision', 'update')).not.toContain('HumanDecision')
  })

  it('exposes exactly read and update — every other action falls back to the generic concatenation', () => {
    // 'create' / 'delete' / 'manage' / 'batch_delete' MUST fall through to the
    // generic "<action>: <subject>" label, proving the curated copy has no such
    // keys. This is the cheapest public-API assertion of "read/update only".
    for (const action of ['create', 'delete', 'manage', 'batch_delete'] as const) {
      const label = getPermissionLabel('HumanDecision', action)
      const fallback = `${getPermissionLabel('Other', action).split(':')[0]?.trim()}: Decisiones pendientes`
      expect(label).toBe(fallback)
      expect(label).not.toContain('HumanDecision')
    }
  })

  it('describes consulting decisions and registering responses without claiming domain effects', () => {
    const read = getPermissionDescription('HumanDecision', 'read')
    const update = getPermissionDescription('HumanDecision', 'update')
    expect(read.length).toBeGreaterThan(20)
    expect(update.length).toBeGreaterThan(20)
    expect(read).toMatch(/consult/i)
    expect(update).toMatch(/registr|resolv|respond/i)
    for (const copy of [read, update]) {
      expect(copy).not.toMatch(/stock|inventario|entrega al cliente/i)
    }
  })

  it('keeps HumanDecision alongside existing delivered subjects without disturbing their copy', () => {
    for (const action of ['create', 'read', 'update', 'delete'] as const) {
      expect(getPermissionDescription('DeliveryRoute', action).length).toBeGreaterThan(20)
      expect(getPermissionDescription('PaymentDetail', action).length).toBeGreaterThan(20)
    }
  })
})

// ODD chatbot-requests-inbox T1 (S1) — the nine chatbot request codes from
// houndfe-backend docs/chatbot-requests-permissions.md, plus ReceiptEvidence.
// Each registered (subject, action) needs curated es-MX copy; every other verb
// falls back to the generic label, proving no extra keys (no manage).
describe('permissions i18n — chatbot request subjects (ODD chatbot-requests-inbox T1)', () => {
  const CHATBOT_COPY: Record<string, { subject: string; actions: Record<string, string> }> = {
    ChatbotRequest: {
      subject: 'Solicitudes del chatbot',
      actions: { read: 'Ver solicitudes del chatbot', update: 'Atender solicitudes del chatbot' },
    },
    ChatbotRequestAssignment: {
      subject: 'Asignación de solicitudes del chatbot',
      actions: { update: 'Reasignar solicitudes del chatbot' },
    },
    ChatbotConversation: {
      subject: 'Conversaciones del chatbot',
      actions: { read: 'Ver conversaciones del chatbot' },
    },
    ChatbotEscalation: {
      subject: 'Escalamientos del chatbot',
      actions: { read: 'Recibir escalamientos del chatbot' },
    },
    CustomerPhone: {
      subject: 'Teléfono completo del cliente',
      actions: { read: 'Ver teléfono completo del cliente' },
    },
    ChatbotSettings: {
      subject: 'Configuración del chatbot',
      actions: {
        read: 'Ver configuración del chatbot',
        update: 'Editar configuración del chatbot',
      },
    },
    ChatbotSettingsAllBranches: {
      subject: 'Configuración del chatbot en todas las sucursales',
      actions: { update: 'Aplicar configuración del chatbot a todas las sucursales' },
    },
  }

  it.each(Object.entries(CHATBOT_COPY))('labels %s in es-MX and keeps it visible', (subject, copy) => {
    expect(getSubjectLabel(subject)).toBe(copy.subject)
    expect(isSubjectHidden(subject)).toBe(false)
  })

  it.each(Object.entries(CHATBOT_COPY))(
    'gives %s curated copy only for its backend actions',
    (subject, copy) => {
      for (const [action, label] of Object.entries(copy.actions)) {
        expect(getPermissionLabel(subject, action)).toBe(label)
        expect(getPermissionDescription(subject, action).length).toBeGreaterThan(20)
        expect(getPermissionDescription(subject, action)).not.toContain(subject)
      }
      // Every other verb has no curated copy: the public helpers report the
      // generic description and a fallback label that is none of the curated
      // labels and names the subject through getSubjectLabel (never the code).
      const uncuratedActions = ['create', 'read', 'update', 'delete', 'manage', 'batch_delete'].filter(
        (action) => !(action in copy.actions),
      )
      expect(uncuratedActions.length).toBeGreaterThan(0)
      const curatedLabels = Object.values(copy.actions)
      for (const action of uncuratedActions) {
        expect(getPermissionDescription(subject, action)).toBe('')
        expect(getPermissionDescriptionOrFallback(subject, action)).toBe(
          GENERIC_PERMISSION_DESCRIPTION,
        )
        const label = getPermissionLabel(subject, action)
        expect(curatedLabels).not.toContain(label)
        expect(label).toContain(getSubjectLabel(subject))
        expect(label).not.toContain(subject)
      }
    },
  )

  it('describes what each code enables, matching the backend table', () => {
    expect(getPermissionDescription('ChatbotRequest', 'update')).toMatch(/Ver solicitudes del chatbot/)
    expect(getPermissionDescription('ChatbotConversation', 'read')).toMatch(/propia sesión/)
    expect(getPermissionDescription('ChatbotSettingsAllBranches', 'update')).toMatch(
      /mismo permiso/,
    )
  })

  it('keeps the ReceiptEvidence copy for read, update and manage', () => {
    expect(getSubjectLabel('ReceiptEvidence')).toBe('Comprobantes de pago')
    expect(getPermissionLabel('ReceiptEvidence', 'read')).toBe('Ver comprobantes de pago')
    expect(getPermissionLabel('ReceiptEvidence', 'update')).toBe('Revisar comprobantes de pago')
    expect(getPermissionLabel('ReceiptEvidence', 'manage')).toBe('Acceso total a comprobantes')
  })
})

// customers-bulk-actions T1 (S2): the NEW export:Customer permission (backend registry) must read
// as Spanish when an admin assigns it, and say that manage:Customer does not include it.
describe('permissions i18n — export:Customer (customers-bulk-actions)', () => {
  it('labels export:Customer as «Exportar clientes» with a Spanish description', () => {
    expect(getPermissionLabel('Customer', 'export')).toBe('Exportar clientes')
    const description = getPermissionDescription('Customer', 'export')
    expect(description).toContain('CSV')
    expect(description).toContain('Acceso total a clientes')
    expect(description).toMatch(/no lo incluye/)
  })
})

// ODD shipping-support-policy (owner could not find «ver apoyo de envío» in Admin → Roles):
// the shipping subjects must read in Spanish, never as raw codes.
describe('shipping permissions copy', () => {
  it.each([
    ['ShippingSupport', 'Apoyo de envío'],
    ['ShippingCharge', 'Cobro de envío de pedidos'],
    ['Shipment', 'Guías de envío'],
    ['ShippingSettings', 'Configuración de envíos'],
    ['DeliveryZone', 'Zonas de entrega'],
  ])('%s has the subject label %s', (subject, label) => {
    expect(getSubjectLabel(subject)).toBe(label)
  })

  it('names the support policy permissions', () => {
    expect(getPermissionLabel('ShippingSupport', 'read')).toBe('Ver apoyo de envío')
    expect(getPermissionLabel('ShippingSupport', 'manage')).toBe('Configurar apoyo de envío')
    expect(getPermissionLabel('ShippingCharge', 'update')).toBe('Ajustar cobro de envío de pedidos')
    expect(getPermissionDescription('ShippingSupport', 'manage')).not.toBe('')
  })
})

// ODD pos-sale-ux-redesign T4h1 (handoff 44 §1): POS settings and manager approval permissions.
describe('POS manager approval permissions copy', () => {
  it.each([
    ['PosSettings', 'Ajustes del punto de venta'],
    ['PriceOverride', 'Autorización de precios'],
  ])('%s has the subject label %s and is visible', (subject, label) => {
    expect(getSubjectLabel(subject)).toBe(label)
    expect(isSubjectHidden(subject)).toBe(false)
  })

  it('names read/update:PosSettings and validate:PriceOverride with Spanish descriptions', () => {
    expect(getPermissionLabel('PosSettings', 'read')).toBe('Ver ajustes del punto de venta')
    expect(getPermissionLabel('PosSettings', 'update')).toBe('Editar ajustes del punto de venta')
    expect(getPermissionLabel('PriceOverride', 'validate')).toBe('Autorizar precios y descuentos manuales')
    for (const [subject, action] of [
      ['PosSettings', 'read'],
      ['PosSettings', 'update'],
      ['PriceOverride', 'validate'],
    ] as const) {
      expect(getPermissionDescription(subject, action).length).toBeGreaterThan(20)
    }
    expect(getPermissionDescription('PriceOverride', 'validate')).toContain('PIN')
  })
})

// reserved-stock T2 (handoff 70 §8.2): selling stock held by deferred sales with a manager PIN.
describe('Reserved stock override permission copy', () => {
  it('ReservedStockOverride has a Spanish subject label, is visible and sits under Ventas', () => {
    expect(getSubjectLabel('ReservedStockOverride')).toBe('Venta de stock apartado')
    expect(isSubjectHidden('ReservedStockOverride')).toBe(false)
    expect(getSubjectArea('ReservedStockOverride').id).toBe('sales')
  })

  it('names approve:ReservedStockOverride and explains the PIN', () => {
    expect(getPermissionLabel('ReservedStockOverride', 'approve')).toBe('Autorizar la venta de stock apartado')
    expect(getPermissionDescription('ReservedStockOverride', 'approve')).toContain('PIN')
  })

  it('an unknown pair with approve falls back to «Autorizar»', () => {
    expect(getPermissionLabel('Sale', 'approve')).toContain('Autorizar')
  })
})

// customer-credit T1 (handoff 72 §8): customer credit and the manager PIN over the credit limit.
describe('Customer credit permissions copy', () => {
  it('CustomerCredit sits under Clientes with Spanish labels for read and update', () => {
    expect(getSubjectLabel('CustomerCredit')).toBe('Crédito de clientes')
    expect(isSubjectHidden('CustomerCredit')).toBe(false)
    expect(getSubjectArea('CustomerCredit').id).toBe('sales')
    expect(getPermissionLabel('CustomerCredit', 'read')).toBe('Ver el crédito de los clientes')
    expect(getPermissionLabel('CustomerCredit', 'update')).toBe('Editar el crédito de los clientes')
    expect(getPermissionDescription('CustomerCredit', 'read')).toContain('deuda vencida')
  })

  it('CreditLimitOverride sits under Ventas and explains the PIN', () => {
    expect(getSubjectLabel('CreditLimitOverride')).toBe('Venta a crédito sobre el límite')
    expect(isSubjectHidden('CreditLimitOverride')).toBe(false)
    expect(getPermissionLabel('CreditLimitOverride', 'approve')).toBe(
      'Autorizar ventas a crédito sobre el límite o con deuda vencida',
    )
    expect(getPermissionDescription('CreditLimitOverride', 'approve')).toContain('PIN')
  })
})

// ODD pos-sale-ux-redesign T4i (handoff 44 §6.1): removing automatic promotions from a sale.
describe('Sale promotion removal permission copy', () => {
  it('SalePromotion has a Spanish subject label and is visible', () => {
    expect(getSubjectLabel('SalePromotion')).toBe('Promociones en la venta')
    expect(isSubjectHidden('SalePromotion')).toBe(false)
  })

  it('names delete:SalePromotion in Spanish and explains the reason', () => {
    expect(getPermissionLabel('SalePromotion', 'delete')).toBe('Quitar promociones automáticas de una venta')
    expect(getPermissionDescription('SalePromotion', 'delete')).toContain('motivo')
  })
})

// D3 (handoff 51 §5): `read:ProductCost` gates cost, margin and profit of products.
describe('permissions i18n — ProductCost', () => {
  it('lists it under «Productos e inventario» with its Spanish copy', () => {
    expect(getSubjectArea('ProductCost').id).toBe('catalog')
    expect(getSubjectLabel('ProductCost')).toBe('Costos de productos')
    expect(getPermissionLabel('ProductCost', 'read')).toBe('Ver costos de productos')
    expect(getPermissionDescription('ProductCost', 'read')).toBe(
      'Ver el costo de compra, el margen y la ganancia de los productos.',
    )
  })
})

// S5b: backend subjects grouped into business modules, in workflow order inside each area.
const S5B_MODULES: Array<[string, string, string[]]> = [
  ['sales', 'Resumen de ventas', ['Analytics']],
  ['sales', 'Ventas', ['Sale', 'SalePromotion', 'PriceOverride', 'ReservedStockOverride', 'CreditLimitOverride']],
  ['sales', 'Comentarios en ventas', ['SaleComment']],
  ['sales', 'Cotizaciones', ['Quotation']],
  ['sales', 'Promociones', ['Promotion']],
  ['sales', 'Clientes', ['Customer', 'CustomerPhone', 'CustomerCredit', 'CustomerStoreCredit', 'LinkedCustomerMoneySettings']],
  ['sales', 'Cuentas entre sucursales', ['InterBranchBalance', 'InterBranchSettlement']],
  ['sales', 'Comprobantes de pago', ['ReceiptEvidence']],
  ['sales', 'Reembolsos', ['SaleRefund', 'RefundDeduction', 'RefundBankDetails', 'SaleCancellation']],
  ['sales', 'Pedidos por reposición', ['Backorder']],
  ['catalog', 'Productos', ['Product', 'ProductBarcode', 'ProductCost']],
  ['catalog', 'Inventario', ['InventoryJournal', 'InventoryAdjustment']],
  ['catalog', 'Traspasos entre sucursales', ['BranchTransfer', 'BranchTransferSettings']],
  ['catalog', 'Marcas', ['Brand']],
  ['catalog', 'Categorías', ['Category']],
  ['catalog', 'Listas de precios', ['GlobalPriceList']],
  ['catalog', 'Tienda en línea: fichas de producto', ['ProductEditorialDraft']],
  ['catalog', 'Fotos y archivos', ['File']],
  ['catalog', 'Claves del SAT', ['SatKey']],
  ['cash', 'Cajas', ['CashRegister']],
  ['cash', 'Turnos de caja', ['CashSession', 'CashIn', 'CashOut', 'CashCount', 'CashClosing']],
  ['cash', 'Entregas de efectivo', ['CashHandover']],
  ['cash', 'Supervisión de cajas', ['CashSessionAudit', 'CashVerification']],
  ['shipping', 'Rutas de reparto', ['DeliveryRoute']],
  ['shipping', 'Efectivo de repartidores', ['DriverCashHandover', 'DriverCashCustody']],
  ['shipping', 'Zonas de entrega', ['DeliveryZone']],
  ['shipping', 'Guías y cobro de envío', ['Shipment', 'ShippingCharge']],
  ['shipping', 'Apoyo de envío', ['ShippingSupport']],
  ['shipping', 'Configuración de envíos', ['ShippingSettings']],
  [
    'chatbot',
    'Solicitudes del chatbot',
    ['ChatbotRequest', 'ChatbotConversation', 'ChatbotRequestAssignment', 'ChatbotEscalation'],
  ],
  ['chatbot', 'Decisiones pendientes', ['HumanDecision']],
  ['chatbot', 'Configuración del chatbot', ['ChatbotSettings', 'ChatbotSettingsAllBranches']],
  ['procurement', 'Proveedores', ['ProcurementSupplier']],
  [
    'procurement',
    'Órdenes de compra',
    ['ProcurementPurchaseOrder', 'ProcurementOrderConfirmation', 'ProcurementOrderCancellation', 'ProcurementOrderClosure'],
  ],
  ['procurement', 'Recepciones de compra', ['ProcurementGoodsReceipt', 'ProcurementGoodsReceiptReversal', 'ProcurementReceivingSettings']],
  ['hr', 'Colaboradores', ['Employee']],
  ['hr', 'Documentos', ['EmployeeDocument']],
  ['hr', 'Contactos de emergencia', ['EmployeeEmergencyContact']],
  ['hr', 'Sueldos y compensaciones', ['EmployeeSalary']],
  ['hr', 'Ausencias e incapacidades', ['EmployeeTimeOff', 'EmployeeTimeOffMedical']],
  ['admin', 'Usuarios', ['User', 'TenantMembership']],
  ['admin', 'Roles', ['Role']],
  ['admin', 'Sucursales', ['Tenant']],
  ['admin', 'Métodos de cobro', ['PaymentMethod']],
  ['admin', 'Cuentas bancarias', ['PaymentDetail']],
  ['system', 'Tienda en línea', ['TenantCatalogSettings']],
  ['system', 'Punto de venta', ['PosSettings']],
  ['system', 'Notificaciones', ['NotificationConfig']],
]

describe('permission modules (S5b)', () => {
  it('lists the modules in area order and workflow order, with their subjects in order', () => {
    expect(PERMISSION_MODULES.map((module) => [module.area, module.label, [...module.subjects]])).toEqual(
      S5B_MODULES,
    )
  })

  it('gives every module a unique id', () => {
    const ids = PERMISSION_MODULES.map((module) => module.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('finds the module of a subject', () => {
    for (const subject of ['CashSession', 'CashIn', 'CashClosing']) {
      expect(getPermissionModule(subject)).toMatchObject({ id: 'cash-sessions', label: 'Turnos de caja', area: 'cash' })
    }
    expect(getPermissionModule('ProductCost').label).toBe('Productos')
    expect(getPermissionModule('ChatbotSettings').area).toBe('chatbot')
  })

  it('keeps the area of each subject in step with its module', () => {
    for (const [area, , subjects] of S5B_MODULES) {
      for (const subject of subjects) expect(getSubjectArea(subject).id).toBe(area)
    }
  })

  it('places every visible backend subject in a curated module', () => {
    const registered = new Set(PERMISSION_MODULES.flatMap((module) => module.subjects))
    const missing = Object.keys(BACKEND_PERMISSION_REGISTRY)
      .filter((subject) => !isSubjectHidden(subject))
      .filter((subject) => !registered.has(subject))
    expect(missing).toEqual([])
  })

  it('makes an unknown subject its own module under «Otros», labelled like the subject', () => {
    expect(getPermissionModule('Mystery')).toEqual({
      id: 'Mystery',
      label: 'Mystery',
      area: 'other',
      subjects: ['Mystery'],
    })
  })
})

describe('permission action order (S5c)', () => {
  it('sorts read, start, create, update, validate, publish, export, delete, batch_delete, manage', () => {
    const order = ['read', 'start', 'create', 'update', 'validate', 'publish', 'export', 'delete', 'batch_delete', 'manage']
    expect([...order].reverse().sort(comparePermissionActions)).toEqual(order)
  })

  it('keeps «todo» (manage) last, after an unknown action', () => {
    expect(['manage', 'frobnicate', 'read'].sort(comparePermissionActions)).toEqual(['read', 'frobnicate', 'manage'])
  })
})

// ODD owner-decisions-permissions T6 (S1, S4; handoffs 59 §1 row 3 and 63 §2).
describe('permissions i18n — start:DeliveryRoute and driver cash (owner decisions T6)', () => {
  it('labels start:DeliveryRoute «Iniciar mis rutas asignadas», limited to the routes assigned to oneself', () => {
    expect(getPermissionLabel('DeliveryRoute', 'start')).toBe('Iniciar mis rutas asignadas')
    const description = getPermissionDescription('DeliveryRoute', 'start')
    expect(description).toMatch(/solo/i)
    expect(description).toMatch(/asignad/)
    expect(description).not.toMatch(/\bvos\b|\btenés\b|\bpodés\b/)
  })

  it('lists the delivery route permissions read, start, create, update, delete', () => {
    const actions = ['delete', 'update', 'create', 'start', 'read']
    expect([...actions].sort(comparePermissionActions)).toEqual(['read', 'start', 'create', 'update', 'delete'])
  })

  it('no longer claims that update:DeliveryRoute alone starts routes', () => {
    expect(getPermissionDescription('DeliveryRoute', 'update')).not.toMatch(/iniciar/i)
  })

  it('puts the driver cash permissions in «Efectivo de repartidores» under «Envíos y entregas»', () => {
    for (const subject of ['DriverCashHandover', 'DriverCashCustody']) {
      expect(getPermissionModule(subject)).toMatchObject({ label: 'Efectivo de repartidores', area: 'shipping' })
      expect(getSubjectArea(subject).label).toBe('Envíos y entregas')
      expect(isSubjectHidden(subject)).toBe(false)
    }
  })

  it('names who does what: the driver hands over, the cashier receives, the manager sees who holds cash', () => {
    expect(getPermissionLabel('DriverCashHandover', 'create')).toMatch(/^Entregar/)
    expect(getPermissionDescription('DriverCashHandover', 'create')).toMatch(/cajero/)
    expect(getPermissionLabel('DriverCashHandover', 'update')).toMatch(/^Recibir/)
    expect(getPermissionDescription('DriverCashHandover', 'update')).toMatch(/caja abierta/)
    expect(getPermissionLabel('DriverCashCustody', 'read')).toMatch(/^Ver quién tiene/)
    expect(getPermissionDescription('DriverCashCustody', 'read')).toMatch(/cuánto/)
  })

  it('gives no curated copy to driver cash actions the backend does not expose', () => {
    expect(getPermissionDescription('DriverCashHandover', 'read')).toBe('')
    expect(getPermissionDescription('DriverCashHandover', 'delete')).toBe('')
    expect(getPermissionDescription('DriverCashCustody', 'update')).toBe('')
  })
})

// ODD barcode-assignment (handoff 65 §1): update:ProductBarcode opens only the barcode, in «Productos».
describe('permissions i18n — ProductBarcode (barcode assignment)', () => {
  it('lists it in the «Productos» module with plain Spanish copy', () => {
    expect(getPermissionModule('ProductBarcode').label).toBe('Productos')
    expect(getSubjectArea('ProductBarcode').id).toBe('catalog')
    expect(getSubjectLabel('ProductBarcode')).toBe('Códigos de barras')
    expect(getPermissionLabel('ProductBarcode', 'update')).toBe('Asignar códigos de barras')
    expect(getPermissionDescription('ProductBarcode', 'update')).toBe(
      'Asignar o cambiar el código de barras de un producto sin editar el resto del producto.',
    )
  })
})

// ODD move-sale T2 (doc 79 §8): move:Sale, in «Ventas», named by what it lets you do.
describe('permissions i18n — move:Sale (move a sale to another branch)', () => {
  it('names move:Sale «Mover ventas a otra sucursal» and explains both branches', () => {
    expect(getPermissionLabel('Sale', 'move')).toBe('Mover ventas a otra sucursal')
    expect(getPermissionDescription('Sale', 'move')).toContain('las dos sucursales')
    expect(getPermissionModule('Sale').label).toBe('Ventas')
  })

  it('keeps the other Sale labels unchanged', () => {
    expect(getPermissionLabel('Sale', 'read')).toBe('Ver ventas')
    expect(getPermissionLabel('Sale', 'delete')).toBe('Eliminar ventas')
  })
})

// ODD move-user-customer T3 (S6, S10 #5; doc 80 §2, §7.5): «Mover empleado» and «Mover cliente»,
// and the roles screen says that «Acceso total» (manage) already includes moving.
describe('permissions i18n — move:User and move:Customer', () => {
  it('names them by what they let you do and says both branches are needed', () => {
    expect(getPermissionLabel('User', 'move')).toBe('Mover empleados a otra sucursal')
    expect(getPermissionDescription('User', 'move')).toContain('las dos sucursales')
    expect(getPermissionLabel('Customer', 'move')).toBe('Mover clientes a otra sucursal')
    expect(getPermissionDescription('Customer', 'move')).toContain('las dos sucursales')
  })

  it('«Acceso total a usuarios / clientes» says it includes moving them', () => {
    expect(getPermissionDescription('User', 'manage')).toContain('moverlos a otra sucursal')
    expect(getPermissionDescription('Customer', 'manage')).toContain('moverlos a otra sucursal')
  })

  it('an unknown subject with move reads «Mover», never the raw verb', () => {
    expect(getPermissionLabel('Quotation', 'move')).toMatch(/^Mover/)
  })

  it('orders move after update and before delete', () => {
    expect(comparePermissionActions('move', 'update')).toBeGreaterThan(0)
    expect(comparePermissionActions('move', 'delete')).toBeLessThan(0)
  })
})
