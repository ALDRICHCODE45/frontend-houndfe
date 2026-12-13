import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { ability, updateAbilityFromPermissionCodes, resetAbility } from '../ability'
import type { AppSubject } from '../../interfaces/auth.types'

describe('ability with Sale subject', () => {
  beforeEach(() => {
    resetAbility()
  })

  it('should parse read:Sale permission correctly', () => {
    updateAbilityFromPermissionCodes(['read:Sale'])

    expect(ability.can('read', 'Sale')).toBe(true)
    expect(ability.can('create', 'Sale')).toBe(false)
  })

  it('should parse create:Sale permission correctly', () => {
    updateAbilityFromPermissionCodes(['create:Sale'])

    expect(ability.can('create', 'Sale')).toBe(true)
    expect(ability.can('read', 'Sale')).toBe(false)
  })

  it('should parse multiple Sale permissions', () => {
    updateAbilityFromPermissionCodes(['read:Sale', 'update:Sale', 'delete:Sale'])

    expect(ability.can('read', 'Sale')).toBe(true)
    expect(ability.can('update', 'Sale')).toBe(true)
    expect(ability.can('delete', 'Sale')).toBe(true)
    expect(ability.can('create', 'Sale')).toBe(false)
  })

  it('should handle Sale alongside other subjects', () => {
    updateAbilityFromPermissionCodes(['read:Sale', 'read:Product', 'create:Customer'])

    expect(ability.can('read', 'Sale')).toBe(true)
    expect(ability.can('read', 'Product')).toBe(true)
    expect(ability.can('create', 'Customer')).toBe(true)
  })

  it('should reject invalid Sale permission format', () => {
    updateAbilityFromPermissionCodes(['read:Sale:extra', 'invalid'])

    expect(ability.can('read', 'Sale')).toBe(false)
  })

  it('should validate Sale is in AppSubject type union', () => {
    const subject: AppSubject = 'Sale'
    expect(subject).toBe('Sale')
  })

  it('should parse read:TenantMembership permission correctly', () => {
    updateAbilityFromPermissionCodes(['read:TenantMembership'])

    expect(ability.can('read', 'TenantMembership')).toBe(true)
    expect(ability.can('create', 'TenantMembership')).toBe(false)
  })

  it('should validate TenantMembership is in AppSubject type union', () => {
    const subject: AppSubject = 'TenantMembership'
    expect(subject).toBe('TenantMembership')
  })
})

describe('ability with catalog authorization subjects (online-catalog-backoffice WU1)', () => {
  beforeEach(() => {
    resetAbility()
  })

  it('parses TenantCatalogSettings read/update independently and keeps subjects scoped', () => {
    updateAbilityFromPermissionCodes(['read:TenantCatalogSettings', 'read:GlobalPriceList'])

    expect(ability.can('read', 'TenantCatalogSettings')).toBe(true)
    expect(ability.can('update', 'TenantCatalogSettings')).toBe(false)
    expect(ability.can('read', 'GlobalPriceList')).toBe(true)
    expect(ability.can('update', 'GlobalPriceList')).toBe(false)
  })

  it('rejects malformed catalog subject codes without dropping valid siblings', () => {
    updateAbilityFromPermissionCodes([
      'read:TenantCatalogSettings:extra',
      'tenant_catalog_settings:read',
      'read:TenantCatalogSettings',
    ])

    expect(ability.can('read', 'TenantCatalogSettings')).toBe(true)
  })

  it('revokes omitted catalog subjects on the next permission update', () => {
    updateAbilityFromPermissionCodes(['read:TenantCatalogSettings', 'read:GlobalPriceList'])
    updateAbilityFromPermissionCodes(['read:TenantCatalogSettings'])

    expect(ability.can('read', 'TenantCatalogSettings')).toBe(true)
    expect(ability.can('read', 'GlobalPriceList')).toBe(false)
  })

  it('accepts TenantCatalogSettings in the AppSubject union', () => {
    const subject: AppSubject = 'TenantCatalogSettings'
    expect(subject).toBe('TenantCatalogSettings')
  })

  it('accepts GlobalPriceList in the AppSubject union', () => {
    const subject: AppSubject = 'GlobalPriceList'
    expect(subject).toBe('GlobalPriceList')
  })
})

describe('ability with NotificationConfig subject (notification-config WU-1)', () => {
  beforeEach(() => {
    resetAbility()
  })

  it('should parse read:NotificationConfig and grant read permission', () => {
    updateAbilityFromPermissionCodes(['read:NotificationConfig'])

    expect(ability.can('read', 'NotificationConfig')).toBe(true)
    expect(ability.can('update', 'NotificationConfig')).toBe(false)
  })

  it('should parse update:NotificationConfig and grant update permission', () => {
    updateAbilityFromPermissionCodes(['update:NotificationConfig'])

    expect(ability.can('update', 'NotificationConfig')).toBe(true)
    expect(ability.can('read', 'NotificationConfig')).toBe(false)
  })

  it('should parse read+update+create codes together on NotificationConfig', () => {
    updateAbilityFromPermissionCodes(['read:NotificationConfig', 'update:NotificationConfig'])

    expect(ability.can('read', 'NotificationConfig')).toBe(true)
    expect(ability.can('update', 'NotificationConfig')).toBe(true)
    expect(ability.can('delete', 'NotificationConfig')).toBe(false)
  })

  it('should not silently drop NotificationConfig — guard against parsePermissionCode returning null', () => {
    // If NotificationConfig is missing from APP_SUBJECTS, parsePermissionCode
    // returns null and the ability is never updated, so .can() stays false.
    updateAbilityFromPermissionCodes(['read:NotificationConfig'])

    expect(ability.can('read', 'NotificationConfig')).toBe(true)
  })

  it('should keep NotificationConfig alongside other subjects without bleed', () => {
    updateAbilityFromPermissionCodes(['read:NotificationConfig', 'read:Product', 'update:Customer'])

    expect(ability.can('read', 'NotificationConfig')).toBe(true)
    expect(ability.can('read', 'Product')).toBe(true)
    expect(ability.can('update', 'Customer')).toBe(true)
    expect(ability.can('update', 'NotificationConfig')).toBe(false)
  })

  it('should validate NotificationConfig is in AppSubject type union', () => {
    const subject: AppSubject = 'NotificationConfig'
    expect(subject).toBe('NotificationConfig')
  })
})

// ── sdd-10 batch_delete:Promotion — explicit action (BD-REQ-001) ──────────────
//
// BD-REQ-001: the UI gate is `userCan('batch_delete', 'Promotion')` — an
// explicit check, not a derivation from `manage`/`delete`. The CASL layer
// guarantees (1) `batch_delete:Promotion` parses and grants the action, and
// (2) the action is scoped to `Promotion` only. The UI-level gate is asserted
// separately in PromotionsView.test.ts.

