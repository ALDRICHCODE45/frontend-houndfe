/**
 * S7 (doc 80 §3.4; board 07 states 1–3): «Continuar en Sucursal Norte».
 *
 * - One click = one `POST /auth/refresh { refreshToken, targetTenantId }` (backend decision
 *   2026-12-15: it works even when the access token already expired, unlike switch-tenant); a
 *   click while it runs does nothing.
 * - Called directly (not through the store, which ends the session on a network error): a failure
 *   keeps the session untouched so «Reintentar» works. A move to nowhere never switches.
 * - On success the new tokens are kept, the memberships are re-read (the destination may be new for
 *   this session; best effort) and the page reloads. The arrival is remembered for the notice
 *   «Ahora estás en Norte» after the reload.
 */
import { ref } from 'vue'
import type { MembershipMovedInfo } from '../services/membership-moved'

export type MovedSwitchPhase = 'notice' | 'switching' | 'failed'

export interface MovedSwitchDeps {
  /** Exchanges the session for the target branch (the refresh with `targetTenantId`). */
  switchTenant: (tenantId: string) => Promise<{ accessToken: string; refreshToken: string }>
  applyTokens: (accessToken: string, refreshToken: string) => void
  refreshProfile: () => Promise<unknown>
  originName: () => string | null
  reload: () => void
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
}

export interface MovedArrival {
  fromName: string | null
  toName: string | null
  roleNames: string[]
}

const ARRIVAL_KEY = 'hf:membership-moved-arrival'

export function writeMovedArrival(storage: MovedSwitchDeps['storage'], arrival: MovedArrival): void {
  try {
    storage?.setItem(ARRIVAL_KEY, JSON.stringify(arrival))
  } catch {
    /* storage full or blocked: the arrival notice is a courtesy */
  }
}

/** Reads (without removing) what the last move switch left. */
export function readMovedArrival(storage: MovedSwitchDeps['storage']): MovedArrival | null {
  try {
    const raw = storage?.getItem(ARRIVAL_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<MovedArrival>
    const name = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null)
    const roles = Array.isArray(parsed.roleNames) ? parsed.roleNames.filter((role): role is string => typeof role === 'string' && role.trim().length > 0) : []
    return { fromName: name(parsed.fromName), toName: name(parsed.toName), roleNames: roles }
  } catch {
    return null
  }
}

/** Forgets the arrival (it was shown). */
export function forgetMovedArrival(storage: MovedSwitchDeps['storage']): void {
  try {
    storage?.removeItem(ARRIVAL_KEY)
  } catch {
    /* ignore */
  }
}

/** Review R3-004: `window.sessionStorage` itself throws where the browser blocks storage. */
export function safeSessionStorage(): MovedSwitchDeps['storage'] {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

/** «Cajero», «Cajero y Vendedor», «A, B y C». */
export function joinRoleNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/** «Sucursal Norte» → «Norte». */
export function shortBranch(name: string | null | undefined): string {
  const trimmed = (name ?? '').trim()
  if (!trimmed) return 'la otra sucursal'
  return trimmed.replace(/^sucursal\s+/i, '') || trimmed
}

const ZONE = 'America/Mexico_City'
const dayKey = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(date)

function whenWords(movedAt: string | null, now: Date): string | null {
  const date = movedAt ? new Date(movedAt) : null
  if (!date || Number.isNaN(date.getTime())) return null
  const time = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONE }).format(date)
  if (dayKey(date) === dayKey(now)) return `hoy a las ${time}`
  const day = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: ZONE }).format(date).replace('.', '')
  return `el ${day} a las ${time}`
}

/** «Laura Méndez te movió hoy a las 10:42. Desde ahora trabajas en Norte.» */
export function movedNoticeText(info: MembershipMovedInfo, now = new Date()): string {
  const when = whenWords(info.movedAt, now)
  const who = info.movedByName
  const first = who ? `${who} te movió${when ? ` ${when}` : ''}. ` : when ? `Te movieron ${when}. ` : ''
  return `${first}Desde ahora trabajas en ${shortBranch(info.tenantName)}.`
}

/** `source` may be a getter: the open notice follows a newer destination (review R4-003). */
export function useMembershipMovedSwitch(source: MembershipMovedInfo | (() => MembershipMovedInfo), deps: MovedSwitchDeps) {
  const current = () => (typeof source === 'function' ? source() : source)
  const phase = ref<MovedSwitchPhase>('notice')
  let busy = false

  async function continueToDestination(): Promise<void> {
    if (busy) return
    const info = current()
    const target = info.tenantId
    if (!target) {
      phase.value = 'failed'
      return
    }
    busy = true
    phase.value = 'switching'
    // Read before the switch: afterwards the session already names the new branch.
    const fromName = deps.originName()
    try {
      const tokens = await deps.switchTenant(target)
      deps.applyTokens(tokens.accessToken, tokens.refreshToken)
      try {
        await deps.refreshProfile()
      } catch {
        /* the reload reads the session again; the names can wait */
      }
      writeMovedArrival(deps.storage, { fromName, toName: info.tenantName, roleNames: info.roleNames })
      deps.reload()
    } catch {
      phase.value = 'failed'
    } finally {
      busy = false
    }
  }

  return { phase, continueToDestination }
}
