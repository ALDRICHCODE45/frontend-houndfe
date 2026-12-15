import { readMembershipMoved, reportMembershipMoved } from '@/features/auth/services/membership-moved'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import type { AppAction, AppSubject } from '@/features/auth/interfaces/auth.types'
import { defineComponent } from 'vue'
import { createRouter, createWebHistory, START_LOCATION, type RouteLocationNormalized, type RouteMeta } from 'vue-router'
import { browserRouterErrorDeps, handleRouterError } from './chunkErrorRecovery'
import {
  isRememberableLandingLocation,
  resolveLandingDestination,
  resolveRememberedLandingPath,
  ROOT_PATH,
  ROOT_ROUTE_NAME,
  type LandingRouteFacts,
  type LandingRouteMeta,
} from '@/app/navigation/navigation.landing'
import { buildCanAccess, type CanAccess } from '@/app/navigation/navigation.access'
import { ensureServerAccess, serverAccessScopeOf } from '@/app/navigation/navigation.serverAccess'
import {
  clearRememberedLanding,
  readRememberedLanding,
  writeRememberedLanding,
} from '@/app/navigation/navigation.memory'

import {
  FORGOT_PASSWORD_ROUTE_NAME,
  RESET_PASSWORD_ROUTE_NAME,
  captureResetTokenFromRoute,
} from '@/features/auth/password/utils/resetToken'
import { canReadEditorial } from '@/features/POS/products/authorization/editorial-access'
import { canAssignBarcodes } from '@/features/POS/products/authorization/barcode-assign-access'
import { ORDERS_PATH, ORDERS_ROUTE_NAME } from '@/features/shipping/orders/constants'

type RoutePermission = [AppAction, AppSubject]
/** «Any of» route permission (ODD shipping-support-policy T5, S6): entry with ANY listed tuple. */
type RoutePermissionAnyOf = RoutePermission[]

// Resolver-only root route: the global guard always redirects it (replace) to
// the remembered destination or the permission-aware default. It renders
// nothing, so a redirect can never flash the NotFound view while auth state is
// still hydrating.
const RootRedirectView = defineComponent({
  name: 'RootRedirectView',
  render: () => null,
})

const LoginView = () => import('@/features/auth/login/views/LoginView.vue')
// D23 public password recovery (handoff 51 §2–§3).
const ForgotPasswordView = () => import('@/features/auth/password/views/ForgotPasswordView.vue')
const ResetPasswordView = () => import('@/features/auth/password/views/ResetPasswordView.vue')
const TenantSelectionView = () =>
  import('@/features/auth/tenant-selection/views/TenantSelectionView.vue')
const ProductsView = () => import('@/features/POS/products/views/ProductsView.vue')
const ProductDetailView = () => import('@/features/POS/products/views/ProductDetailView.vue')
const CustomersView = () => import('@/features/POS/customers/views/CustomersView.vue')
const CustomerDetailView = () =>
  import('@/features/POS/customers/views/CustomerDetailView.vue')
// ─── Cash register / Caja (cash-register-ui T2–T4, S1 subset) ────────────────
// Single "Caja" route guarded by read:CashRegister: registers, session opening,
// manual movements, blind freeze/count, append-only notes, independent
// verification, recipient custody discovery, explicit FLOAT and drawer release.
// Out of scope here: sales binding, refunds, closing/PDF.
const CashRegisterView = () => import('@/features/POS/cash-register/views/CashRegisterView.vue')
const CashReceptionView = () => import('@/features/POS/cash-register/views/CashReceptionView.vue')
const SalesView = () => import('@/features/POS/sales/views/SalesView.vue')
const SalesListView = () => import('@/features/POS/sales/views/SalesListView.vue')
const SaleDetailView = () => import('@/features/POS/sales/views/SaleDetailView.vue')
// «Pedidos» (ODD pos-orders-shipping T4b, S11): orders delivered later, guarded by read:Sale. Its own
// path (not under /pos/ventas), so the Ventas item does not light up for it.
const OrdersListView = () => import('@/features/shipping/orders/views/OrdersListView.vue')
// T19: pending refunds and their devoluciones (handoff 06). Its own path, so the Ventas
// item does not light up and `/pos/ventas/:id` never captures it.
const PendingRefundsView = () => import('@/features/POS/refunds/views/PendingRefundsView.vue')
// «Pedidos por reposición» (ODD restock-backorder T1): the staff view of the restock queue.
const BackordersListView = () => import('@/features/POS/backorders/views/BackordersListView.vue')
const BackorderDetailView = () => import('@/features/POS/backorders/views/BackorderDetailView.vue')
// Chatbot request inbox (T2.U1): list at /chatbot/solicitudes, detail as the email deep link.
const ChatbotRequestsView = () => import('@/features/chatbot/requests/views/ChatbotRequestsView.vue')
const ChatbotRequestDetailView = () =>
  import('@/features/chatbot/requests/views/ChatbotRequestDetailView.vue')