describe('ability with batch_delete:Promotion subject (sdd-10 promotions-batch-delete)', () => {
  beforeEach(() => {
    resetAbility()
  })

  it('parses batch_delete:Promotion and grants the explicit batch_delete permission on Promotion', () => {
    updateAbilityFromPermissionCodes(['batch_delete:Promotion'])

    expect(ability.can('batch_delete', 'Promotion')).toBe(true)
  })

  it('does NOT silently drop batch_delete when APP_ACTIONS is misconfigured (parse guard)', () => {
    // If `batch_delete` were missing from APP_ACTIONS, parsePermissionCode
    // would return null and ability.can would stay false — the UI gate would
    // never open and the bulk button would never appear. Asserting this
    // guards against silent dropping during future APP_ACTIONS edits.
    updateAbilityFromPermissionCodes(['batch_delete:Promotion'])

    expect(ability.can('batch_delete', 'Promotion')).toBe(true)
  })

  it('keeps batch_delete scoped to Promotion (no bleed to other subjects)', () => {
    updateAbilityFromPermissionCodes(['batch_delete:Promotion'])

    expect(ability.can('batch_delete', 'Promotion')).toBe(true)
    expect(ability.can('batch_delete', 'Product')).toBe(false)
    expect(ability.can('batch_delete', 'Sale')).toBe(false)
  })

  it('coexists with delete:Promotion — single-delete and batch-delete are distinct grants', () => {
    // Both actions remain independently grantable. `delete` is single-row;
    // `batch_delete` is bulk. A role can hold one without the other.
    updateAbilityFromPermissionCodes(['delete:Promotion', 'batch_delete:Promotion'])

    expect(ability.can('delete', 'Promotion')).toBe(true)
    expect(ability.can('batch_delete', 'Promotion')).toBe(true)
  })

  it('grant is revoked when batch_delete:Promotion is removed from the code list', () => {
    // First grant, then revoke — confirms the ability updates on each call.
    updateAbilityFromPermissionCodes(['batch_delete:Promotion'])
    expect(ability.can('batch_delete', 'Promotion')).toBe(true)

    updateAbilityFromPermissionCodes([])
    expect(ability.can('batch_delete', 'Promotion')).toBe(false)
  })
})

// ── sdd-quotations-crud S1: CASL registration for the Quotation subject ──────
//
// REQ-QTN-014: APP_SUBJECTS MUST include 'Quotation'. Permissions arrive as
// "action:Quotation" codes (e.g. 'read:Quotation', 'create:Quotation',
// 'update:Quotation', 'delete:Quotation'). The CASL layer MUST:
//   1. Parse each Quotation permission code and grant the action.
//   2. Keep grants scoped to Quotation (no bleed to other subjects).
//   3. Accept all four standard actions in isolation and together.
//   4. Drop the grant when the code is removed from the list.
//   5. Validate Quotation is a member of the AppSubject type union.
//
// If 'Quotation' were missing from APP_SUBJECTS, parsePermissionCode would
// return null and the ability would never update — the sidebar entry and
// the route guard would silently stay closed. These tests guard against
// that silent-drop regression.

describe('ability with Quotation subject (sdd-quotations-crud S1, REQ-QTN-014)', () => {
  beforeEach(() => {
    resetAbility()
  })

  it('parses read:Quotation and grants read on Quotation only', () => {
    updateAbilityFromPermissionCodes(['read:Quotation'])

    expect(ability.can('read', 'Quotation')).toBe(true)
    expect(ability.can('create', 'Quotation')).toBe(false)
    expect(ability.can('update', 'Quotation')).toBe(false)
    expect(ability.can('delete', 'Quotation')).toBe(false)
  })

  it('parses create:Quotation and grants create on Quotation only', () => {
    updateAbilityFromPermissionCodes(['create:Quotation'])

    expect(ability.can('create', 'Quotation')).toBe(true)
    expect(ability.can('read', 'Quotation')).toBe(false)
  })

  it('parses update:Quotation and grants update on Quotation only', () => {
    updateAbilityFromPermissionCodes(['update:Quotation'])

    expect(ability.can('update', 'Quotation')).toBe(true)
    expect(ability.can('read', 'Quotation')).toBe(false)
  })

  it('parses delete:Quotation and grants delete on Quotation only', () => {
    updateAbilityFromPermissionCodes(['delete:Quotation'])

    expect(ability.can('delete', 'Quotation')).toBe(true)
  })

  it('parses all four Quotation actions together (full lifecycle role)', () => {
    updateAbilityFromPermissionCodes([
      'create:Quotation',
      'read:Quotation',
      'update:Quotation',
      'delete:Quotation',
    ])

    expect(ability.can('create', 'Quotation')).toBe(true)
    expect(ability.can('read', 'Quotation')).toBe(true)
    expect(ability.can('update', 'Quotation')).toBe(true)
    expect(ability.can('delete', 'Quotation')).toBe(true)
  })

  it('does NOT silently drop Quotation — guard against parsePermissionCode returning null', () => {
    // If Quotation were missing from APP_SUBJECTS, parsePermissionCode would
    // return null and the ability would never update, so can() stays false.
    // Asserting true here guards against silent-drop during future edits.
    updateAbilityFromPermissionCodes(['read:Quotation'])

    expect(ability.can('read', 'Quotation')).toBe(true)
  })

  it('keeps Quotation scoped — no bleed to Sale/Customer/Product', () => {
    updateAbilityFromPermissionCodes(['read:Quotation'])

    expect(ability.can('read', 'Quotation')).toBe(true)
    expect(ability.can('read', 'Sale')).toBe(false)
    expect(ability.can('read', 'Customer')).toBe(false)
    expect(ability.can('read', 'Product')).toBe(false)
  })

  it('coexists with other subjects without bleed (Quotation alongside Sale)', () => {
    // The 'all' subject implies every action on every subject, so we stay
    // away from that here — the test focuses on the explicit-grant path.
    updateAbilityFromPermissionCodes(['read:Quotation', 'read:Sale', 'update:Customer'])

    expect(ability.can('read', 'Quotation')).toBe(true)
    expect(ability.can('read', 'Sale')).toBe(true)
    expect(ability.can('update', 'Customer')).toBe(true)
    expect(ability.can('update', 'Quotation')).toBe(false)
    expect(ability.can('create', 'Sale')).toBe(false)
  })

  it('grant is revoked when the Quotation code is removed from the code list', () => {
    updateAbilityFromPermissionCodes(['read:Quotation'])
    expect(ability.can('read', 'Quotation')).toBe(true)

    updateAbilityFromPermissionCodes([])
    expect(ability.can('read', 'Quotation')).toBe(false)
  })

  it('rejects malformed Quotation permission codes (extra segments)', () => {
    updateAbilityFromPermissionCodes(['read:Quotation:extra', 'read:Quotation'])

    // Malformed code dropped; well-formed code still grants.
    expect(ability.can('read', 'Quotation')).toBe(true)
  })

  it('validates Quotation is in the AppSubject type union', () => {
    // Compile-time guarantee. If AppSubject no longer includes 'Quotation'
    // (someone accidentally removed it from auth.types.ts), this assignment
    // fails the build.
    const subject: AppSubject = 'Quotation'
    expect(subject).toBe('Quotation')
  })
})

