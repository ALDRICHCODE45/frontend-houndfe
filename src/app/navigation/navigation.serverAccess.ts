/**
 * navigation.serverAccess.ts — permissions the session cannot answer (linked-customers fix unit L13-F1).
 *
 * `/auth/me` carries the SESSION branch's permissions only. A few entries depend on what the user can
 * do in ANY of their branches, and the server answers that with its own signal. For those tuples the
 * signal replaces the session check once it answered; while it loads, when it failed, or without a
 * tenant, the session check stays (never more than before). The routes stay the authority.
 *
 * - read:InterBranchBalance → GET /inter-branch/store-credit/access `canRead` (handoff 76 §9.8).
 */
import type { AppAction, AppSubject } from '@/features/auth/interfaces/auth.types'
import {
  loadInterBranchAccess,
  peekInterBranchAccess,
} from '@/features/inter-branch/composables/interBranchAccess'
import type { PermissionRequirement, PermissionTuple } from './navigation.types'

interface ServerAccessSignal {
  /** Reactive; `undefined` = no answer yet (or it failed): keep the session check. */
  peek: (tenantId: string) => boolean | undefined
  /** Waits (bounded) for the answer; `undefined` when it failed. */
  load: (tenantId: string) => Promise<boolean | undefined>
}

const SIGNALS: Readonly<Record<string, ServerAccessSignal>> = {
  'read:InterBranchBalance': {
    peek: (tenantId) => peekInterBranchAccess(tenantId)?.canRead,
    load: async (tenantId) => (await loadInterBranchAccess(tenantId))?.canRead,
  },
}

const keyOf = (action: AppAction, subject: AppSubject) => `${action}:${subject}`

/** The server's answer for a tuple, `undefined` when the session check applies. */
export function serverAccessFor(action: AppAction, subject: AppSubject, tenantId: string | null | undefined): boolean | undefined {
  if (!tenantId) return undefined
  return SIGNALS[keyOf(action, subject)]?.peek(tenantId)
}

function tuplesOf(permission: PermissionRequirement): readonly PermissionTuple[] {
  return permission.length === 0 || Array.isArray(permission[0])
    ? (permission as readonly PermissionTuple[])
    : [permission as PermissionTuple]
}

/** For the route guard: wait for every server signal a requirement uses, so a direct URL is decided by it. */
export async function ensureServerAccess(
  permission: PermissionRequirement | undefined,
  tenantId: string | null | undefined,
): Promise<void> {
  if (!permission || !tenantId) return
  const loads = tuplesOf(permission)
    .map(([action, subject]) => SIGNALS[keyOf(action, subject)])
    .filter((signal): signal is ServerAccessSignal => !!signal)
    .map((signal) => signal.load(tenantId).catch(() => undefined))
  if (loads.length > 0) await Promise.all(loads)
}
