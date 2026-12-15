export interface AuthUser {
  id: string
  email: string
  name: string
  isActive: boolean
  createdAt: string
}

export interface AuthMeResponse extends AuthUser {
  tenant: TenantSummary | null
  memberships: TenantSummary[]
}

export interface TenantSummary {
  id: string
  name: string
  slug: string
  // Optional fields surfaced on the tenant selection surface (TenantSelectionView).
  // All optional so the type stays compatible with the current backend payload —
  // when the API starts exposing address/status/staff, the UI renders them via
  // v-if without a type or store change. The selection contract does not depend
  // on these fields; they are pure presentation enrichment.
  address?: string | null
  /** 'open' = currently operating, 'closed' = not operating. Free-form to allow
   *  future states (e.g. 'maintenance') without a type bump. */
  status?: 'open' | 'closed' | string | null
  /** Number of staff currently on shift at this branch. Rendered as "N en turno". */
  onShiftCount?: number | null
}

export interface AuthJwtClaims {
  sub: string
  email: string
  tenantId: string | null
  tenantSlug: string | null
  isSuperAdmin: boolean
  iat: number
  exp: number
}

export type AuthPhase =
  | 'idle'
  | 'authenticating'
  | 'needs-tenant-selection'
  | 'selecting-tenant'
  | 'authenticated'

// ODD shipping-settings T1: 'validate' resolves pending delivery-zone
// validations (`validate:DeliveryZone`); `manage` implies it per CASL.
export type AppAction =
  | 'create'
  | 'read'
  | 'update'
  | 'delete'
  | 'batch_delete'
  | 'validate'
  // ODD owner-decisions-permissions T6 (handoff 59 §1 rows 3-4): start:DeliveryRoute
  // («Iniciar mis rutas asignadas», own routes only). Never implied by create/update.
  | 'start'
  // Handoff 71 §7: branch transfer verbs. New, never implied by create/update.
  | 'send'
  | 'receive'
  | 'cancel'
  | 'resolve'
  // reserved-stock T2 (handoff 70 §8.2): approve:ReservedStockOverride, a manager authorizes with
  // a PIN the sale of stock held by deferred sales. Never implied by validate:PriceOverride.
  | 'approve'
  // ODD move-sale T2 (doc 79 §8): move:Sale, move a paid sale to another branch. New on the existing
  // `Sale` subject; never implied by create/read/update/delete.
  | 'move'
  | 'manage'