// ── sdd payment-details-admin S1: CASL registration for PaymentDetail ───────
//
// REQ-AUTH-001/002/004 — mirrors the Quotation/NotificationConfig precedent.
// PaymentDetail is added to AppSubject + APP_SUBJECTS so:
//   1. parsePermissionCode accepts the four CRUD codes.
//   2. updateAbilityFromPermissionCodes grants the corresponding CASL actions.
//   3. Malformed codes (extra `:` segments, unknown subjects) are dropped
//      without affecting unrelated grants.
//   4. Removing the code revokes the grant on the next updateAbility call.
//   5. The AppSubject union admits 'PaymentDetail' (compile-time).

describe('ability with PaymentDetail subject (sdd payment-details-admin S1, REQ-AUTH-001/002/004)', () => {
  beforeEach(() => {
    resetAbility()
  })

  it('parses read:PaymentDetail and grants read on PaymentDetail only', () => {
    updateAbilityFromPermissionCodes(['read:PaymentDetail'])

    expect(ability.can('read', 'PaymentDetail')).toBe(true)
    expect(ability.can('create', 'PaymentDetail')).toBe(false)
    expect(ability.can('update', 'PaymentDetail')).toBe(false)
    expect(ability.can('delete', 'PaymentDetail')).toBe(false)
  })

  it('parses create:PaymentDetail and grants create only', () => {
    updateAbilityFromPermissionCodes(['create:PaymentDetail'])

    expect(ability.can('create', 'PaymentDetail')).toBe(true)
    expect(ability.can('read', 'PaymentDetail')).toBe(false)
  })

  it('parses update:PaymentDetail and grants update only', () => {
    updateAbilityFromPermissionCodes(['update:PaymentDetail'])

    expect(ability.can('update', 'PaymentDetail')).toBe(true)
    expect(ability.can('read', 'PaymentDetail')).toBe(false)
  })

  it('parses delete:PaymentDetail and grants delete only', () => {
    updateAbilityFromPermissionCodes(['delete:PaymentDetail'])

    expect(ability.can('delete', 'PaymentDetail')).toBe(true)
  })

  it('parses all four PaymentDetail actions together (full CRUD role)', () => {
    updateAbilityFromPermissionCodes([
      'create:PaymentDetail',
      'read:PaymentDetail',
      'update:PaymentDetail',
      'delete:PaymentDetail',
    ])

    expect(ability.can('create', 'PaymentDetail')).toBe(true)
    expect(ability.can('read', 'PaymentDetail')).toBe(true)
    expect(ability.can('update', 'PaymentDetail')).toBe(true)
    expect(ability.can('delete', 'PaymentDetail')).toBe(true)
  })

  it('does NOT silently drop PaymentDetail — guard against parsePermissionCode returning null', () => {
    updateAbilityFromPermissionCodes(['read:PaymentDetail'])

    expect(ability.can('read', 'PaymentDetail')).toBe(true)
  })

  it('keeps PaymentDetail scoped — no bleed to Quotation/Sale/Product', () => {
    updateAbilityFromPermissionCodes(['read:PaymentDetail'])

    expect(ability.can('read', 'PaymentDetail')).toBe(true)
    expect(ability.can('read', 'Quotation')).toBe(false)
    expect(ability.can('read', 'Sale')).toBe(false)
    expect(ability.can('read', 'Product')).toBe(false)
  })

  it('coexists with other subjects without bleed (PaymentDetail alongside Quotation)', () => {
    updateAbilityFromPermissionCodes(['read:PaymentDetail', 'read:Quotation', 'update:Customer'])

    expect(ability.can('read', 'PaymentDetail')).toBe(true)
    expect(ability.can('read', 'Quotation')).toBe(true)
    expect(ability.can('update', 'Customer')).toBe(true)
    expect(ability.can('update', 'PaymentDetail')).toBe(false)
  })

  it('grant is revoked when the PaymentDetail code is removed from the code list', () => {
    updateAbilityFromPermissionCodes(['read:PaymentDetail'])
    expect(ability.can('read', 'PaymentDetail')).toBe(true)

    updateAbilityFromPermissionCodes([])
    expect(ability.can('read', 'PaymentDetail')).toBe(false)
  })

  it('rejects malformed PaymentDetail codes (REQ-AUTH-004)', () => {
    updateAbilityFromPermissionCodes([
      'read:PaymentDetail:extra', // extra segment → dropped
      'fly:PaymentDetail', // unknown action → dropped
      'read:UnknownSubject', // unknown subject → dropped
      'read:PaymentDetail', // well-formed → grants
    ])

    // The well-formed code still grants even though three malformed
    // siblings were dropped — guards against sibling-drop regressions.
    expect(ability.can('read', 'PaymentDetail')).toBe(true)
  })

  it('validates PaymentDetail is in the AppSubject type union', () => {
    const subject: AppSubject = 'PaymentDetail'
    expect(subject).toBe('PaymentDetail')
  })
})

// ── sdd custom-payment-methods S1: CASL registration for PaymentMethod ────
//
// REQ-PM-006 / design §5.1 — mirrors the PaymentDetail precedent with one
// critical invariant (the silent-drop regression test):
//   parsePermissionCode('create:PaymentMethod') returns ['create','PaymentMethod']
//   ONLY when 'PaymentMethod' is registered in APP_SUBJECTS + AppSubject.
// If somebody removed it from either, the ability would silently stay closed
// (the route guard + create button + nav entry would all stay hidden) and
// the tenant admin could never reach the new module. The "ALL four CRUD
// actions" suite plus the AppSubject union assertion freeze this contract.

