/**
 * navigation.serverAccess.ts — permissions the session cannot answer (linked-customers fix unit L13-F1).
 *
 * `/auth/me` carries the SESSION branch's permissions only. A few entries depend on what the user can
 * do in ANY of their branches, and the server answers that with its own signal. For those tuples the
 * signal replaces the session check once it answered; while it loads, when it failed, without a tenant
 * or a user id, or for a single-branch user, the session check stays (never more than before). The
 * answer is per branch AND user (S6: a shared terminal never hands one user's answer to the next). The
 * routes stay the authority.
 *
 * - read:InterBranchBalance → GET /inter-branch/store-credit/access `canRead` (handoff 76 §9.8).
 */
import type { AppAction, AppSubject } from '@/features/auth/interfaces/auth.types'
import {
  interBranchAccessScope,
  loadInterBranchAccess,
  peekInterBranchAccess,
  type InterBranchAccessScope,
} from '@/features/inter-branch/composables/interBranchAccess'
import type { PermissionRequirement, PermissionTuple } from './navigation.types'

/** Who is asking: the session branch, the user and (when known) their branches. */
export interface ServerAccessScope {
  readonly tenantId?: string | null
  readonly userId?: string | null
  /** Known branch list; one or none → nothing beyond the session, so no signal is asked. */
  readonly memberships?: readonly unknown[] | null
}

/** Store-agnostic: the scope from any auth-store-shaped object (menu predicate and route guard). */
export function serverAccessScopeOf(store: {
  readonly currentTenantId?: string | null
  readonly currentTenant?: { readonly id: string } | null
  readonly user?: { readonly id: string } | null
  readonly memberships?: readonly unknown[] | null
}): ServerAccessScope {
  return {
    tenantId: store.currentTenantId || store.currentTenant?.id,
    userId: store.user?.id,
    memberships: store.memberships,
  }
}

interface ServerAccessSignal {
  /** `null` = this user does not ask on this branch: the session check. */
  scope: (scope: ServerAccessScope) => InterBranchAccessScope | null
  /** Reactive; `undefined` = no answer yet (or it failed): keep the session check. */
  peek: (scope: InterBranchAccessScope) => boolean | undefined
  /** Waits (bounded) for the answer; `undefined` when it failed. */
  load: (scope: InterBranchAccessScope) => Promise<boolean | undefined>
}

const SIGNALS: Readonly<Record<string, ServerAccessSignal>> = {
  'read:InterBranchBalance': {
    scope: interBranchAccessScope,
    peek: (scope) => peekInterBranchAccess(scope)?.canRead,
    load: async (scope) => (await loadInterBranchAccess(scope))?.canRead,
  },
}

const keyOf = (action: AppAction, subject: AppSubject) => `${action}:${subject}`

/** The server's answer for a tuple, `undefined` when the session check applies. */
export function serverAccessFor(action: AppAction, subject: AppSubject, scope: ServerAccessScope): boolean | undefined {
  const signal = SIGNALS[keyOf(action, subject)]
  if (!signal) return undefined
  const signalScope = signal.scope(scope)
  return signalScope ? signal.peek(signalScope) : undefined
}

function tuplesOf(permission: PermissionRequirement): readonly PermissionTuple[] {
  return permission.length === 0 || Array.isArray(permission[0])
    ? (permission as readonly PermissionTuple[])
    : [permission as PermissionTuple]
}

/** For the route guard: wait for every server signal a requirement uses, so a direct URL is decided by it. */
export async function ensureServerAccess(
  permission: PermissionRequirement | undefined,
  scope: ServerAccessScope,
): Promise<void> {
  if (!permission) return
  const loads = tuplesOf(permission)
    .map(([action, subject]) => SIGNALS[keyOf(action, subject)])
    .filter((signal): signal is ServerAccessSignal => !!signal)
    .flatMap((signal) => {
      const signalScope = signal.scope(scope)
      return signalScope ? [signal.load(signalScope).catch(() => undefined)] : []
    })
  if (loads.length > 0) await Promise.all(loads)
}