// «Mi perfil» (chatbot-requests-inbox T3.N2): for every authenticated user, no permission.
const ProfileView = () => import('@/features/profile/views/ProfileView.vue')
const PromotionsView = () => import('@/features/POS/promotions/views/PromotionsView.vue')
const PromotionDetailView = () => import('@/features/POS/promotions/views/PromotionDetailView.vue')
// ─── Quotations module (sdd-quotations-crud S1, REQ-QTN-001) ──────────────────
//
// Three lazy routes, mirroring the sales convention:
//   - list  /pos/cotizaciones       → QuotationsListView  (read:Quotation)
//   - new   /pos/cotizaciones/nueva → QuotationDetailView (read:Quotation — the
//                                        view itself fires createDraft() on
//                                        mount in S4 and redirects to /:id)
//   - id    /pos/cotizaciones/:id   → QuotationDetailView (read:Quotation)
const QuotationsListView = () => import('@/features/POS/quotations/views/QuotationsListView.vue')
const QuotationDetailView = () => import('@/features/POS/quotations/views/QuotationDetailView.vue')
const AdminUsersView = () => import('@/features/admin/users/views/AdminUsersView.vue')
const AdminRolesView = () => import('@/features/admin/roles/views/AdminRolesView.vue')
// ─── Employees module (WU-02, WU-06A, WU-12B) ───────────────────────────────
const EmployeesListView = () => import('@/features/admin/employees/views/EmployeesListView.vue')
const EmployeeDetailView = () => import('@/features/admin/employees/views/EmployeeDetailView.vue')
const ExpiringDocumentsView = () =>
  import('@/features/admin/employees/views/ExpiringDocumentsView.vue')
const PendingApprovalsView = () =>
  import('@/features/admin/employees/views/PendingApprovalsView.vue')
const AdminTenantsView = () => import('@/features/admin/tenants/views/AdminTenantsView.vue')
const AdminTenantMembersView = () =>
  import('@/features/admin/tenants/memberships/views/AdminTenantMembersView.vue')
// sdd payment-details-admin S3 (REQ-PD-007) — route guarded by
// `read:PaymentDetail`. The view is lazy-loaded once the navigation entry
// fires; S3 ships the read-only list, S4 adds the inline mutations + banner.
const AdminPaymentDetailsView = () =>
  import('@/features/admin/payment-details/views/AdminPaymentDetailsView.vue')
// sdd custom-payment-methods S2B (REQ-PM-006) — route guarded by
// `read:PaymentMethod`. Mirrors the PaymentDetails pattern: lazy-loaded on
// navigation; the view is read-only at this slice (S2B) and gains the
// mutation lifecycle + slideover in S3B.
const AdminPaymentMethodsView = () =>
  import('@/features/admin/payment-methods/views/AdminPaymentMethodsView.vue')
// sdd delivery-routes S4c (REQ-DRM-001..007) — manager list view. The detail
// route's lazy const (DeliveryRouteDetailView) ships in S6a; `pnpm build` no
// longer fails on the detail route.
const DeliveryRoutesListView = () =>
  import('@/features/delivery-routes/views/DeliveryRoutesListView.vue')
// sdd delivery-routes S6a — manager-branch detail view (driver branch is a
// placeholder until S6b; the placeholder returns null in the view body).
const DeliveryRouteDetailView = () =>
  import('@/features/delivery-routes/views/DeliveryRouteDetailView.vue')
const CatalogView = () => import('@/features/catalog/views/CatalogView.vue')
const CatalogProductView = () => import('@/features/catalog/views/CatalogProductView.vue')
// ─── Notification config (WU-11) ──────────────────────────────────────────
const NotificationConfigView = () =>
  import('@/features/system/notifications/views/NotificationConfigView.vue')
// ─── Online catalog backoffice (WU3A, REQ-3/REQ-4) ───────────────────────
// Tenant-scoped Sistema route guarded by read:TenantCatalogSettings;
// no skipTenantCheck / requiresSuperAdmin. Read-only at WU3A; WU3B
// layers the editable form + confirmation modal on the same route.
const TenantCatalogSettingsView = () =>
  import('@/features/system/catalog-settings/views/TenantCatalogSettingsView.vue')
// ─── Chatbot settings (ODD chatbot-requests-inbox T5.S) ──────────────────
// Tenant-scoped Sistema route guarded by read:ChatbotSettings; editing and «Aplicar a todas»
// are gated inside the view (update:ChatbotSettings, update:ChatbotSettingsAllBranches).
const ChatbotSettingsView = () =>
  import('@/features/system/chatbot-settings/views/ChatbotSettingsView.vue')