describe('ability with PaymentMethod subject (sdd custom-payment-methods S1, REQ-PM-006)', () => {
  beforeEach(() => {
    resetAbility()
  })

  it('parses read:PaymentMethod and grants read on PaymentMethod only', () => {
    updateAbilityFromPermissionCodes(['read:PaymentMethod'])

    expect(ability.can('read', 'PaymentMethod')).toBe(true)
    expect(ability.can('create', 'PaymentMethod')).toBe(false)
    expect(ability.can('update', 'PaymentMethod')).toBe(false)
    expect(ability.can('delete', 'PaymentMethod')).toBe(false)
  })

  it('parses create:PaymentMethod and grants create only', () => {
    updateAbilityFromPermissionCodes(['create:PaymentMethod'])

    expect(ability.can('create', 'PaymentMethod')).toBe(true)
    expect(ability.can('read', 'PaymentMethod')).toBe(false)
  })

  it('parses update:PaymentMethod and grants update only', () => {
    updateAbilityFromPermissionCodes(['update:PaymentMethod'])

    expect(ability.can('update', 'PaymentMethod')).toBe(true)
    expect(ability.can('read', 'PaymentMethod')).toBe(false)
  })

  it('parses delete:PaymentMethod and grants delete only', () => {
    updateAbilityFromPermissionCodes(['delete:PaymentMethod'])

    expect(ability.can('delete', 'PaymentMethod')).toBe(true)
  })

  it('parses all four PaymentMethod actions together (full CRUD role)', () => {
    updateAbilityFromPermissionCodes([
      'create:PaymentMethod',
      'read:PaymentMethod',
      'update:PaymentMethod',
      'delete:PaymentMethod',
    ])

    expect(ability.can('create', 'PaymentMethod')).toBe(true)
    expect(ability.can('read', 'PaymentMethod')).toBe(true)
    expect(ability.can('update', 'PaymentMethod')).toBe(true)
    expect(ability.can('delete', 'PaymentMethod')).toBe(true)
  })

  // The critical silent-drop regression test (REQ-PM-006). If 'PaymentMethod'
  // were missing from APP_SUBJECTS, parsePermissionCode would return null and
  // ability.can would stay false — the UI gate would never open and the
  // sidebar/route would silently stay closed. Asserting true here guards
  // against the silent-drop path during future APP_SUBJECTS edits.
  it('does NOT silently drop PaymentMethod — parsePermissionCode returns the tuple when registered (REQ-PM-006)', () => {
    updateAbilityFromPermissionCodes(['create:PaymentMethod'])

    expect(ability.can('create', 'PaymentMethod')).toBe(true)
  })

  it('keeps PaymentMethod scoped — no bleed to Sale/Customer/Product/PaymentDetail', () => {
    updateAbilityFromPermissionCodes(['read:PaymentMethod'])

    expect(ability.can('read', 'PaymentMethod')).toBe(true)
    expect(ability.can('read', 'Sale')).toBe(false)
    expect(ability.can('read', 'Customer')).toBe(false)
    expect(ability.can('read', 'Product')).toBe(false)
    expect(ability.can('read', 'PaymentDetail')).toBe(false)
  })

  it('coexists with other subjects without bleed (PaymentMethod alongside PaymentDetail + Sale)', () => {
    updateAbilityFromPermissionCodes(['read:PaymentMethod', 'read:PaymentDetail', 'update:Sale'])

    expect(ability.can('read', 'PaymentMethod')).toBe(true)
    expect(ability.can('read', 'PaymentDetail')).toBe(true)
    expect(ability.can('update', 'Sale')).toBe(true)
    expect(ability.can('update', 'PaymentMethod')).toBe(false)
    expect(ability.can('create', 'Sale')).toBe(false)
  })

  it('grant is revoked when the PaymentMethod code is removed from the code list', () => {
    updateAbilityFromPermissionCodes(['read:PaymentMethod'])
    expect(ability.can('read', 'PaymentMethod')).toBe(true)

    updateAbilityFromPermissionCodes([])
    expect(ability.can('read', 'PaymentMethod')).toBe(false)
  })

  it('rejects malformed PaymentMethod codes (extra segments / unknown action / unknown subject)', () => {
    updateAbilityFromPermissionCodes([
      'read:PaymentMethod:extra', // extra segment → dropped
      'fly:PaymentMethod', // unknown action → dropped
      'read:UnknownSubject', // unknown subject → dropped
      'read:PaymentMethod', // well-formed → grants
    ])

    expect(ability.can('read', 'PaymentMethod')).toBe(true)
  })

  it('only the 4 CRUD actions grant their respective verbs — no implicit manage bleed-through', () => {
    // Backend registry exposes only create / read / update / delete for
    // PaymentMethod (REQ-PM-006). We do NOT seed `manage` or `batch_delete`
    // in PERMISSION_COPY. Granting `batch_delete:PaymentMethod` alone MUST
    // NOT open `read:PaymentMethod` (CASL does not infer from `manage`).
    // `manage:PaymentMethod` does grant everything by CASL semantics, but
    // the curated role UI never surfaces that code, so this is a
    // belt-and-suspenders assertion.
    updateAbilityFromPermissionCodes(['batch_delete:PaymentMethod'])

    expect(ability.can('read', 'PaymentMethod')).toBe(false)
    expect(ability.can('create', 'PaymentMethod')).toBe(false)
    expect(ability.can('update', 'PaymentMethod')).toBe(false)
    expect(ability.can('delete', 'PaymentMethod')).toBe(false)
    // batch_delete IS granted for the subject — proves the action itself is
    // parseable (regression guard against future APP_ACTIONS edits that
    // might silently drop `batch_delete`).
    expect(ability.can('batch_delete', 'PaymentMethod')).toBe(true)
  })

  it('validates PaymentMethod is in the AppSubject type union (compile-time guarantee)', () => {
    // If AppSubject no longer includes 'PaymentMethod' (someone
    // accidentally removed it from auth.types.ts), this assignment fails
    // the build.
    const subject: AppSubject = 'PaymentMethod'
    expect(subject).toBe('PaymentMethod')
  })
})

// ── sdd delivery-routes S1a: CASL registration for DeliveryRoute ───────────
//
// REQ-AUTH-DR-001..003 — mirrors the PaymentDetail/PaymentMethod precedent.
// DeliveryRoute is added to AppSubject + APP_SUBJECTS so:
//   1. parsePermissionCode accepts the four CRUD codes.
//   2. updateAbilityFromPermissionCodes grants the corresponding CASL actions.
//   3. NO manage, NO batch_delete — backend registry exposes only CRUD.
//   4. Adding the subject does NOT alter PaymentDetail/PaymentMethod grants.
//   5. Removing the code revokes the grant on the next updateAbility call.
//   6. AppSubject union admits 'DeliveryRoute' (compile-time guarantee).