export type AppSubject =
  | 'Product'
  | 'ProcurementSupplier'
  | 'ProcurementPurchaseOrder'
  | 'ProcurementOrderConfirmation'
  | 'ProcurementOrderCancellation'
  // Handoff 69 §6 (purchase receiving): separate grants, none implied by another.
  | 'ProcurementOrderClosure'
  | 'ProcurementGoodsReceipt'
  | 'ProcurementGoodsReceiptReversal'
  | 'ProcurementReceivingSettings'
  // Handoff 71 §7: branch transfers (read/create/send/receive/cancel/resolve) and their settings (read/update).
  | 'BranchTransfer'
  | 'BranchTransferSettings'
  | 'Order'
  | 'User'
  | 'Role'
  | 'Promotion'
  | 'Customer'
  | 'Sale'
  | 'Quotation'
  | 'TenantMembership'
  | 'Employee'
  | 'EmployeeSalary'
  | 'EmployeeDocument'
  | 'EmployeeTimeOff'
  | 'EmployeeTimeOffMedical'
  | 'EmployeeEmergencyContact'
  | 'NotificationConfig'
  | 'TenantCatalogSettings'
  | 'GlobalPriceList'
  // sdd payment-details-admin S1 — REQ-AUTH-001: 'PaymentDetail' joins the
  // AppSubject union before 'all'. Registering the subject in the union is
  // the single act that unlocks permission parsing + route guards + menu/button
  // gating for the Datos bancarios admin.
  | 'PaymentDetail'
  // sdd custom-payment-methods S1 — REQ-PM-006: 'PaymentMethod' joins the
  // AppSubject union before 'all'. Mirror of the PaymentDetail registration
  // (same silent-drop risk if dropped: parsePermissionCode returns null and
  // the ability never updates, the sidebar/route stays hidden). The pin-tests
  // in ability.test.ts (sdd custom-payment-methods S1) assert all four CRUD
  // codes grant the action and a malformed sibling does not revoke the
  // well-formed grant.
  | 'PaymentMethod'
  // sdd delivery-routes S1a — REQ-AUTH-DR-001: 'DeliveryRoute' joins the
  // AppSubject union before 'all'. Mirrors the PaymentDetail/PaymentMethod
  // pattern (silent-drop risk if dropped: parsePermissionCode returns null,
  // the sidebar/route stays hidden). The pin-tests in ability.test.ts (sdd
  // delivery-routes S1a) assert all four CRUD codes grant and the
  // AppSubject union is locked-step.
  | 'DeliveryRoute'
  // ODD branch-sales-summary A1: 'Analytics' joins the AppSubject union before
  // 'all'. Backend endpoint GET /analytics/sales/summary requires the exact
  // permission `read:Analytics`; registering the subject in the union is half of
  // the single act that unlocks permission parsing + route guards + navigation
  // gating (the runtime half is APP_SUBJECTS in authorization/ability.ts).
  // Silent-drop risk if dropped: parsePermissionCode returns null, the ability
  // never updates, and the analytics entry/route stay hidden — hence the
  // explicit no-silent-drop pin-tests in ability.test.ts.
  | 'Analytics'
  // ODD dashboard-operational-insights OI-5B1: 'SaleRefund' joins the AppSubject
  // union before 'all'. Backend endpoint GET /sales/refunds/pending requires the
  // exact permission `read:SaleRefund`; registering the subject here is half of
  // the single act that unlocks permission parsing + ability grants (the runtime
  // half is APP_SUBJECTS in authorization/ability.ts). Silent-drop risk if
  // dropped: parsePermissionCode returns null, the ability never updates, and the
  // pending-refund module silently disappears — hence the explicit
  // no-silent-drop pin-tests in ability.test.ts.
  | 'SaleRefund'
  // ODD human-decisions-restock-inbox HD1: 'HumanDecision' joins the AppSubject
  // union before 'all'. The inbox is guarded by the exact permissions
  // `read:HumanDecision` (consult pending human-intervention decisions) and
  // `update:HumanDecision` (register an authorized response). Registering the
  // subject here is half of the single act that unlocks permission parsing +
  // route guards + navigation gating (the runtime half is APP_SUBJECTS in
  // authorization/ability.ts). Silent-drop risk if dropped: parsePermissionCode
  // returns null, the ability never updates, and the inbox silently disappears
  // — hence the explicit no-silent-drop pin-tests in ability.test.ts.
  | 'HumanDecision'
  // ODD inventory-journal-o1 T1: 'InventoryJournal' (read: stock and kardex) and
  // 'InventoryAdjustment' (create: adjust stock) join the AppSubject union before
  // 'all'. Granular and never inherited from Product/Sale; the runtime half is
  // APP_SUBJECTS in authorization/ability.ts.
  | 'InventoryJournal'
  | 'InventoryAdjustment'
  | 'CashRegister'
  | 'CashSession'
  | 'CashSessionAudit'
  | 'CashCount'
  | 'CashIn'
  | 'CashOut'
  | 'CashVerification'
  | 'CashHandover'
  | 'CashClosing'
  // ODD shipping-settings T1: delivery zones (plus `validate` for the chatbot
  // zone validations) and the shipping settings (boxes, origin, opening hours).
  // The runtime half is APP_SUBJECTS in authorization/ability.ts.
  | 'DeliveryZone'
  | 'ShippingSettings'
  // ODD chatbot-requests-inbox T1 (S1): the chatbot request subjects, verbatim from
  // houndfe-backend docs/chatbot-requests-permissions.md. They use read/update
  // only; `manage` is never seeded on them (only `manage:all` implies them).
  // ReceiptEvidence (read/update/manage) was silently dropped before.
  | 'ChatbotRequest'
  | 'ChatbotRequestAssignment'
  | 'ChatbotConversation'
  | 'ChatbotEscalation'
  | 'CustomerPhone'
  | 'ChatbotSettings'
  | 'ChatbotSettingsAllBranches'
  | 'ReceiptEvidence'
  // ODD restock-backorder T1 (S2): «Pedidos por reposición» (read; update = cancel). The runtime
  // half is APP_SUBJECTS in authorization/ability.ts.
  | 'Backorder'
  // ODD pos-orders-shipping T2 (S5): carrier labels (read/create/delete/manage:Shipment) and the
  // manager-only shipping charge adjustment (update:ShippingCharge). The runtime half is
  // APP_SUBJECTS in authorization/ability.ts.
  | 'Shipment'
  | 'ShippingCharge'
  // ODD shipping-support-policy T2 (S6): configurable shipping support policy (read/manage:ShippingSupport).
  | 'ShippingSupport'
  // ODD pos-sale-ux-redesign T4h1 (handoff 44 §1): POS settings (read/update:PosSettings) and the
  // manager approval of manual prices/discounts with a personal PIN (validate:PriceOverride).
  // The runtime half is APP_SUBJECTS in authorization/ability.ts.
  | 'PosSettings'
  | 'PriceOverride'
  // reserved-stock T2 (handoff 70 §8.2): approve:ReservedStockOverride. Runtime half in ability.ts.
  | 'ReservedStockOverride'
  // bot-cancellations-refunds T0 (handoff 74 §10): approve:SaleCancellation (CANCELLATION requests),
  // read:RefundBankDetails (full CLABE), update:RefundDeduction (edit expected deductions),
  // read/update:CustomerStoreCredit (movements, adjustments, payouts). Runtime half in ability.ts.
  | 'SaleCancellation'
  | 'RefundBankDetails'
  | 'RefundDeduction'
  | 'CustomerStoreCredit'
  // customer-credit T1 (handoff 72 §8): read/update:CustomerCredit (the customer's credit block and
  // its fields) and approve:CreditLimitOverride (manager PIN over the limit or with overdue debt).
  // Runtime half in ability.ts.
  | 'CustomerCredit'
  | 'CreditLimitOverride'
  // Product cost, margin and gain (backend handoff 50 §11, D3); only Manager by default.
  | 'ProductCost'
  // ODD pos-sale-ux-redesign T4i (handoff 44 §6.1): removing / re-applying an automatic promotion
  // on a sale draft (delete:SalePromotion). The runtime half is APP_SUBJECTS in authorization/ability.ts.
  | 'SalePromotion'
  // ODD owner-decisions-permissions T6 (handoff 59 §1 row 7): read:SaleComment gates the
  // comments of the sale detail timeline. The runtime half is APP_SUBJECTS in ability.ts.
  | 'SaleComment'
  // ODD owner-decisions-permissions T6 (handoff 63 §2): driver cash custody.
  // create:DriverCashHandover = hand over my cash; update = receive it into my open till;
  // read:DriverCashCustody = see who holds route cash. The runtime half is APP_SUBJECTS.
  | 'DriverCashHandover'
  | 'DriverCashCustody'
  // ODD barcode-assignment (handoff 65 §1-§2): update:ProductBarcode «Asignar códigos de barras» opens
  // only the barcode endpoints (with read:Product). Not implied by manage:Product. The runtime half is
  // APP_SUBJECTS in authorization/ability.ts.
  | 'ProductBarcode'
  // linked-customers T3a (handoff 76 §8, §9.4, §9.8): the business money switch (update), the
  // inter-branch balances report (read) and recording a settlement (create). Runtime half in ability.ts.
  | 'LinkedCustomerMoneySettings'
  | 'InterBranchBalance'
  | 'InterBranchSettlement'
  | 'all'

interface EffectivePermission {
  subject: AppSubject
  action: AppAction
}

export interface UserPermissionsResponse {
  permissions: EffectivePermission[]
  permissionCodes: string[]
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
}

export interface AuthLoginRequest {
  email: string
  password: string
}

export interface LoginOtpChallenge {
  requiresOtp: true
  challengeId: string
  expiresIn: number
  resendAfter: number
}

export interface VerifyLoginOtpRequest {
  challengeId: string
  code: string
}

interface LoginSuccessResponse extends AuthTokens {
  requiresTenantSelection: false
  user: AuthUser
  tenants: TenantSummary[]
}

interface LoginTenantSelectionResponse {
  requiresTenantSelection: true
  user: AuthUser
  tenants: TenantSummary[]
  tempToken: string
  expiresIn: number
}

export type LoginResponse = LoginSuccessResponse | LoginTenantSelectionResponse

export interface SelectTenantRequest {
  tempToken: string
  tenantId: string
}

export interface SelectTenantResponse {
  user: AuthUser
  accessToken: string
  refreshToken: string
}

export interface SwitchTenantRequest {
  tenantId: string | null
}

export interface SwitchTenantResponse {
  accessToken: string
  refreshToken: string
}
