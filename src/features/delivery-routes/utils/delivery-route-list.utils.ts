/**
 * delivery-route-list.utils.ts — Pure helpers for the manager route listing.
 *
 * The backend returns the full flat route list, so search, status filter,
 * sorting and pagination all run client-side over that array. Nothing here
 * touches Vue, the network or the clock beyond the provided ISO strings.
 */

import { format, isSameDay } from 'date-fns'
import type { PaginatedResponse, SortingParam } from '@/core/shared/types/table.types'
import { DELIVERY_ROUTE_COPY } from '../copy'
import type {
  DeliveryRouteResponseDto,
  DeliveryRouteStatus,
} from '../interfaces/delivery-route.types'

export type DeliveryRouteStatusFilter = DeliveryRouteStatus | 'ALL'

export const DELIVERY_ROUTE_STATUS_ORDER: readonly DeliveryRouteStatus[] = [
  'DRAFT',
  'ACTIVE',
  'COMPLETED',
  'CANCELLED',
]

const MONTHS_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const

/** The DTO has no createdAt; the ROUTE_CREATED timeline event carries it. */
export function getRouteCreatedAt(route: DeliveryRouteResponseDto): string | null {
  return route.timeline.find((event) => event.type === 'ROUTE_CREATED')?.at ?? null
}