describe('ability with DeliveryRoute subject (sdd delivery-routes S1a, REQ-AUTH-DR-001..003)', () => {
  beforeEach(() => {
    resetAbility()
  })

  it('parses read:DeliveryRoute and grants read on DeliveryRoute only', () => {
    updateAbilityFromPermissionCodes(['read:DeliveryRoute'])

    expect(ability.can('read', 'DeliveryRoute')).toBe(true)
    expect(ability.can('create', 'DeliveryRoute')).toBe(false)
    expect(ability.can('update', 'DeliveryRoute')).toBe(false)
    expect(ability.can('delete', 'DeliveryRoute')).toBe(false)
  })

  it('parses create:DeliveryRoute and grants create only', () => {
    updateAbilityFromPermissionCodes(['create:DeliveryRoute'])

    expect(ability.can('create', 'DeliveryRoute')).toBe(true)
    expect(ability.can('read', 'DeliveryRoute')).toBe(false)
  })

  it('parses update:DeliveryRoute and grants update only', () => {
    updateAbilityFromPermissionCodes(['update:DeliveryRoute'])

    expect(ability.can('update', 'DeliveryRoute')).toBe(true)
    expect(ability.can('read', 'DeliveryRoute')).toBe(false)
  })

  it('parses delete:DeliveryRoute and grants delete only', () => {
    updateAbilityFromPermissionCodes(['delete:DeliveryRoute'])

    expect(ability.can('delete', 'DeliveryRoute')).toBe(true)
  })

  it('parses all four DeliveryRoute CRUD actions together (full lifecycle role)', () => {
    updateAbilityFromPermissionCodes([
      'create:DeliveryRoute',
      'read:DeliveryRoute',
      'update:DeliveryRoute',
      'delete:DeliveryRoute',
    ])

    expect(ability.can('create', 'DeliveryRoute')).toBe(true)
    expect(ability.can('read', 'DeliveryRoute')).toBe(true)
    expect(ability.can('update', 'DeliveryRoute')).toBe(true)
    expect(ability.can('delete', 'DeliveryRoute')).toBe(true)
  })

  it('does NOT silently drop DeliveryRoute — parsePermissionCode returns the tuple when registered (REQ-AUTH-DR-003)', () => {
    // If 'DeliveryRoute' were missing from APP_SUBJECTS, parsePermissionCode
    // would return null and ability.can would stay false. Asserting true here
    // guards against the silent-drop path during future APP_SUBJECTS edits.
    updateAbilityFromPermissionCodes(['read:DeliveryRoute'])

    expect(ability.can('read', 'DeliveryRoute')).toBe(true)
  })

  it('keeps DeliveryRoute scoped — no bleed to PaymentDetail/PaymentMethod/Sale/Customer/Product', () => {
    updateAbilityFromPermissionCodes(['read:DeliveryRoute'])

    expect(ability.can('read', 'DeliveryRoute')).toBe(true)
    expect(ability.can('read', 'PaymentDetail')).toBe(false)
    expect(ability.can('read', 'PaymentMethod')).toBe(false)
    expect(ability.can('read', 'Sale')).toBe(false)
    expect(ability.can('read', 'Customer')).toBe(false)
    expect(ability.can('read', 'Product')).toBe(false)
  })

  it('coexists with other subjects without bleed (DeliveryRoute alongside PaymentDetail + Sale)', () => {
    updateAbilityFromPermissionCodes(['read:DeliveryRoute', 'read:PaymentDetail', 'update:Sale'])

    expect(ability.can('read', 'DeliveryRoute')).toBe(true)
    expect(ability.can('read', 'PaymentDetail')).toBe(true)
    expect(ability.can('update', 'Sale')).toBe(true)
    expect(ability.can('update', 'DeliveryRoute')).toBe(false)
    expect(ability.can('create', 'Sale')).toBe(false)
  })

  it('grant is revoked when the DeliveryRoute code is removed from the code list', () => {
    updateAbilityFromPermissionCodes(['read:DeliveryRoute'])
    expect(ability.can('read', 'DeliveryRoute')).toBe(true)

    updateAbilityFromPermissionCodes([])
    expect(ability.can('read', 'DeliveryRoute')).toBe(false)
  })

  it('rejects malformed DeliveryRoute codes (extra segments / unknown action / unknown subject)', () => {
    updateAbilityFromPermissionCodes([
      'read:DeliveryRoute:extra', // extra segment → dropped
      'fly:DeliveryRoute', // unknown action → dropped
      'read:UnknownSubject', // unknown subject → dropped
      'read:DeliveryRoute', // well-formed → grants
    ])

    expect(ability.can('read', 'DeliveryRoute')).toBe(true)
  })

  it('adding DeliveryRoute does NOT alter PaymentDetail grants (lock-step invariant)', () => {
    updateAbilityFromPermissionCodes(['read:PaymentDetail', 'read:DeliveryRoute'])

    expect(ability.can('read', 'DeliveryRoute')).toBe(true)
    expect(ability.can('read', 'PaymentDetail')).toBe(true)
    expect(ability.can('update', 'PaymentDetail')).toBe(false)
    expect(ability.can('update', 'DeliveryRoute')).toBe(false)
  })

  it('only the 4 CRUD actions grant their respective verbs — no implicit manage bleed-through', () => {
    // Backend registry exposes only create / read / update / delete for
    // DeliveryRoute (REQ-AUTH-DR-002). `manage` or `batch_delete` MUST NOT
    // surface in the curated role UI for this subject; assert the CASL
    // layer does not implicitly widen the action set.
    updateAbilityFromPermissionCodes(['batch_delete:DeliveryRoute'])

    expect(ability.can('read', 'DeliveryRoute')).toBe(false)
    expect(ability.can('create', 'DeliveryRoute')).toBe(false)
    expect(ability.can('update', 'DeliveryRoute')).toBe(false)
    expect(ability.can('delete', 'DeliveryRoute')).toBe(false)
    // batch_delete IS parseable for the subject (regression guard).
    expect(ability.can('batch_delete', 'DeliveryRoute')).toBe(true)
  })

  it('validates DeliveryRoute is in the AppSubject type union (compile-time guarantee)', () => {
    // If AppSubject no longer includes 'DeliveryRoute' (someone
    // accidentally removed it from auth.types.ts), this assignment fails
    // the build.
    const subject: AppSubject = 'DeliveryRoute'
    expect(subject).toBe('DeliveryRoute')
  })
})

