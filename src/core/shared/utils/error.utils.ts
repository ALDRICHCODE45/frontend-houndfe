import type { AxiosError } from 'axios'

export interface DomainApiError {
  statusCode?: number
  /**
   * Domain error CODE (e.g. `TIME_OFF_INVALID_TRANSITION`,
   * `TIME_OFF_INVALID_DATE_RANGE`, `SAT_KEY_NOT_FOUND`).
   * Also matches Nest class-validator envelopes which use `'Bad Request'`.
   */
  error?: string
  /**
   * Domain envelope message (single string). NOTE: Nest class-validator
   * envelopes send `message: string[]` — callers that want array-safe
   * handling should route through {@link normalizeApiError}, which
   * accepts `unknown` and joins arrays. The type stays `string` here
   * to preserve back-compat with the existing POS consumers that
   * call `.toLowerCase()` on `response.message`.
   */
  message?: string
  timestamp?: string
}

export interface NormalizedApiError {
  message: string
  /**
   * Domain error code (when the backend sends one). Used by callers
   * to dispatch on `TIME_OFF_INVALID_TRANSITION` etc.
   */
  code?: string
}

/** Shared voseo fallback used when no domain code nor caller fallback applies.
 *  Re-used by feature modules (e.g. {@link resolveDomainErrorMessage}) so the
 *  defensive string stays in ONE place. */
export const DEFAULT_FALLBACK = 'No pudimos completar la operación.'

export const PERMISSION_DENIED_MESSAGE =
  'Tu rol no tiene permiso para hacer esto. Pide a un administrador que te lo asigne.'
export const TOO_MANY_REQUESTS_MESSAGE =
  'Demasiados intentos. Espera un momento y vuelve a intentarlo.'
export const EMAIL_ALREADY_EXISTS_MESSAGE = 'Ese correo ya lo usa otro usuario.'

/** Copy for domain codes that arrive without a usable message. */
const CODE_MESSAGES: Record<string, string> = {
  INSUFFICIENT_PERMISSIONS: PERMISSION_DENIED_MESSAGE,
  EMAIL_ALREADY_EXISTS: EMAIL_ALREADY_EXISTS_MESSAGE,
}

type Translation = [RegExp, (match: RegExpMatchArray) => string]

/**
 * English framework/domain texts the backend still sends (audit §3.1) mapped to
 * Spanish. Matched against the whole message (after an optional `field: `
 * prefix), so Spanish or unknown messages are never rewritten.
 */