// ─── POS settings (ODD pos-sale-ux-redesign T4h1, handoff 44 §2) ───────────
// Tenant-scoped Sistema route guarded by read:PosSettings; editing is gated inside the view
// (update:PosSettings).
const PosSettingsView = () => import('@/features/system/pos-settings/views/PosSettingsView.vue')
// ─── Shipping settings (ODD shipping-settings T1, S2) ─────────────────────
// Envíos keeps its tab in the query (?tab=zonas|cajas|origen|horario); the
// zone validations queue has its own entry, guarded by validate:DeliveryZone.
const ShippingSettingsView = () =>
  import('@/features/shipping/shipping-settings/views/ShippingSettingsView.vue')
const ZoneValidationsView = () =>
  import('@/features/shipping/delivery-zones/views/ZoneValidationsView.vue')
// ─── Branch sales summary (ODD branch-sales-summary A3d) ─────────────────
// Analytics route guarded by read:Analytics; no skipTenantCheck /
// requiresSuperAdmin. The view is lazy-loaded on navigation.
const BranchSalesSummaryView = () => import('@/features/analytics/views/BranchSalesSummaryView.vue')
const ForbiddenView = () => import('@/features/errors/views/ForbiddenView.vue')
const NotFoundView = () => import('@/features/errors/views/NotFoundView.vue')

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    // ODD root-last-route: explicit named root route. It is not public and not
    // a tenant-skip route, so the global guard resolves it only after auth
    // hydration, user, tenant and permission readiness.
    {
      path: ROOT_PATH,
      name: ROOT_ROUTE_NAME,
      component: RootRedirectView,
      meta: { layout: 'auth' },
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { layout: 'auth', public: true },
    },
    // D23: both open without a session. The reset token is stripped by the global guard.
    {
      path: '/forgot-password',
      name: FORGOT_PASSWORD_ROUTE_NAME,
      component: ForgotPasswordView,
      meta: { layout: 'auth', public: true },
    },
    {
      path: '/reset-password',
      name: RESET_PASSWORD_ROUTE_NAME,
      component: ResetPasswordView,
      meta: { layout: 'auth', public: true },
    },
    {
      path: '/select-tenant',
      name: 'select-tenant',
      component: TenantSelectionView,
      meta: { layout: 'auth', requiresAuth: true, skipTenantCheck: true },
    },
    // ODD dashboard-analytics D1: the "/" route was removed entirely; it is
    // neither an application route nor an alias for /dashboard. Direct
    // navigation to "/" now falls through to the catch-all NotFoundView.
    {
      path: '/pos/products',
      name: 'pos-products',
      component: ProductsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'Product'] as RoutePermission,
      },
    },
    {
      path: '/pos/products/new',
      name: 'pos-product-create',
      component: ProductDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['create', 'Product'] as RoutePermission,
      },
    },
    // ODD barcode-assignment T3 (S3, S4): «Cargar códigos de barras». read:Product AND
    // (update:ProductBarcode OR update:Product): the tuple covers read, `barcodeAssign` the rest.
    {
      path: '/pos/products/barcodes',
      name: 'pos-product-barcodes',
      component: () => import('@/features/POS/products/views/ProductBarcodeQueueView.vue'),
      meta: {
        layout: 'dashboard',
        permission: ['read', 'Product'] as RoutePermission,
        barcodeAssign: true,
      },
    },
    // linked-products T5 (S5; handoff 75 §6.1): «Vincular con otras sucursales». read:Product like the
    // list; each branch authorizes linking (update:Product) itself and the results say where it cannot.
    {
      path: '/pos/products/vincular',
      name: 'pos-product-links',
      component: () => import('@/features/POS/products/views/ProductLinkSuggestionsView.vue'),
      meta: {
        layout: 'dashboard',
        permission: ['read', 'Product'] as RoutePermission,
      },
    },
    {
      path: '/pos/products/:id',
      name: 'pos-product-detail',
      component: ProductDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['read', 'Product'] as RoutePermission,
      },
    },
    {
      path: '/pos/products/:id/editorial',
      name: 'pos-product-editorial',
      component: () => import('@/features/POS/products/views/ProductEditorialView.vue'),
      meta: { layout: 'dashboard', editorialRead: true },
    },
    {
      path: '/pos/customers',
      name: 'pos-customers',
      component: CustomersView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'Customer'] as RoutePermission,
      },
    },
    // linked-customers T4 (board 06; handoff 76 §5.4): «Posibles duplicados» under Clientes. read:Customer
    // like the list (deciding needs update:Customer, the page says so); only for a user with more than
    // one branch (S1): a single-branch user goes back to the list.
    {
      path: '/pos/customers/duplicados',
      name: 'pos-customer-duplicates',
      component: () => import('@/features/POS/customers/views/CustomerDuplicatesView.vue'),
      meta: {
        layout: 'dashboard',
        permission: ['read', 'Customer'] as RoutePermission,
      },
      beforeEnter: () => ((useAuthStore().memberships?.length ?? 0) > 1 ? true : { name: 'pos-customers' }),
    },
    // customers-module T4 (S4): the customer page sits under the list (like products and sales), so
    // the shell breadcrumb and the sidebar keep «Clientes» active. The Spanish link of the spec
    // redirects to it with its query (`?tab=`). Sales data inside it also needs read:Sale.
    {
      path: '/pos/customers/:id',
      name: 'pos-customer-detail',
      component: CustomerDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['read', 'Customer'] as RoutePermission,
      },
    },
    {
      path: '/pos/clientes/:id',
      redirect: (to) => ({ name: 'pos-customer-detail', params: to.params, query: to.query }),
    },
    // ─── Cash register / Caja (cash-register-ui T2, S1 subset) ───────────────

    {
      path: '/pos/caja',
      name: 'pos-cash-register',
      component: CashRegisterView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'CashRegister'] as RoutePermission,
      },
    },
    {
      path: '/pos/caja/recepciones',
      name: 'pos-cash-reception',
      component: CashReceptionView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'CashHandover'] as RoutePermission,
      },
    },
    {
      path: '/pos/ventas',
      name: 'pos-sales-list',
      component: SalesListView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'Sale'] as RoutePermission,
      },
    },
    {
      path: '/pos/ventas/nueva',
      name: 'pos-sales',
      component: SalesView,
      meta: {
        layout: 'dashboard',
        // ROLES-06: the workspace opens a draft (POST /sales/drafts → create:Sale).
        permission: ['create', 'Sale'] as RoutePermission,
      },
    },
    {
      path: '/pos/ventas/:id',
      name: 'pos-sale-detail',
      component: SaleDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['read', 'Sale'] as RoutePermission,
      },
    },
    {
      path: ORDERS_PATH,
      name: ORDERS_ROUTE_NAME,
      component: OrdersListView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'Sale'] as RoutePermission,
      },
    },
    {
      path: '/pos/reembolsos',
      name: 'pos-refunds',
      component: PendingRefundsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'SaleRefund'] as RoutePermission,
      },
    },
    // linked-customers T3a (handoff 76 §9.8): «Cuentas entre sucursales», next to «Reembolsos pendientes»
    // (money owed that comes from sales). read:InterBranchBalance as answered by GET …/access in ANY
    // branch (L13-F1, `navigation.serverAccess.ts`); settling is decided by the server
    // (create:InterBranchSettlement in the debtor or the creditor branch).
    {
      path: '/pos/cuentas-entre-sucursales',
      name: 'pos-inter-branch-accounts',
      component: () => import('@/features/inter-branch/views/InterBranchAccountsView.vue'),
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'InterBranchBalance'] as RoutePermission,
      },
    },
    // ─── Pedidos por reposición (ODD restock-backorder T1, S1-S2) ─────────────
    // Both need read:Backorder; cancelling (update:Backorder) is gated inside the detail.
    {
      path: '/pos/pedidos-reposicion',
      name: 'pos-backorders',
      component: BackordersListView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'Backorder'] as RoutePermission,
      },
    },
    {
      path: '/pos/pedidos-reposicion/:id',
      name: 'pos-backorder-detail',
      component: BackorderDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['read', 'Backorder'] as RoutePermission,
      },
    },
    // ─── Chatbot request inbox (chatbot-requests-inbox T2.U1) ────────────────
    {
      path: '/chatbot/solicitudes',
      name: 'chatbot-requests',
      component: ChatbotRequestsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'ChatbotRequest'] as RoutePermission,
      },
    },
    {
      path: '/chatbot/solicitudes/:id',
      name: 'chatbot-request-detail',
      component: ChatbotRequestDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['read', 'ChatbotRequest'] as RoutePermission,
      },
    },
    // ─── Mi perfil (chatbot-requests-inbox T3.N2, S4) ────────────────────────
    // Account data and notification preferences of the signed-in person (handoff 13 §3: no CASL
    // permission). Deliberately without `permission` meta and without `rememberAsLanding`: it is
    // not a work area to land on. The user menu links to it by route name `profile`.
    {
      path: '/perfil',
      name: 'profile',
      component: ProfileView,
      meta: { layout: 'dashboard' },
    },
    // ─── Old pending human-decisions inbox (backlog-closeout T6, S5) ─────────
    // Owner chose to redirect it to Chatbot → Solicitudes: every new decision is also a chatbot
    // request and resolving it there syncs the old decision. The old screen had no query semantics,
    // so query and hash are dropped; the target keeps its own read:ChatbotRequest guard.
    {
      path: '/pos/decisiones-pendientes',
      redirect: () => ({ path: '/chatbot/solicitudes', query: {}, hash: '' }),
    },
    {
      path: '/pos/promociones',
      name: 'pos-promotions',
      component: PromotionsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'Promotion'] as RoutePermission,
      },
    },
    {
      path: '/pos/promociones/crear/:type',
      name: 'pos-promotion-create',
      component: PromotionDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['create', 'Promotion'] as RoutePermission,
      },
    },
    {
      path: '/pos/promociones/:id',
      name: 'pos-promotion-detail',
      component: PromotionDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['read', 'Promotion'] as RoutePermission,
      },
    },
    // ─── Quotations routes (sdd-quotations-crud S1, REQ-QTN-001) ───────────────
    {
      path: '/pos/cotizaciones',
      name: 'pos-quotations-list',
      component: QuotationsListView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'Quotation'] as RoutePermission,
      },
    },
    {
      path: '/pos/cotizaciones/nueva',
      name: 'pos-quotations-create',
      component: QuotationDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['create', 'Quotation'] as RoutePermission,
      },
    },
    {
      path: '/pos/cotizaciones/:id',
      name: 'pos-quotation-detail',
      component: QuotationDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['read', 'Quotation'] as RoutePermission,
      },
    },
    // ─── Employees routes (WU-02, WU-06A) ──────────────────────────────────────
    {
      path: '/admin/colaboradores',
      name: 'admin-employees-list',
      component: EmployeesListView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'Employee'] as RoutePermission,
      },
    },
    {
      path: '/admin/colaboradores/:id',
      name: 'admin-employee-detail',
      component: EmployeeDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['read', 'Employee'] as RoutePermission,
      },
    },
    // ─── Employees dashboard routes (WU-12B) ─────────────────────────────────
    {
      path: '/admin/colaboradores/documentos-vencer',
      name: 'admin-employees-expiring-documents',
      component: ExpiringDocumentsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'EmployeeDocument'] as RoutePermission,
      },
    },
    {
      path: '/admin/colaboradores/aprobaciones-pendientes',
      name: 'admin-employees-pending-approvals',
      component: PendingApprovalsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'EmployeeTimeOff'] as RoutePermission,
      },
    },
    {
      path: '/admin/users',
      name: 'admin-users',
      component: AdminUsersView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'User'] as RoutePermission,
      },
    },
    {
      path: '/admin/roles',
      name: 'admin-roles',
      component: AdminRolesView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'Role'] as RoutePermission,
      },
    },
    {
      path: '/admin/tenants',
      name: 'admin-tenants',
      component: AdminTenantsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        requiresAuth: true,
        skipTenantCheck: true,
        requiresSuperAdmin: true,
      },
    },
    {
      path: '/admin/tenants/:tenantId/members',
      name: 'admin-tenant-members',
      component: AdminTenantMembersView,
      meta: {
        layout: 'dashboard',
        requiresAuth: true,
        skipTenantCheck: true,
        requiresSuperAdmin: true,
      },
    },
    {
      path: '/procurement/purchase-orders',
      name: 'procurement-purchase-orders',
      component: () => import('@/features/procurement/purchase-orders/views/PurchaseOrderView.vue'),
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'ProcurementPurchaseOrder'] as RoutePermission,
      },
    },
    // Handoff 69 §8: receipts list (detail as ?recepcion=<id>) and the receiving form. The form takes an
    // optional ?orden=<id> to receive a purchase order; without it, it is a direct purchase.
    {
      path: '/procurement/receipts',
      name: 'procurement-receipts',
      component: () => import('@/features/procurement/receipts/views/ReceiptsView.vue'),
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'ProcurementGoodsReceipt'] as RoutePermission,
      },
    },
    {
      path: '/procurement/receipts/nueva',
      name: 'procurement-receipt-new',
      component: () => import('@/features/procurement/receipts/views/ReceiptCreateView.vue'),
      meta: {
        layout: 'dashboard',
        permission: ['create', 'ProcurementGoodsReceipt'] as RoutePermission,
      },
    },
    // Handoff 71 §11: transfers between branches. Tab (?vista), status (?estado), stuck filter (?atorados=1) and the
    // open transfer (?traspaso=<id> or «nuevo») live in the URL, so notifications and the kardex can link to them.
    {
      path: '/inventory/transfers',
      name: 'inventory-transfers',
      component: () => import('@/features/inventory-transfers/views/TransfersView.vue'),
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'BranchTransfer'] as RoutePermission,
      },
    },
    {
      path: '/procurement/suppliers',
      name: 'procurement-suppliers',
      component: () => import('@/features/procurement/suppliers/views/SupplierView.vue'),
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'ProcurementSupplier'] as RoutePermission,
      },
    },
    // ─── Payment-details admin (sdd payment-details-admin S3, REQ-PD-007) ────
    {
      path: '/admin/payment-details',
      name: 'admin-payment-details',
      component: AdminPaymentDetailsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'PaymentDetail'] as RoutePermission,
      },
    },
    // ─── Payment-methods admin (sdd custom-payment-methods S2B, REQ-PM-006) ──
    // Gated by `read:PaymentMethod` (CASL); mirrors PaymentDetails so the
    // route guard + nav entry stay symmetric. S3B adds the inline mutations
    // + slideover; S2B ships read-only.
    {
      path: '/admin/payment-methods',
      name: 'admin-payment-methods',
      component: AdminPaymentMethodsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'PaymentMethod'] as RoutePermission,
      },
    },
    // ─── Delivery-routes (sdd delivery-routes S1a, REQ-AUTH-DR-005) ─────
    // Two lazy routes on the same shared read guard. The view
    // discriminates manager vs driver internally — see design §9.2. Views
    // are not yet implemented (S4c / S6a). This slice is accepted to fail
    // `pnpm build` ONLY on the two missing route components.
    {
      path: '/pos/rutas-de-entrega',
      name: 'pos-delivery-routes-list',
      component: DeliveryRoutesListView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'DeliveryRoute'] as RoutePermission,
      },
    },
    {
      path: '/pos/rutas-de-entrega/:id',
      name: 'pos-delivery-route-detail',
      component: DeliveryRouteDetailView,
      meta: {
        layout: 'dashboard',
        permission: ['read', 'DeliveryRoute'] as RoutePermission,
      },
    },
    // ─── Notification config (WU-11) ──────────────────────────────────────────
    {
      path: '/sistema/configuracion/notificaciones',
      name: 'sistema-notification-config',
      component: NotificationConfigView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'NotificationConfig'] as RoutePermission,
      },
    },
    // ─── Online catalog backoffice (WU3A, REQ-4) ────────────────────────────
    {
      path: '/system/catalog-settings',
      name: 'system-catalog-settings',
      component: TenantCatalogSettingsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'TenantCatalogSettings'] as RoutePermission,
      },
    },
    // ─── Chatbot settings (ODD chatbot-requests-inbox T5.S) ──────────────────
    {
      path: '/sistema/atencion-chatbot',
      name: 'chatbot-settings',
      component: ChatbotSettingsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'ChatbotSettings'] as RoutePermission,
      },
    },
    // ─── POS settings (ODD pos-sale-ux-redesign T4h1) ─────────────────────────────
    {
      path: '/sistema/punto-de-venta',
      name: 'sistema-pos-settings',
      component: PosSettingsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'PosSettings'] as RoutePermission,
      },
    },
    // linked-customers T3a (handoff 76 §9.4): the business switch «Clientes vinculados: crédito y saldo a
    // favor». read:Customer (the GET's own rule); editing is gated inside the view by
    // update:LinkedCustomerMoneySettings. A single-branch user has no linked customers (S1): back to Clientes.
    {
      path: '/sistema/clientes-vinculados',
      name: 'sistema-linked-customers',
      component: () => import('@/features/system/linked-customers-settings/views/LinkedCustomerMoneySettingsView.vue'),
      meta: {
        layout: 'dashboard',
        permission: ['read', 'Customer'] as RoutePermission,
      },
      beforeEnter: () => ((useAuthStore().memberships?.length ?? 0) > 1 ? true : { name: 'pos-customers' }),
    },
    // ─── Shipping settings (ODD shipping-settings T1, S2) ────────────────────
    {
      path: '/sistema/envios',
      name: 'sistema-shipping',
      component: ShippingSettingsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        // Opens with the settings OR the shipping-support permissions (S6: permissions, never roles);
        // each tab inside the view keeps its own gate.
        permission: [
          ['read', 'ShippingSettings'],
          ['read', 'ShippingSupport'],
          ['manage', 'ShippingSupport'],
        ] as RoutePermissionAnyOf,
      },
    },
    {
      path: '/sistema/envios/validaciones',
      name: 'sistema-zone-validations',
      component: ZoneValidationsView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['validate', 'DeliveryZone'] as RoutePermission,
      },
    },
    // ─── Dashboard (ODD dashboard-analytics D1) ─────────────────────────────
    // Sole Dashboard/Analytics destination. Until D2 composes the visual
    // dashboard home, /dashboard renders the committed BranchSalesSummaryView
    // so the route already exposes real backend-backed content. The exact
    // read:Analytics gate repeats in nav and resolver.
    {
      path: '/dashboard',
      name: 'dashboard',
      component: BranchSalesSummaryView,
      meta: {
        layout: 'dashboard',
        rememberAsLanding: true,
        permission: ['read', 'Analytics'] as RoutePermission,
      },
    },
    // ─── Public catalog ─────────────────────────────────────────────────────────
    {
      path: '/catalogo/:branchSlug?',
      name: 'public-catalog',
      component: CatalogView,
      meta: { layout: 'catalog', public: true },
    },
    {
      // The path the backend share redirect uses for one product of a branch catalog.
      path: '/catalogo/:branchSlug/p/:productId',
      name: 'public-catalog-product',
      component: CatalogProductView,
      meta: { layout: 'catalog', public: true },
    },
    {
      path: '/403',
      name: 'forbidden',
      component: ForbiddenView,
      meta: { layout: 'auth', public: true },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: NotFoundView,
      meta: { layout: 'auth', public: true },
    },
  ],
})