// ODD branch-sales-summary A1: `read:Analytics` is the exact permission required by
// GET /analytics/sales/summary. 'Analytics' must be registered in BOTH the compile-time
// AppSubject union and the runtime APP_SUBJECTS registry; otherwise parsePermissionCode
// returns null, the ability never updates, and the grant silently disappears.
describe('ability with Analytics subject (ODD branch-sales-summary A1)', () => {
  beforeEach(() => {
    resetAbility()
  })

  it('grants read on Analytics from read:Analytics', () => {
    updateAbilityFromPermissionCodes(['read:Analytics'])

    expect(ability.can('read', 'Analytics')).toBe(true)
  })

  it('malformed sibling permissions do not drop or revoke the valid read:Analytics grant', () => {
    updateAbilityFromPermissionCodes([
      'read:Analytics:extra', // extra segment → dropped
      'fly:Analytics', // unknown action → dropped
      'read:UnknownSubject', // unknown subject → dropped
      'read:Analytics', // well-formed → grants
    ])

    expect(ability.can('read', 'Analytics')).toBe(true)
  })

  it('validates Analytics is in the AppSubject type union (compile-time guarantee)', () => {
    const subject: AppSubject = 'Analytics'
    expect(subject).toBe('Analytics')
  })
})

// ODD dashboard-operational-insights OI-5B1: `read:SaleRefund` is the exact
// permission guarding GET /sales/refunds/pending. 'SaleRefund' must be registered
// in BOTH the compile-time AppSubject union and the runtime APP_SUBJECTS registry.
// If either half is missing, parsePermissionCode returns null, the ability never
// updates, and the pending-refund module silently disappears — hence the explicit
// no-silent-drop pin. The backend registry exposes only `read` and `update`
// (refund rows are created by the cancellation flow), so no CRUD/manage widening
// is asserted.
describe('ability with SaleRefund subject (ODD dashboard-operational-insights OI-5B1)', () => {
  beforeEach(() => {
    resetAbility()
  })

  it('grants read on SaleRefund from read:SaleRefund without widening update', () => {
    updateAbilityFromPermissionCodes(['read:SaleRefund'])

    expect(ability.can('read', 'SaleRefund')).toBe(true)
    expect(ability.can('update', 'SaleRefund')).toBe(false)
  })

  it('grants update on SaleRefund from update:SaleRefund without widening read', () => {
    updateAbilityFromPermissionCodes(['update:SaleRefund'])

    expect(ability.can('update', 'SaleRefund')).toBe(true)
    expect(ability.can('read', 'SaleRefund')).toBe(false)
  })

  it('does NOT silently drop SaleRefund — parsePermissionCode resolves the registered subject', () => {
    updateAbilityFromPermissionCodes(['read:SaleRefund'])

    expect(ability.can('read', 'SaleRefund')).toBe(true)
  })

  it('keeps SaleRefund scoped — no bleed to Sale/Analytics/Customer', () => {
    updateAbilityFromPermissionCodes(['read:SaleRefund'])

    expect(ability.can('read', 'SaleRefund')).toBe(true)
    expect(ability.can('read', 'Sale')).toBe(false)
    expect(ability.can('read', 'Analytics')).toBe(false)
    expect(ability.can('read', 'Customer')).toBe(false)
  })

  it('rejects malformed SaleRefund codes without revoking the valid sibling grant', () => {
    updateAbilityFromPermissionCodes([
      'read:SaleRefund:extra', // extra segment → dropped
      'fly:SaleRefund', // unknown action → dropped
      'read:UnknownSubject', // unknown subject → dropped
      'read:SaleRefund', // well-formed → grants
    ])

    expect(ability.can('read', 'SaleRefund')).toBe(true)
  })

  it('still rejects an unknown subject entirely', () => {
    updateAbilityFromPermissionCodes(['read:UnknownSubject'])

    expect(ability.can('read', 'SaleRefund')).toBe(false)
    expect(ability.can('read', 'UnknownSubject' as AppSubject)).toBe(false)
  })

  it('revokes the SaleRefund grant when the code leaves the list', () => {
    updateAbilityFromPermissionCodes(['read:SaleRefund'])
    expect(ability.can('read', 'SaleRefund')).toBe(true)

    updateAbilityFromPermissionCodes([])
    expect(ability.can('read', 'SaleRefund')).toBe(false)
  })

  it('validates SaleRefund is in the AppSubject type union (compile-time guarantee)', () => {
    const subject: AppSubject = 'SaleRefund'
    expect(subject).toBe('SaleRefund')
  })
})

// ODD human-decisions-restock-inbox HD1: `read:HumanDecision` and
// `update:HumanDecision` are the exact codes guarding the human-decision inbox.
// 'HumanDecision' must be registered in BOTH the compile-time AppSubject union
// and the runtime APP_SUBJECTS registry; if either half is missing,
// parsePermissionCode returns null, the ability never updates, and the inbox
// route/navigation silently stays closed — hence the explicit no-silent-drop pin.
// The backend registry exposes only `read` and `update`, so no CRUD/manage
// widening is asserted.
describe('ability with HumanDecision subject (ODD human-decisions-restock-inbox HD1)', () => {
  beforeEach(() => {
    resetAbility()
  })

  it('grants read on HumanDecision from read:HumanDecision without widening update', () => {
    updateAbilityFromPermissionCodes(['read:HumanDecision'])

    expect(ability.can('read', 'HumanDecision')).toBe(true)
    expect(ability.can('update', 'HumanDecision')).toBe(false)
  })

  it('grants update on HumanDecision from update:HumanDecision without widening read', () => {
    updateAbilityFromPermissionCodes(['update:HumanDecision'])

    expect(ability.can('update', 'HumanDecision')).toBe(true)
    expect(ability.can('read', 'HumanDecision')).toBe(false)
  })

  it('parses read+update together and keeps create/delete/manage/batch_delete closed', () => {
    updateAbilityFromPermissionCodes(['read:HumanDecision', 'update:HumanDecision'])

    expect(ability.can('read', 'HumanDecision')).toBe(true)
    expect(ability.can('update', 'HumanDecision')).toBe(true)
    expect(ability.can('create', 'HumanDecision')).toBe(false)
    expect(ability.can('delete', 'HumanDecision')).toBe(false)
    expect(ability.can('manage', 'HumanDecision')).toBe(false)
    expect(ability.can('batch_delete', 'HumanDecision')).toBe(false)
  })

  it('does NOT silently drop HumanDecision — parsePermissionCode resolves the registered subject', () => {
    updateAbilityFromPermissionCodes(['read:HumanDecision'])

    expect(ability.can('read', 'HumanDecision')).toBe(true)
  })

  it('keeps HumanDecision scoped — no bleed to Sale/Analytics/SaleRefund/Customer', () => {
    updateAbilityFromPermissionCodes(['read:HumanDecision', 'update:HumanDecision'])

    expect(ability.can('read', 'HumanDecision')).toBe(true)
    expect(ability.can('read', 'Sale')).toBe(false)
    expect(ability.can('read', 'Analytics')).toBe(false)
    expect(ability.can('read', 'SaleRefund')).toBe(false)
    expect(ability.can('read', 'Customer')).toBe(false)
  })

  it('rejects malformed HumanDecision codes without revoking the valid sibling grant', () => {
    updateAbilityFromPermissionCodes([
      'read:HumanDecision:extra', // extra segment → dropped
      'fly:HumanDecision', // unknown action → dropped
      'read:UnknownSubject', // unknown subject → dropped
      'update:HumanDecision', // well-formed → grants
    ])

    expect(ability.can('update', 'HumanDecision')).toBe(true)
    expect(ability.can('read', 'HumanDecision')).toBe(false)
  })

  it('still rejects an unknown subject entirely', () => {
    updateAbilityFromPermissionCodes(['read:HumanDecisionUnknown'])

    expect(ability.can('read', 'HumanDecisionUnknown' as AppSubject)).toBe(false)
    expect(ability.can('read', 'HumanDecision')).toBe(false)
  })

  it('revokes the HumanDecision grants when the codes leave the list', () => {
    updateAbilityFromPermissionCodes(['read:HumanDecision', 'update:HumanDecision'])
    expect(ability.can('update', 'HumanDecision')).toBe(true)

    updateAbilityFromPermissionCodes([])
    expect(ability.can('read', 'HumanDecision')).toBe(false)
    expect(ability.can('update', 'HumanDecision')).toBe(false)
  })

  it('validates HumanDecision is in the AppSubject type union (compile-time guarantee)', () => {
    const subject: AppSubject = 'HumanDecision'
    expect(subject).toBe('HumanDecision')
  })
})

