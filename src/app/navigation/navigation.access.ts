import type { CommandPaletteItem } from '@nuxt/ui'
import type {
  AccessMeta,
  NavAction,
  NavGroup,
  PermissionRequirement,
  PermissionTuple,
} from './navigation.types'
import { serverAccessFor, serverAccessScopeOf } from './navigation.serverAccess'

/**
 * Access guard predicate. Consumers build this once from the auth store and
 * pass it in — these helpers stay pure and store-agnostic (Dependency
 * Inversion), so they are trivially unit-testable.
 */
export type CanAccess = (permission?: PermissionRequirement, requiresSuperAdmin?: boolean) => boolean

/**
 * Minimal structural view of the auth store these helpers depend on. Kept as a
 * local interface — NOT the concrete Pinia store type — so this module stays
 * store-agnostic and trivially unit-testable (Dependency Inversion).
 */
export interface AccessAuthStore {
  readonly isSuperAdmin: boolean
  userCan: (action: PermissionTuple[0], subject: PermissionTuple[1]) => boolean
  /**
   * The session branch (linked-customers L13-F1): with it, the few tuples the server answers for every
   * branch (`navigation.serverAccess.ts`) use that answer; without it, the session check only.
   */
  readonly currentTenantId?: string | null
  readonly currentTenant?: { readonly id: string } | null
  /**
   * linked-customers S6: the server's answer is per user (a shared terminal never hands one user's
   * answer to the next); without a user id the session check only.
   */
  readonly user?: { readonly id: string } | null
  /** linked-customers S6: when known, one branch or none never asks the server (session check). */
  readonly memberships?: readonly unknown[] | null
}

/** Whether a requirement is the «any of» form (an array of tuples) rather than one tuple. */
export function isAnyOfRequirement(
  permission: PermissionRequirement,
): permission is readonly PermissionTuple[] {
  return permission.length === 0 || Array.isArray(permission[0])
}

/**
 * Whether `userCan` satisfies a requirement: one tuple must be held; an any-of
 * list needs at least one held tuple (an empty list fails closed).
 */
export function satisfiesPermission(
  permission: PermissionRequirement,
  userCan: AccessAuthStore['userCan'],
): boolean {
  if (isAnyOfRequirement(permission)) {
    return permission.some(([action, subject]) => userCan(action, subject))
  }
  return userCan(permission[0], permission[1])
}

/**
 * Build the {@link CanAccess} predicate from an auth store.
 *
 * The returned closure reads `isSuperAdmin` and calls `userCan` on EVERY
 * invocation (never snapshotted at construction time), so it stays live
 * against Pinia reactivity when called inside a `computed`.
 */
export function buildCanAccess(authStore: AccessAuthStore): CanAccess {
  return (permission, requiresSuperAdmin) => {
    if (requiresSuperAdmin && !authStore.isSuperAdmin) return false
    if (!permission) return true
    return satisfiesPermission(
      permission,
      (action, subject) =>
        serverAccessFor(action, subject, serverAccessScopeOf(authStore)) ??
        authStore.userCan(action, subject),
    )
  }
}

/**
 * Resolve whether an identity may enter a route carrying the given access
 * metadata. Delegates to a {@link CanAccess} predicate so route-level and
 * registry-level checks stay consistent (super-admin gate, then permission).
 * Deliberately router-agnostic: it accepts any {@link AccessMeta}-shaped
 * object, never a Vue Router `RouteRecord`.
 */
export function canAccessMeta(meta: AccessMeta, canAccess: CanAccess): boolean {
  return canAccess(meta.permission, meta.requiresSuperAdmin)
}

/** Drop permission/requiresSuperAdmin metadata from a returned nav entry. */
export function stripMeta<T extends AccessMeta>(item: T): T {
  const { permission: _permission, requiresSuperAdmin: _requiresSuperAdmin, ...rest } = item
  return rest as T
}

/**
 * Keep only the groups/children the user can access. Empty groups are dropped
 * and access metadata is stripped from the returned items.
 */
export function filterAccessibleGroups(groups: NavGroup[], canAccess: CanAccess): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      children: group.children
        .filter((child) => canAccess(child.permission, child.requiresSuperAdmin))
        .map(stripMeta),
    }))
    .filter((group) => group.children.length > 0)
}

/** Keep only the actions the user can access, stripping access metadata. */
export function filterAccessibleActions(actions: NavAction[], canAccess: CanAccess): NavAction[] {
  return actions
    .filter((action) => canAccess(action.permission, action.requiresSuperAdmin))
    .map(stripMeta)
}

/**
 * Flatten module groups into command-palette items, reproducing the
 * "Group / Child" label format (e.g. "POS / Ventas", "Admin / Usuarios").
 */
export function toPaletteItems(groups: NavGroup[]): CommandPaletteItem[] {
  return groups.flatMap((group) =>
    group.children.map((child) => ({
      id: child.id,
      label: `${group.label} / ${child.label}`,
      icon: child.icon,
      to: child.to,
    })),
  )
}
