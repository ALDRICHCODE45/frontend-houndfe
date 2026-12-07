/**
 * Driver mission card derivation: the pure view model behind one card of the
 * driver's "Mis rutas activas" list and the workload summary above it.
 *
 * The target stop reuses the cockpit selection (`deriveDriverRouteCockpit`)
 * so the list and the route cockpit always point at the same stop.
 */
import { formatAddress } from '@/core/shared/utils/formatAddress'
import { deriveDriverRouteCockpit } from '../composables/cockpit/useDriverRouteCockpit'
import type { DeliveryRouteResponseDto } from '../interfaces/delivery-route.types'
import {
  buildRouteTitle,
  formatDurationMinutes,
  formatRouteMoment,
  getRouteProgress,
  minutesBetween,
  type DeliveryRouteProgress,
} from './delivery-route-list.utils'

interface DriverRouteMissionTarget {
  heading: 'Parada en curso' | 'Parada actual'
  /** 1-based position of the stop in the route. */
  position: number
  customer: string
  folio: string | null
  address: string | null
}

export interface DriverRouteMission {
  title: string
  startedAtLabel: string | null
  elapsedLabel: string | null
  progress: DeliveryRouteProgress
  progressLabel: string
  skippedLabel: string | null
  target: DriverRouteMissionTarget | null
  doneLabel: string | null
  notes: string | null
  ctaLabel: 'Continuar ruta' | 'Iniciar ruta' | 'Ver ruta'
}

export interface DriverRouteMissionOptions {
  /** canStartDeliveryRoute for this route and user (the caller owns the permission check). */
  canStart?: boolean
}

function parseDate(iso: string | null): Date | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

/** "Recién iniciada", "45 min en ruta", "2 h en ruta", "1 h 20 min en ruta". */
function formatElapsed(startedAt: Date, now: Date): string {
  const minutes = minutesBetween(startedAt, now)
  return minutes < 1 ? 'Recién iniciada' : `${formatDurationMinutes(minutes)} en ruta`
}

/**
 * CTA (T7 / L11): only an ACTIVE route with a stop to attend is «Continuar ruta». A DRAFT route was
 * never started: «Iniciar ruta» when the start rule allows it, otherwise «Ver ruta».
 */
function missionCtaLabel(
  route: DeliveryRouteResponseDto,
  hasTarget: boolean,
  canStart: boolean,
): DriverRouteMission['ctaLabel'] {
  if (route.status === 'DRAFT') return canStart ? 'Iniciar ruta' : 'Ver ruta'
  return route.status === 'ACTIVE' && hasTarget ? 'Continuar ruta' : 'Ver ruta'
}

export function buildDriverRouteMission(
  route: DeliveryRouteResponseDto,
  now: Date,
  options: DriverRouteMissionOptions = {},
): DriverRouteMission {
  const startedAt = parseDate(route.startedAt)
  const progress = getRouteProgress(route)
  const skipped = route.stops.filter((stop) => stop.status === 'SKIPPED').length
  const { currentStop } = deriveDriverRouteCockpit(route)

  const target: DriverRouteMissionTarget | null = currentStop
    ? {
        heading: currentStop.status === 'IN_PROGRESS' ? 'Parada en curso' : 'Parada actual',
        position: currentStop.sortOrder + 1,
        customer: currentStop.customer?.name ?? 'Cliente sin nombre',
        folio: currentStop.saleFolio,
        address: currentStop.shippingAddress ? formatAddress(currentStop.shippingAddress) || null : null,
      }
    : null

  const notes = route.notes?.trim() ?? ''

  return {
    title: buildRouteTitle(route),
    startedAtLabel: startedAt ? `Iniciada ${formatRouteMoment(route.startedAt, now)}` : null,
    elapsedLabel: startedAt ? formatElapsed(startedAt, now) : null,
    progress,
    progressLabel:
      progress.total === 0 ? 'Sin paradas' : `${progress.completed} de ${progress.total} entregadas`,
    skippedLabel: skipped === 0 ? null : `${skipped} ${skipped === 1 ? 'omitida' : 'omitidas'}`,
    target,
    doneLabel: target === null && progress.total > 0 ? 'Todas las paradas atendidas' : null,
    notes: notes.length > 0 ? notes : null,
    ctaLabel: missionCtaLabel(route, target !== null, options.canStart === true),
  }
}

/** "2 rutas · 7 paradas pendientes"; pending counts PENDING and IN_PROGRESS stops. */
export function summarizeDriverRoutes(routes: readonly DeliveryRouteResponseDto[]): string {
  const pending = routes.reduce(
    (acc, route) =>
      acc + route.stops.filter((stop) => stop.status === 'PENDING' || stop.status === 'IN_PROGRESS').length,
    0,
  )
  const routesLabel = `${routes.length} ${routes.length === 1 ? 'ruta' : 'rutas'}`
  const pendingLabel =
    pending === 0
      ? 'sin paradas pendientes'
      : `${pending} ${pending === 1 ? 'parada pendiente' : 'paradas pendientes'}`
  return `${routesLabel} · ${pendingLabel}`
}