// ODD pos-orders-shipping T2 (S5): the shipping-provider codes (handoff 34 §4,
// contract §10.7). `read:Shipment` gates the «Proveedores» tab and the colonia
// picker; create/delete/manage:Shipment and update:ShippingCharge arrive with
// later slices. Both subjects must live in the AppSubject union AND in the
// runtime APP_SUBJECTS registry, otherwise the grant drops silently.
describe('ability with Shipment and ShippingCharge subjects (ODD pos-orders-shipping T2)', () => {
  beforeEach(() => {
    resetAbility()
  })

  it.each(['read', 'create', 'delete', 'manage'] as const)('does NOT silently drop %s:Shipment', (action) => {
    updateAbilityFromPermissionCodes([`${action}:Shipment`])
    expect(ability.can(action, 'Shipment')).toBe(true)
  })

  it('does NOT silently drop update:ShippingCharge and keeps it off Shipment', () => {
    updateAbilityFromPermissionCodes(['update:ShippingCharge'])
    expect(ability.can('update', 'ShippingCharge')).toBe(true)
    expect(ability.can('read', 'Shipment')).toBe(false)
  })

  it('read:Shipment does not widen to create/delete nor bleed into ShippingSettings or Sale', () => {
    updateAbilityFromPermissionCodes(['read:Shipment'])
    expect(ability.can('create', 'Shipment')).toBe(false)
    expect(ability.can('delete', 'Shipment')).toBe(false)
    expect(ability.can('read', 'ShippingSettings')).toBe(false)
    expect(ability.can('read', 'Sale')).toBe(false)
  })

  it('rejects malformed Shipment codes without revoking the valid sibling grant', () => {
    // `cancel` became a real verb with handoff 71 (cancel:BranchTransfer); an unknown verb keeps the case.
    updateAbilityFromPermissionCodes(['read:Shipment:extra', 'frobnicate:Shipment', 'read:Shipment'])
    expect(ability.can('read', 'Shipment')).toBe(true)
    expect(ability.rules).toEqual([{ action: 'read', subject: 'Shipment' }])
  })
})

// ODD pos-sale-ux-redesign T4h1 (handoff 44 §1): read/update:PosSettings and validate:PriceOverride
// are their own permissions; without APP_SUBJECTS entries they would drop silently.
describe('POS manager approval permissions (handoff 44 §1)', () => {
  afterEach(() => resetAbility())

  it('parses and grants read:PosSettings and update:PosSettings', () => {
    updateAbilityFromPermissionCodes(['read:PosSettings', 'update:PosSettings'])
    expect(ability.can('read', 'PosSettings')).toBe(true)
    expect(ability.can('update', 'PosSettings')).toBe(true)
    expect(ability.can('validate', 'PriceOverride')).toBe(false)
    expect(ability.rules).toEqual([
      { action: 'read', subject: 'PosSettings' },
      { action: 'update', subject: 'PosSettings' },
    ])
  })

  it('parses and grants validate:PriceOverride without implying the settings', () => {
    updateAbilityFromPermissionCodes(['validate:PriceOverride'])
    expect(ability.can('validate', 'PriceOverride')).toBe(true)
    expect(ability.can('read', 'PosSettings')).toBe(false)
    expect(ability.rules).toEqual([{ action: 'validate', subject: 'PriceOverride' }])
  })

  it('still drops an unknown subject and keeps an existing one (ShippingSupport)', () => {
    updateAbilityFromPermissionCodes(['read:PosSetting', 'validate:PriceOverrides', 'read:ShippingSupport'])
    expect(ability.rules).toEqual([{ action: 'read', subject: 'ShippingSupport' }])
  })
})

// reserved-stock T2 (handoff 70 §8.2): the new CASL verb «approve» and approve:ReservedStockOverride.
describe('Reserved stock override permission (handoff 70 §8.2)', () => {
  afterEach(() => resetAbility())

  it('parses and grants approve:ReservedStockOverride without implying validate:PriceOverride', () => {
    updateAbilityFromPermissionCodes(['approve:ReservedStockOverride'])
    expect(ability.can('approve', 'ReservedStockOverride')).toBe(true)
    expect(ability.can('validate', 'PriceOverride')).toBe(false)
    expect(ability.rules).toEqual([{ action: 'approve', subject: 'ReservedStockOverride' }])
  })

  it('validate:PriceOverride does not grant the reserved stock override', () => {
    updateAbilityFromPermissionCodes(['validate:PriceOverride'])
    expect(ability.can('approve', 'ReservedStockOverride')).toBe(false)
  })
})

// customer-credit T1 (handoff 72 §8): read/update:CustomerCredit and approve:CreditLimitOverride.
describe('Customer credit permissions (handoff 72 §8)', () => {
  afterEach(() => resetAbility())

  it('parses and grants the three codes', () => {
    updateAbilityFromPermissionCodes(['read:CustomerCredit', 'update:CustomerCredit', 'approve:CreditLimitOverride'])
    expect(ability.can('read', 'CustomerCredit')).toBe(true)
    expect(ability.can('update', 'CustomerCredit')).toBe(true)
    expect(ability.can('approve', 'CreditLimitOverride')).toBe(true)
  })

  it('no other approval implies approve:CreditLimitOverride', () => {
    updateAbilityFromPermissionCodes(['validate:PriceOverride', 'approve:ReservedStockOverride'])
    expect(ability.can('approve', 'CreditLimitOverride')).toBe(false)
  })
})