/** Read the access/landing flags off vue-router's loosely typed metadata. */
function toLandingRouteMeta(meta: RouteMeta): LandingRouteMeta {
  return {
    permission: meta.permission as LandingRouteMeta['permission'],
    requiresSuperAdmin: meta.requiresSuperAdmin === true,
    public: meta.public === true,
    rememberAsLanding: meta.rememberAsLanding === true,
  }
}

/** Canonical facts for a candidate remembered path, or null when unmatched. */
function resolveLandingRouteFacts(path: string): LandingRouteFacts | null {
  const resolved = router.resolve(path)
  if (typeof resolved.name !== 'string' || resolved.matched.length === 0) return null

  return {
    canonicalPath: resolved.path,
    meta: toLandingRouteMeta(resolved.meta),
    dynamicParams: Object.keys(resolved.params),
  }
}

/**
 * Resolve the destination for a root visit: the remembered stable route for
 * this (user, tenant) scope when it is still eligible, else the permission-aware
 * default. An unusable record is invalidated instead of being left behind.
 */
function resolveRootLandingTarget(
  authStore: ReturnType<typeof useAuthStore>,
  canAccess: CanAccess,
): string {
  const scope = {
    userId: authStore.user?.id,
    tenantId: authStore.currentTenant?.id,
  }

  const memory = readRememberedLanding(scope)
  const remembered = resolveRememberedLandingPath(memory.path, resolveLandingRouteFacts, canAccess)
  if (remembered !== null) return remembered

  if (memory.hasRecord) clearRememberedLanding(scope)

  return resolveLandingDestination(canAccess)
}

