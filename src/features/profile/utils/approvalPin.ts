import type { AppAction, AppSubject } from '@/features/auth/interfaces/auth.types'

/** Spanish messages of `PUT /pos-settings/approval-pin` errors (handoff 44 §3). Never echoes a secret. */

export interface ApprovalPinErrorView {
  field: 'currentPassword' | null
  message: string
}

export function retryAfterText(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return 'unos minutos'
  const minutes = Math.max(1, Math.ceil(seconds / 60))
  return minutes === 1 ? '1 minuto' : `${minutes} minutos`
}

export function approvalPinErrorMessage(error: unknown): ApprovalPinErrorView {
  const response = (error as { response?: { status?: unknown; data?: Record<string, unknown> } } | null)?.response
  const status = response?.status
  const data = response?.data ?? {}
  if (status === 422 && data.error === 'CURRENT_PASSWORD_INVALID') {
    return { field: 'currentPassword', message: 'La contraseña no es correcta.' }
  }
  if (status === 429 && data.code === 'APPROVAL_PIN_PASSWORD_RATE_LIMITED') {
    const wait = retryAfterText(typeof data.retryAfter === 'number' ? data.retryAfter : null)
    return { field: null, message: `Demasiadas contraseñas incorrectas. Intenta de nuevo en ${wait}.` }
  }
  if (status === 400) {
    return { field: null, message: 'Revisa los datos: la contraseña es obligatoria y el PIN lleva de 4 a 6 dígitos.' }
  }
  return { field: null, message: 'No se pudo guardar el PIN. Revisa tu conexión e intenta de nuevo.' }
}

/**
 * customer-credit T2: what the personal PIN authorizes, per permission (never per role). The PIN of
 * `GET`/`PUT /pos-settings/approval-pin` opens with any of the three (handoff 44 §3, 70 §8.2, 72 §5.2).
 */
const APPROVAL_SCOPES: ReadonlyArray<{ action: AppAction; subject: AppSubject; label: string }> = [
  { action: 'validate', subject: 'PriceOverride', label: 'precios y descuentos manuales que bajan más del límite' },
  { action: 'approve', subject: 'ReservedStockOverride', label: 'la venta de stock apartado' },
  { action: 'approve', subject: 'CreditLimitOverride', label: 'las ventas a crédito sobre el límite o con deuda vencida' },
]

type UserCan = (action: AppAction, subject: AppSubject) => boolean

export function approvalScopes(userCan: UserCan): string[] {
  return APPROVAL_SCOPES.filter((scope) => userCan(scope.action, scope.subject)).map((scope) => scope.label)
}

export function canSetApprovalPin(userCan: UserCan): boolean {
  return approvalScopes(userCan).length > 0
}

/** «a», «a y b», «a, b y c». */
export function joinScopes(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? ''
  return `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`
}