const TRANSLATIONS: Translation[] = [
  [/^(insufficient permissions|forbidden resource|forbidden)\.?$/i, () => PERMISSION_DENIED_MESSAGE],
  [/^(throttlerexception: )?too many requests\.?$/i, () => TOO_MANY_REQUESTS_MESSAGE],
  [/^invalid enum value\b/i, () => 'Elige una opción válida de la lista.'],
  [
    /^invalid relation reference\.?$/i,
    () => 'No se puede completar porque este registro está ligado a otros datos, como ventas o movimientos.',
  ],
  [/^invalid uuid\.?$/i, () => 'Falta elegir una opción o la que elegiste ya no existe.'],
  [/^required\.?$/i, () => 'Completa los campos obligatorios.'],
  [/^invalid email\.?$/i, () => 'Escribe un correo electrónico válido.'],
  [
    /^string must contain at least (\d+) character\(s\)\.?$/i,
    (m) => (m[1] === '1' ? 'Este campo es obligatorio.' : `Debe tener al menos ${m[1]} caracteres.`),
  ],
  [/^string must contain at most (\d+) character\(s\)\.?$/i, (m) => `Debe tener como máximo ${m[1]} caracteres.`],
  [/^EMAIL_ALREADY_EXISTS$/, () => EMAIL_ALREADY_EXISTS_MESSAGE],
  [/^role (".*") already exists\.?$/i, (m) => `Ya existe un rol llamado ${m[1]}.`],
  [/^sku (".*") already exists\.?$/i, (m) => `Ya existe un producto con el SKU ${m[1]}.`],
  [/^barcode (".*") already exists\.?$/i, (m) => `Ya existe un producto con el código de barras ${m[1]}.`],
  [
    /^employee number (".*") already exists( in this tenant)?\.?$/i,
    (m) => `El número de colaborador ${m[1]} ya está en uso en esta sucursal.`,
  ],
  [/^[\w "'.-]+ already exists\.?$/i, () => 'Ya existe un registro con esos datos.'],
]

// `documentType: Invalid enum value…` — zod-style path prefix.
const FIELD_PREFIX = /^[\w.[\]]+:\s+/

function matchTranslation(text: string): string | null {
  for (const [pattern, render] of TRANSLATIONS) {
    const match = text.match(pattern)
    if (match) return render(match)
  }
  return null
}

/**
 * Returns the Spanish copy for a known English server message, or the message
 * unchanged. Pure; safe to call on any string.
 */
export function translateServerMessage(message: string): string {
  const text = message.trim()
  const direct = matchTranslation(text)
  if (direct !== null) return direct
  const prefix = text.match(FIELD_PREFIX)
  if (prefix) {
    const unprefixed = matchTranslation(text.slice(prefix[0].length))
    if (unprefixed !== null) return unprefixed
  }
  return message
}

function readStatus(errObj: Record<string, unknown>, data: Record<string, unknown> | undefined): number | undefined {
  const response = errObj.response as Record<string, unknown> | undefined
  if (typeof response?.status === 'number') return response.status
  return typeof data?.statusCode === 'number' ? data.statusCode : undefined
}

function sanitizeFallback(fallback: string | undefined): string {
  if (typeof fallback !== 'string') return DEFAULT_FALLBACK
  const trimmed = fallback.trim()
  return trimmed.length > 0 ? fallback : DEFAULT_FALLBACK
}

/**
 * Pure, defensive normalizer for API errors. Handles BOTH backend
 * envelope shapes:
 *
 *   1. Domain:  { statusCode, error (CODE), message: string, timestamp }
 *   2. Nest:    { statusCode: 400, message: string[], error: 'Bad Request' }
 *
 * Contract:
 *   - NEVER throws. Returns `{ message: fallback }` on any malformed input.
 *   - Always returns a non-empty `message`.
 *   - Exposes the backend `error` code (when present and a non-empty
 *     string) so consumers can map specific cases like the 409
 *     `TIME_OFF_INVALID_TRANSITION`.
 *   - Joins Nest `string[]` messages with a single space so the UI
 *     never shows `[object Object]` or a raw array. (Validator
 *     messages are already complete sentences — joining with `'. '`
 *     would create `..` artifacts.)
 *   - Filters out non-string entries from `string[]` messages before
 *     joining, so a malformed payload still produces a sensible string.
 */
export function normalizeApiError(
  err: unknown,
  fallback?: string,
): NormalizedApiError {
  const safeFallback = sanitizeFallback(fallback)

  // null / undefined / non-object → fallback only
  if (err === null || err === undefined || typeof err !== 'object') {
    return { message: safeFallback }
  }

  const errObj = err as Record<string, unknown>

  // Find a backend envelope. The contract ONLY trusts `response.data`
  // (axios shape) — never the top-level `err.message`, which is usually
  // a low-level string like 'Network Error' or 'Request failed' that
  // would be confusing to surface to end users.
  const response = errObj.response as Record<string, unknown> | undefined
  const rawData = response?.data
  const data: Record<string, unknown> | undefined =
    rawData !== null && rawData !== undefined && typeof rawData === 'object'
      ? (rawData as Record<string, unknown>)
      : undefined

  // No backend envelope (network failure, non-Axios error, malformed
  // payload) → safe fallback only.
  if (data === undefined) {
    return { message: safeFallback }
  }

  // ── extract code (must be a non-empty trimmed string) ──
  const rawCode = data.error
  let code: string | undefined
  if (typeof rawCode === 'string' && rawCode.trim().length > 0) {
    code = rawCode
  }

  // A rate limit is never the user's fault, whatever the body says (§3.13).
  if (readStatus(errObj, data) === 429) {
    return code !== undefined
      ? { message: TOO_MANY_REQUESTS_MESSAGE, code }
      : { message: TOO_MANY_REQUESTS_MESSAGE }
  }

  // ── extract message (string | string[] | anything else) ──
  const rawMessage = data.message
  let message: string | undefined

  if (typeof rawMessage === 'string' && rawMessage.trim().length > 0) {
    message = translateServerMessage(rawMessage)
  } else if (Array.isArray(rawMessage)) {
    const parts = rawMessage.filter(
      (entry): entry is string =>
        typeof entry === 'string' && entry.trim().length > 0,
    )
    if (parts.length > 0) {
      // Nest class-validator messages are already complete sentences
      // (most end with '.') — join with a single space to avoid
      // double-period artifacts. Translated entries can repeat
      // (two `Invalid uuid`), so keep each sentence once.
      message = [...new Set(parts.map(translateServerMessage))].join(' ')
    }
  }

  if (message !== undefined) {
    return code !== undefined ? { message, code } : { message }
  }

  // envelope present but no usable message → keep the code if any
  return code !== undefined
    ? { message: CODE_MESSAGES[code] ?? safeFallback, code }
    : { message: safeFallback }
}

/**
 * Back-compat wrapper. Existing POS callers pass `AxiosError<DomainApiError>`
 * and rely on getting back a single string for the toast `description:`.
 *
 * Delegates to {@link normalizeApiError} and returns its `.message`,
 * preserving the original `(error, fallback?) → string` signature so
 * the 5 POS files / 9 call-sites stay green.
 */
export function mapDomainError(
  error: AxiosError<DomainApiError>,
  fallback = DEFAULT_FALLBACK,
): string {
  return normalizeApiError(error, fallback).message
}
