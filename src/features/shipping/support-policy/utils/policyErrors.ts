// policyErrors — reads a failed PUT /shipping/support-policy (handoff 40):
//   400 SUPPORT_POLICY_INVALID {field, rule}       → Spanish message under the field
//   409 POLICY_VERSION_CONFLICT {currentVersion, current} → rebase or discard
//   403                                            → the missing permission
// The extra fields are read from `details` and, as a fallback, from the top of the body.
// The preview reports draft errors with the same paths prefixed `policy.` (handoff 40 §6).

import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import type { SupportPolicyBody, SupportPolicyInvalidRule, SupportPolicyView } from '../interfaces/support-policy.types'
import { RULE_FIELDS, RULE_TITLES } from './policyDraft'

export type PublishErrorOutcome =
  | { kind: 'invalid'; fieldKey: string | null; message: string }
  | { kind: 'conflict'; currentVersion: number; current: SupportPolicyView }
  | { kind: 'forbidden'; message: string }
  | { kind: 'unknown'; message: string }

const RULE_TEXT: Record<SupportPolicyInvalidRule, string> = {
  EMPTY: 'agrega al menos una regla o deja «Sin apoyo».',
  NONE_NOT_ALONE: '«Sin apoyo» no puede ir junto con otras reglas.',
  DUPLICATE_TYPE: 'hay dos reglas del mismo tipo.',
  OUT_OF_RANGE: 'el valor está fuera del rango permitido.',
  NEGATIVE: 'no puede ser negativo.',
  REQUIRED: 'falta este valor.',
}

const FIELD_LABELS: Record<string, string> = {
  rules: 'Reglas',
  appliesTo: 'Aplica a',
  'appliesTo.carrier': 'Aplica a paquetería',
  'appliesTo.ownRouteSurcharge': 'Aplica al recargo de reparto propio',
  maxPerOrderCents: 'Tope por pedido',
  botEscalation: 'Chatbot',
  'botEscalation.orderTotalAboveCents': 'Chatbot, si el pedido supera',
  'botEscalation.supportAboveCents': 'Chatbot, si el apoyo supera',
  note: 'Nota',
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

/** `details` of the error body merged over its top level. */
function readExtras(err: unknown): Record<string, unknown> {
  const data = asRecord(asRecord(asRecord(err)?.response)?.data) ?? {}
  return { ...data, ...asRecord(data.details) }
}

/** `rules[1].percent` / `rules.1.percent` → `rule:PERCENT_OF_COST:percent` (by the body that was sent). */
function resolveField(field: string, sent: SupportPolicyBody): { fieldKey: string | null; label: string } {
  const match = /^rules(?:\[(\d+)\]|\.(\d+))(?:\.(\w+))?$/.exec(field)
  if (match) {
    const rule = sent.rules[Number(match[1] ?? match[2])]
    if (!rule || rule.type === 'NONE') return { fieldKey: 'rules', label: 'Reglas' }
    const title = RULE_TITLES[rule.type]
    const sub = match[3]
    // Only a field with an input on screen gets its own message; `type` and the like go to the list.
    return { fieldKey: sub && RULE_FIELDS[rule.type].includes(sub) ? `rule:${rule.type}:${sub}` : 'rules', label: title }
  }
  if (field in FIELD_LABELS) return { fieldKey: field, label: FIELD_LABELS[field]! }
  return { fieldKey: null, label: 'La política' }
}

function invalidMessage(extras: Record<string, unknown>, field: string, sent: SupportPolicyBody) {
  const rule = typeof extras.rule === 'string' && extras.rule in RULE_TEXT ? (extras.rule as SupportPolicyInvalidRule) : null
  const { fieldKey, label } = resolveField(field, sent)
  return { fieldKey, message: `${label}: ${rule ? RULE_TEXT[rule] : 'revisa este valor.'}` }
}

/**
 * A failed preview: a draft error (`policy.<path>`) lands under its field like a
 * publish error; a sample error has no field. `null` when it is not a 400
 * SUPPORT_POLICY_INVALID (the card then offers a plain retry).
 */
export function mapPreviewError(err: unknown, sent: SupportPolicyBody | undefined): { fieldKey: string | null; message: string } | null {
  const envelope = readApiErrorEnvelope(err)
  if (envelope.status !== 400 || envelope.code !== 'SUPPORT_POLICY_INVALID') return null
  const extras = readExtras(err)
  const field = typeof extras.field === 'string' ? extras.field : ''
  if (field.startsWith('policy.') && sent) return invalidMessage(extras, field.slice('policy.'.length), sent)
  return { fieldKey: null, message: 'Revisa el pedido de prueba: cantidades de 1 a 10,000 y montos sin negativos.' }
}

export function mapPublishError(err: unknown, sent: SupportPolicyBody): PublishErrorOutcome {
  const envelope = readApiErrorEnvelope(err)
  const extras = readExtras(err)
  if (envelope.status === 409 && envelope.code === 'POLICY_VERSION_CONFLICT') {
    const current = asRecord(extras.current) as SupportPolicyView | null
    const currentVersion = typeof extras.currentVersion === 'number' ? extras.currentVersion : current?.version
    if (current && typeof currentVersion === 'number') return { kind: 'conflict', currentVersion, current }
  }
  if (envelope.status === 400 && envelope.code === 'SUPPORT_POLICY_INVALID') {
    const field = typeof extras.field === 'string' ? extras.field : ''
    return { kind: 'invalid', ...invalidMessage(extras, field, sent) }
  }
  if (envelope.status === 403) {
    return { kind: 'forbidden', message: 'Necesitas el permiso «Administrar apoyo de envío» para publicar.' }
  }
  if (envelope.status === 400) return { kind: 'unknown', message: 'No se pudo publicar. Revisa los valores e intenta de nuevo.' }
  if (envelope.status === null) return { kind: 'unknown', message: 'No se pudo publicar. Revisa tu conexión e intenta de nuevo.' }
  return { kind: 'unknown', message: 'No se pudo publicar. Intenta de nuevo.' }
}