/**
 * S7 (doc 80 §3.4): a 403 MEMBERSHIP_MOVED on a fresh load is handed to the «Te movieron a …»
 * notice (the same one http.ts opens; it shows once). True when it was that failure.
 */
function handOverMembershipMoved(error: unknown): boolean {
  const moved = readMembershipMoved(error)
  if (!moved) return false
  reportMembershipMoved(moved)
  return true
}

/** The session token the empty-permissions probe already ran for. */
let probedEmptyPermissionsFor: string | null = null

/**
 * S7 live (backend e358d02d): `/auth/me/permissions` answers 200 with no permission to a moved
 * person, and a reload with that stored list reads nothing else. An identity with no permission
 * at all (never a super admin) asks /auth/me once per session token; its 403 MEMBERSHIP_MOVED goes
 * to the notice. Any other answer changes nothing here.
 */
async function probeMovedWithoutPermissions(authStore: ReturnType<typeof useAuthStore>) {
  const token = authStore.accessToken
  if (!token || !authStore.permissionsLoaded || authStore.isSuperAdmin) return
  if (!Array.isArray(authStore.permissionCodes) || authStore.permissionCodes.length > 0) return
  if (probedEmptyPermissionsFor === token) return
  probedEmptyPermissionsFor = token
  try {
    await authStore.fetchMe()
  } catch (error) {
    handOverMembershipMoved(error)
  }
}