// ODD pos-sale-ux-redesign T4h2/T4i (handoff 44 §6.1): delete:SalePromotion gates removing and
// re-applying an automatic promotion; without an APP_SUBJECTS entry it would drop silently.
describe('Sale promotion removal permission (handoff 44 §6.1)', () => {
  afterEach(() => resetAbility())

  it('parses and grants delete:SalePromotion without implying delete:Sale', () => {
    updateAbilityFromPermissionCodes(['delete:SalePromotion'])
    expect(ability.can('delete', 'SalePromotion')).toBe(true)
    expect(ability.can('delete', 'Sale')).toBe(false)
    expect(ability.rules).toEqual([{ action: 'delete', subject: 'SalePromotion' }])
  })

  it('drops a misspelled subject', () => {
    updateAbilityFromPermissionCodes(['delete:SalePromotions'])
    expect(ability.rules).toEqual([])
  })
})

// ODD owner-decisions-permissions T6 (handoff 59 §1 rows 3-4 and 7, handoff 63 §2): the new action
// `start` (start:DeliveryRoute, «Iniciar mis rutas asignadas»), the driver cash subjects and
// read:SaleComment. Each must live in the AppAction/AppSubject unions AND the runtime registries,
// otherwise parsePermissionCode returns null and the grant drops silently.
describe('owner decisions permissions (handoffs 59 and 63)', () => {
  afterEach(() => resetAbility())

  it('does NOT silently drop start:DeliveryRoute and does not imply create or update', () => {
    updateAbilityFromPermissionCodes(['start:DeliveryRoute'])
    expect(ability.can('start', 'DeliveryRoute')).toBe(true)
    expect(ability.can('create', 'DeliveryRoute')).toBe(false)
    expect(ability.can('update', 'DeliveryRoute')).toBe(false)
    expect(ability.rules).toEqual([{ action: 'start', subject: 'DeliveryRoute' }])
  })

  it('create and update:DeliveryRoute do not imply start', () => {
    updateAbilityFromPermissionCodes(['create:DeliveryRoute', 'update:DeliveryRoute'])
    expect(ability.can('start', 'DeliveryRoute')).toBe(false)
  })

  it.each([
    ['create', 'DriverCashHandover'],
    ['update', 'DriverCashHandover'],
    ['read', 'DriverCashCustody'],
    ['read', 'SaleComment'],
  ] as const)('does NOT silently drop %s:%s', (action, subject) => {
    updateAbilityFromPermissionCodes([`${action}:${subject}`])
    expect(ability.can(action, subject)).toBe(true)
    expect(ability.rules).toEqual([{ action, subject }])
  })

  it('keeps the driver cash grants apart from each other and from CashHandover', () => {
    updateAbilityFromPermissionCodes(['create:DriverCashHandover'])
    expect(ability.can('update', 'DriverCashHandover')).toBe(false)
    expect(ability.can('read', 'DriverCashCustody')).toBe(false)
    expect(ability.can('create', 'CashHandover')).toBe(false)
  })

  it('read:Sale does not imply read:SaleComment', () => {
    updateAbilityFromPermissionCodes(['read:Sale'])
    expect(ability.can('read', 'SaleComment')).toBe(false)
  })

  it('drops misspelled codes and keeps the valid sibling', () => {
    updateAbilityFromPermissionCodes(['starts:DeliveryRoute', 'read:DriverCashCustodies', 'start:DeliveryRoute:x', 'read:DriverCashCustody'])
    expect(ability.rules).toEqual([{ action: 'read', subject: 'DriverCashCustody' }])
  })

  it('accepts the new subjects in the AppSubject union (compile-time guarantee)', () => {
    const subjects: AppSubject[] = ['DriverCashHandover', 'DriverCashCustody', 'SaleComment']
    expect(subjects).toHaveLength(3)
  })
})

// bot-cancellations-refunds T0 (handoff 74 §10): the new subjects must parse, or the codes drop silently.
describe('handoff 74 permissions', () => {
  it.each([
    ['approve:SaleCancellation', 'approve', 'SaleCancellation'],
    ['read:RefundBankDetails', 'read', 'RefundBankDetails'],
    ['update:RefundDeduction', 'update', 'RefundDeduction'],
    ['read:CustomerStoreCredit', 'read', 'CustomerStoreCredit'],
    ['update:CustomerStoreCredit', 'update', 'CustomerStoreCredit'],
  ] as const)('grants %s', (code, action, subject) => {
    updateAbilityFromPermissionCodes([code])
    expect(ability.can(action, subject)).toBe(true)
    expect(ability.rules).toEqual([{ action, subject }])
  })
})

// linked-customers T3a (handoff 76 §8, §9.4, §9.8): the three phase-5 money keys. Without the registry
// entries parsePermissionCode returns null and the grants drop silently: the business switch, the
// «Cuentas entre sucursales» report and «Registrar liquidación» would never open.
describe('linked-customer money permission registration (handoff 76 phase 5)', () => {
  beforeEach(() => {
    resetAbility()
  })
  afterEach(() => {
    resetAbility()
  })

  it('grants update:LinkedCustomerMoneySettings, read:InterBranchBalance and create:InterBranchSettlement', () => {
    updateAbilityFromPermissionCodes([
      'update:LinkedCustomerMoneySettings',
      'read:InterBranchBalance',
      'create:InterBranchSettlement',
    ])
    expect(ability.can('update', 'LinkedCustomerMoneySettings')).toBe(true)
    expect(ability.can('read', 'InterBranchBalance')).toBe(true)
    expect(ability.can('create', 'InterBranchSettlement')).toBe(true)
    expect(ability.rules).toHaveLength(3)
  })

  it('grants only the exact verb of each key', () => {
    updateAbilityFromPermissionCodes(['read:InterBranchBalance'])
    expect(ability.can('create', 'InterBranchSettlement')).toBe(false)
    expect(ability.can('update', 'LinkedCustomerMoneySettings')).toBe(false)
    expect(ability.can('update', 'InterBranchBalance')).toBe(false)
  })

  it('still drops an unknown subject exactly as before, keeping the valid siblings', () => {
    updateAbilityFromPermissionCodes(['read:InterBranchBalances', 'read:InterBranchBalance'])
    expect(ability.rules).toEqual([{ action: 'read', subject: 'InterBranchBalance' }])
    expect(ability.can('read', 'InterBranchBalances' as AppSubject)).toBe(false)
  })
})