/** "13 oct" in local time, independent of the runtime's Intl month data. */
function formatDayMonth(iso: string): string | null {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`
}

/**
 * "09:40" when the instant falls on the same local day as `now`, otherwise
 * "13 oct, 09:40". Null for missing or invalid values.
 */
export function formatRouteMoment(iso: string | null, now: Date): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const time = format(date, 'HH:mm')
  return isSameDay(date, now) ? time : `${formatDayMonth(iso)}, ${time}`
}

/** "Menos de 1 min", "45 min", "2 h", "1 h 20 min" from whole elapsed minutes. */
export function formatDurationMinutes(minutes: number): string {
  const total = Math.max(0, Math.floor(minutes))
  if (total < 1) return 'Menos de 1 min'
  if (total < 60) return `${total} min`
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (hours >= 24) {
    // A stale route would read "496 h 2 min"; days are what a person counts.
    const days = Math.floor(hours / 24)
    const leftover = hours % 24
    return leftover === 0 ? `${days} d` : `${days} d ${leftover} h`
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Whole minutes between two instants, never negative. */
export function minutesBetween(start: Date, end: Date): number {
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60_000))
}

/** "Ruta del 13 oct"; an unknown creation date reads "Ruta sin fecha" (ids are never shown). */
export function buildRouteTitle(route: DeliveryRouteResponseDto): string {
  const createdAt = getRouteCreatedAt(route)
  const day = createdAt ? formatDayMonth(createdAt) : null
  return day ? `Ruta del ${day}` : 'Ruta sin fecha'
}

/** The `occupiedRoute` of an eligible-sales row (handoff 48 §5 adds createdAt + driver). */
export interface OccupiedRouteRef {
  id: string
  status: string
  createdAt?: string | null
  driver?: { id: string; name: string } | null
}

/**
 * Audit ENVIOS-27: «En la ruta de Juan (5 dic)» for a sale another route holds. Null when the
 * payload has no creation date (older backends), so the caller keeps its status copy.
 */
export function formatOccupiedRouteReason(route: OccupiedRouteRef | null | undefined): string | null {
  const day = route?.createdAt ? formatDayMonth(route.createdAt) : null
  if (!route || !day) return null
  const copy = DELIVERY_ROUTE_COPY.eligibleSales
  const driver = route.driver?.name?.trim()
  return driver
    ? copy.reasonOccupiedNamed.replace('{driver}', driver).replace('{date}', day)
    : copy.reasonOccupiedNoDriver.replace('{date}', day)
}

/**
 * Human identifier derived in the front (the backend has no folio):
 * "Ruta del 13 oct · Juan Pérez". An unassigned route reads "Sin repartidor".
 */
export function buildRouteDisplayName(route: DeliveryRouteResponseDto): string {
  return `${buildRouteTitle(route)} · ${route.driver?.name ?? 'Sin repartidor'}`
}

/** Unique customer names in stop order; stops without customer are skipped. */
export function getRouteCustomers(route: DeliveryRouteResponseDto): string[] {
  const names: string[] = []
  for (const stop of route.stops) {
    const name = stop.customer?.name
    if (name && !names.includes(name)) names.push(name)
  }
  return names
}

/**
 * What keeps a draft from starting: no stops, no driver. Other statuses are
 * past that point and carry no issues. Shown beside the badge as "⚠ 1 aviso".
 */
export function getRouteIssues(route: DeliveryRouteResponseDto): string[] {
  if (route.status !== 'DRAFT') return []
  const issues: string[] = []
  if (route.stops.length === 0) issues.push('Sin paradas')
  if (!route.driver) issues.push('Sin repartidor')
  return issues
}

export const routeAvisoLabel = (count: number): string => `${count} ${count === 1 ? 'aviso' : 'avisos'}`

export interface DeliveryRouteProgress {
  completed: number
  total: number
  /** Rounded 0–100; 0 when the route has no stops. */
  percent: number
}

export function getRouteProgress(route: DeliveryRouteResponseDto): DeliveryRouteProgress {
  const total = route.stops.length
  const completed = route.stops.filter((stop) => stop.status === 'COMPLETED').length
  return { completed, total, percent: total === 0 ? 0 : Math.round((completed / total) * 100) }
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/**
 * Case- and accent-insensitive search over the display name, id, driver,
 * customers, sale folios and notes. A blank query matches every route.
 */
export function matchesRouteSearch(route: DeliveryRouteResponseDto, query: string): boolean {
  const needle = normalize(query.trim())
  if (!needle) return true
  const haystack = [
    buildRouteDisplayName(route),
    route.id,
    route.driver?.name ?? '',
    route.notes ?? '',
    ...getRouteCustomers(route),
    ...route.stops.map((stop) => stop.saleFolio ?? ''),
  ]
  return haystack.some((value) => normalize(value).includes(needle))
}

export function countRoutesByStatus(
  rows: readonly DeliveryRouteResponseDto[],
): Record<DeliveryRouteStatusFilter, number> {
  const counts: Record<DeliveryRouteStatusFilter, number> = {
    ALL: rows.length,
    DRAFT: 0,
    ACTIVE: 0,
    COMPLETED: 0,
    CANCELLED: 0,
  }
  for (const row of rows) counts[row.status] += 1
  return counts
}

type SortValue = string | number | null

const SORT_ACCESSORS: Record<string, (route: DeliveryRouteResponseDto) => SortValue> = {
  createdAt: (route) => getRouteCreatedAt(route),
  startedAt: (route) => route.startedAt,
  completedAt: (route) => route.completedAt ?? route.cancelledAt,
  driver: (route) => (route.driver ? normalize(route.driver.name) : null),
  progress: (route) => getRouteProgress(route).percent,
  status: (route) => DELIVERY_ROUTE_STATUS_ORDER.indexOf(route.status),
}

/**
 * Stable sort by the first known sorting column. Null values always go last,
 * in both directions. Unknown columns keep the input order. Never mutates.
 */
export function sortDeliveryRoutes(
  rows: readonly DeliveryRouteResponseDto[],
  sorting: readonly SortingParam[] | undefined,
): DeliveryRouteResponseDto[] {
  const rule = sorting?.find((entry) => entry.id in SORT_ACCESSORS)
  if (!rule) return [...rows]
  const accessor = SORT_ACCESSORS[rule.id]!
  const direction = rule.desc ? -1 : 1
  return rows
    .map((row, index) => ({ row, index, value: accessor(row) }))
    .sort((a, b) => {
      if (a.value === b.value) return a.index - b.index
      if (a.value === null) return 1
      if (b.value === null) return -1
      return (a.value < b.value ? -1 : 1) * direction
    })
    .map(({ row }) => row)
}

export interface DeliveryRouteListQuery {
  status: DeliveryRouteStatusFilter
  search: string
  sorting: readonly SortingParam[] | undefined
  pageIndex: number
  pageSize: number
}

/** Status filter → search → sort → page slice, in that order. */
export function queryDeliveryRoutes(
  rows: readonly DeliveryRouteResponseDto[],
  query: DeliveryRouteListQuery,
): PaginatedResponse<DeliveryRouteResponseDto> {
  const filtered = rows.filter(
    (row) =>
      (query.status === 'ALL' || row.status === query.status) &&
      matchesRouteSearch(row, query.search),
  )
  const sorted = sortDeliveryRoutes(filtered, query.sorting)
  const start = query.pageIndex * query.pageSize
  return {
    data: sorted.slice(start, start + query.pageSize),
    pagination: {
      pageIndex: query.pageIndex,
      pageSize: query.pageSize,
      totalCount: sorted.length,
      pageCount: Math.ceil(sorted.length / query.pageSize) || 1,
    },
  }
}