/**
 * S7 verify: where a navigation goes when its permissions read answered MEMBERSHIP_MOVED. The
 * protected page is never drawn behind «Te movieron a …»: an in-app navigation stays where it was;
 * the first one of a fresh load (nothing to stay on) lands on the neutral /403.
 */
export function movedNavigationResult(from: RouteLocationNormalized): '/403' | false {
  return from === START_LOCATION || from.matched.length === 0 ? '/403' : false
}

router.beforeEach(async (to, from) => {
  if (to.name === 'public-catalog' || to.name === 'public-catalog-product') return true

  // D23: the reset token leaves the URL (history replaced) before any session work, so no
  // later redirect, log or remembered path can carry it. It stays in memory for the view.
  const resetTokenRedirect = captureResetTokenFromRoute(to)
  if (resetTokenRedirect) return resetTokenRedirect

  const authStore = useAuthStore()

  if (!authStore.accessToken) {
    authStore.hydrateFromStorage()
  }

  if (authStore.accessToken && !authStore.user) {
    try {
      await authStore.fetchMe()
    } catch (error) {
      // S7 (doc 80 §3.4): moved to another branch — «Te movieron a …» switches the session.
      if (!handOverMembershipMoved(error)) authStore.clearSession()
    }
  }

  const isPublic = to.meta.public === true
  const skipTenantCheck = to.meta.skipTenantCheck === true
  const requiresTenantScopedContext = !isPublic && !skipTenantCheck

  // Allow /select-tenant when the user has a tempToken (multi-tenant login pending selection)
  const hasTenantSelectionToken = authStore.tempToken !== null
  if (
    !isPublic &&
    !authStore.isAuthenticated &&
    !(to.name === 'select-tenant' && hasTenantSelectionToken)
  ) {
    // ODD root-last-route: an unauthenticated root visit is not a deep link, so
    // it must not add a `redirect=/` query — login stays the plain entry point.
    if (to.name === ROOT_ROUTE_NAME) {
      return { path: '/login' }
    }

    return {
      path: '/login',
      query: { redirect: to.fullPath },
    }
  }

  const hasOperationalTenantContext = authStore.currentTenant !== null

  // Global mode is presentation eligibility only on the existing editorial route.
  // Initial login still selects a tenant; operational/root routes never use this exception.
  const hasGlobalEditorialContext = to.meta.editorialRead === true &&
    authStore.isSuperAdmin === true && authStore.authPhase === 'authenticated'

  if (authStore.isAuthenticated && requiresTenantScopedContext && !hasOperationalTenantContext && !hasGlobalEditorialContext) {
    return { name: 'select-tenant' }
  }

  if (authStore.isAuthenticated && !authStore.permissionsLoaded) {
    try {
      await authStore.fetchPermissions()
    } catch (error) {
      // S7: the notice takes over (it switches and reloads); the session is not ended here.
      if (handOverMembershipMoved(error)) return to.path === '/403' ? true : movedNavigationResult(from)
      authStore.clearSession()

      return {
        path: '/login',
        query: { redirect: to.fullPath },
      }
    }
  }

  await probeMovedWithoutPermissions(authStore)

  const canAccess = buildCanAccess(authStore)

  if (to.name === ROOT_ROUTE_NAME) {
    // ODD root-last-route: "/" resolves only after auth hydration, user, tenant
    // and permission readiness. Restore the remembered destination for this
    // (user, tenant) scope when it is still a stable opted-in route the
    // identity may enter; otherwise fall back to the permission-aware default.
    // Always replace, so root never grows the history stack.
    return { path: resolveRootLandingTarget(authStore, canAccess), replace: true }
  }

  if (to.path === '/login' && authStore.isAuthenticated) {
    // ODD dashboard-analytics D1: authenticated /login redirect now resolves
    // the first permitted application destination via the shared resolver
    // instead of hardcoding "/". Permissions are guaranteed loaded above.
    return resolveLandingDestination(canAccess)
  }

  if (to.meta.requiresSuperAdmin === true && !authStore.isSuperAdmin) {
    return '/403'
  }

  // Feature-local opt-in, only after the existing authentication/tenant hydration.
  // Editorial policy is independent of CASL/operational Product access.
  // A selected tenant remains authoritative even for a global administrator.
  if (to.meta.editorialRead === true &&
    (!authStore.isAuthenticated || authStore.authPhase !== 'authenticated' ||
      !authStore.user?.id || (!authStore.currentTenant?.id && authStore.isSuperAdmin !== true) || !authStore.permissionsLoaded ||
      !canReadEditorial(authStore.permissionCodes, authStore.isSuperAdmin))) {
    return '/403'
  }

  // ODD barcode-assignment S4: the assign gate is an AND of permissions, never a role.
  if (to.meta.barcodeAssign === true && !canAssignBarcodes((action, subject) => authStore.userCan(action, subject))) {
    return '/403'
  }

  // One tuple keeps its exact meaning; an array of tuples is «any of» (shared canAccess predicate).
  const requiredPermission = to.meta.permission as RoutePermission | RoutePermissionAnyOf | undefined
  // linked-customers L13-F1 (handoff 76 §9.8): a tuple the server answers for every branch (e.g.
  // read:InterBranchBalance → GET /inter-branch/store-credit/access) is waited for (bounded) so a
  // direct URL is decided by it; a failed answer keeps the session check.
  // S6: the answer is per user and branch; no user id or a single-branch user asks nothing.
  await ensureServerAccess(requiredPermission, serverAccessScopeOf(authStore))
  if (requiredPermission && !canAccess(requiredPermission)) {
    return '/403'
  }

  return true
})

router.afterEach((to, _from, failure) => {
  // A failed, aborted, cancelled or duplicated navigation never commits, so it
  // must never rewrite the remembered destination.
  if (failure) return

  // A guard-redirected navigation (root resolution, the authenticated /login
  // redirect, an error redirect) commits successfully with `redirectedFrom`
  // pointing at the location the user actually requested. Those are automatic
  // landings: they must never overwrite the stable section the user chose
  // directly. Only a direct, committed navigation may update memory.
  if (to.redirectedFrom) return

  const rememberable = isRememberableLandingLocation({
    path: to.path,
    name: typeof to.name === 'string' ? to.name : null,
    meta: toLandingRouteMeta(to.meta),
    dynamicParams: Object.keys(to.params),
  })
  if (!rememberable) return

  const authStore = useAuthStore()
  writeRememberedLanding(
    { userId: authStore.user?.id, tenantId: authStore.currentTenant?.id },
    to.path,
  )
})

// A failed lazy chunk used to drop navigations silently (sidebar stuck until reload).
router.onError((error, to) => {
  handleRouterError(error, to.fullPath, browserRouterErrorDeps())
})

export default router
