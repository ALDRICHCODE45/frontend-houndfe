import { AbilityBuilder, createMongoAbility, type MongoAbility } from '@casl/ability'
import type { AppAction, AppSubject } from '../interfaces/auth.types'

export type AppAbility = MongoAbility<[AppAction, AppSubject]>

const APP_ACTIONS: AppAction[] = [
  'create',
  'read',
  'update',
  'delete',
  'batch_delete',
  'validate',
  // ODD owner-decisions-permissions T6 (handoff 59): start:DeliveryRoute would drop silently without it.
  'start',
  // Handoff 71 §7: send/receive/cancel/resolve:BranchTransfer would drop silently without them.
  'send',
  'receive',
  'cancel',
  'resolve',
  // reserved-stock T2 (handoff 70 §8.2): approve:ReservedStockOverride would drop silently without it.
  'approve',
  // ODD move-sale T2 (doc 79 §8): move:Sale would drop silently without it.
  'move',
  'manage',
]
const APP_SUBJECTS: AppSubject[] = [
  'Product',
  'ProcurementSupplier',
  'ProcurementPurchaseOrder',
  'ProcurementOrderConfirmation',
  'ProcurementOrderCancellation',
  'ProcurementOrderClosure',
  'ProcurementGoodsReceipt',
  'ProcurementGoodsReceiptReversal',
  'ProcurementReceivingSettings',
  // Handoff 71 §7: without these entries every transfer grant drops silently.
  'BranchTransfer',
  'BranchTransferSettings',
  'Order',
  'User',
  'Role',
  'Promotion',
  'Customer',
  'Sale',
  'Quotation',
  'TenantMembership',
  'Employee',
  'EmployeeSalary',
  'EmployeeDocument',
  'EmployeeTimeOff',
  'EmployeeTimeOffMedical',
  'EmployeeEmergencyContact',
  'NotificationConfig',
  'TenantCatalogSettings',
  'GlobalPriceList',
  // sdd payment-details-admin S1 — REQ-AUTH-002: 'PaymentDetail' joins the
  // APP_SUBJECTS runtime registry (before 'all'). Without this entry the
  // parsePermissionCode path returns null for create/read/update/delete
  // and the ability silently drops — hence the explicit no-silent-drop test.
  'PaymentDetail',
  // sdd custom-payment-methods S1 — REQ-PM-006: 'PaymentMethod' joins the
  // APP_SUBJECTS runtime registry (before 'all'). Without this entry the
  // parsePermissionCode path returns null for create/read/update/delete and
  // the ability silently drops — hence the explicit no-silent-drop test.
  'PaymentMethod',
  // sdd delivery-routes S1a — REQ-AUTH-DR-002: 'DeliveryRoute' joins the
  // APP_SUBJECTS runtime registry (before 'all'). Without this entry the
  // parsePermissionCode path returns null for the four CRUD codes and
  // the ability silently drops — hence the explicit no-silent-drop test
  // in ability.test.ts (sdd delivery-routes S1a).
  'DeliveryRoute',
  // ODD branch-sales-summary A1: 'Analytics' joins the APP_SUBJECTS runtime
  // registry (before 'all'). Without this entry parsePermissionCode returns null
  // for every analytics code (`read:Analytics` included) and the ability
  // silently drops — the sidebar entry and the route guard would stay closed.
  // The pin-tests in ability.test.ts assert the grant AND that a malformed
  // sibling permission cannot revoke or drop the well-formed rule.
  'Analytics',
  // ODD dashboard-operational-insights OI-5B1: 'SaleRefund' joins the APP_SUBJECTS
  // runtime registry (before 'all'). Without this entry parsePermissionCode returns
  // null for every refund code (`read:SaleRefund` included) and the ability
  // silently drops — the permission-gated pending-refund module would never fetch.
  // The pin-tests in ability.test.ts assert the grant AND that malformed sibling
  // permissions cannot revoke or drop the well-formed rule.
  'SaleRefund',
  // ODD human-decisions-restock-inbox HD1: 'HumanDecision' joins the APP_SUBJECTS
  // runtime registry (before 'all'). Without this entry parsePermissionCode returns
  // null for `read:HumanDecision` / `update:HumanDecision` and the ability silently
  // drops — the inbox route and its navigation entry would never open. The pin-tests
  // in ability.test.ts assert both grants AND that malformed sibling permissions
  // cannot drop the well-formed rule.
  'HumanDecision',
  // ODD inventory-journal-o1 T1: the two inventory subjects join the runtime
  // registry (before 'all'). `read:InventoryJournal` covers stock and kardex;
  // `create:InventoryAdjustment` covers adjusting and still needs the read grant.
  // Without these entries parsePermissionCode returns null and both grants drop
  // silently, hiding the Inventario panel. No other subject inherits them.
  'InventoryJournal',
  'InventoryAdjustment',
  'CashRegister',
  'CashSession',
  'CashSessionAudit',
  'CashCount',
  'CashIn',
  'CashOut',
  'CashVerification',
  'CashHandover',
  'CashClosing',
  // ODD shipping-settings T1: without these entries parsePermissionCode returns
  // null and the zone, validation and shipping settings grants drop silently.
  'DeliveryZone',
  'ShippingSettings',
  // ODD chatbot-requests-inbox T1: without these entries parsePermissionCode
  // returns null and the chatbot request and receipt evidence grants drop silently.
  'ChatbotRequest',
  'ChatbotRequestAssignment',
  'ChatbotConversation',
  'ChatbotEscalation',
  'CustomerPhone',
  'ChatbotSettings',
  'ChatbotSettingsAllBranches',
  'ReceiptEvidence',
  // ODD restock-backorder T1 (S2): without this entry parsePermissionCode returns null and the
  // read/update:Backorder grants drop silently — the route and menu entry would never open.
  'Backorder',
  // ODD pos-orders-shipping T2 (S5): without these entries parsePermissionCode returns null and
  // read/create/delete/manage:Shipment and update:ShippingCharge drop silently — the «Proveedores»
  // tab and the colonia picker would never open.
  'Shipment',
  'ShippingCharge',
  // ODD shipping-support-policy T2 (S6): without this entry parsePermissionCode returns null and
  // read/manage:ShippingSupport drop silently — the «Apoyo de envío» tab would never open.
  'ShippingSupport',
  // ODD pos-sale-ux-redesign T4h1 (handoff 44 §1): without these entries read/update:PosSettings and
  // validate:PriceOverride drop silently — «Punto de venta» and the manager PIN would never open.
  'PosSettings',
  'PriceOverride',
  // reserved-stock T2 (handoff 70 §8.2): selling stock held by deferred sales with a manager PIN.
  'ReservedStockOverride',
  // bot-cancellations-refunds T0 (handoff 74 §10): without them these codes drop silently.
  'SaleCancellation',
  'RefundBankDetails',
  'RefundDeduction',
  'CustomerStoreCredit',
  // customer-credit T1 (handoff 72 §8): without them the credit codes drop silently.
  'CustomerCredit',
  'CreditLimitOverride',
  'ProductCost',
  // ODD pos-sale-ux-redesign T4i (handoff 44 §6.1): without it delete:SalePromotion drops silently and
  // nobody could remove an automatic promotion from a sale.
  'SalePromotion',
  // ODD owner-decisions-permissions T6 (handoffs 59 row 7 and 63 §2): without these entries
  // read:SaleComment and the driver cash grants drop silently.
  'SaleComment',
  'DriverCashHandover',
  'DriverCashCustody',
  // ODD barcode-assignment (handoff 65 §2): without this entry update:ProductBarcode drops silently and
  // «Asignar a un producto» / «Cargar códigos de barras» would never open for a Cajero.
  'ProductBarcode',
  // linked-customers T3a (handoff 76 §8): without these entries the phase-5 money keys drop silently
  // and the business switch, «Cuentas entre sucursales» and «Registrar liquidación» never open.
  'LinkedCustomerMoneySettings',
  'InterBranchBalance',
  'InterBranchSettlement',
  'all',
]

export const ability = createMongoAbility<[AppAction, AppSubject]>([])

function isAppAction(value: string): value is AppAction {
  return APP_ACTIONS.includes(value as AppAction)
}

function isAppSubject(value: string): value is AppSubject {
  return APP_SUBJECTS.includes(value as AppSubject)
}

// WU1 TDD: parse remains pure after registry and copy registration.
function parsePermissionCode(code: string): [AppAction, AppSubject] | null {
  const [actionRaw, subjectRaw, ...rest] = code.split(':')
  if (!actionRaw || !subjectRaw || rest.length > 0) return null
  if (!isAppAction(actionRaw) || !isAppSubject(subjectRaw)) return null
  return [actionRaw, subjectRaw]
}

export function updateAbilityFromPermissionCodes(permissionCodes: string[]) {
  const { can, rules } = new AbilityBuilder<AppAbility>(createMongoAbility)
  const uniqueCodes = Array.from(new Set(permissionCodes))

  uniqueCodes.forEach((code) => {
    const parsed = parsePermissionCode(code)
    if (!parsed) return

    const [action, subject] = parsed
    can(action, subject)
  })

  ability.update(rules)
}

export function resetAbility() {
  ability.update([])
}
