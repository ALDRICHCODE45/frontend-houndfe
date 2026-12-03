import { describe, expect, it } from 'vitest'
import { mapPreviewError, mapPublishError } from '../policyErrors'
import type { SupportPolicyBody, SupportPolicyView } from '../../interfaces/support-policy.types'

const body: SupportPolicyBody = {
  rules: [
    { type: 'PER_PIECE', amountCents: 12000, minUnitPriceCents: 50000 },
    { type: 'PERCENT_OF_COST', percent: 50 },
  ],
  appliesTo: { carrier: true, ownRouteSurcharge: true },
  maxPerOrderCents: 30000,
  botEscalation: { orderTotalAboveCents: null, supportAboveCents: null },
}

const current: SupportPolicyView = {
  id: 'p-3', version: 3, active: true, publishedAt: '2026-12-02T16:12:00.000Z', actor: { id: 'u-2', name: 'Óscar Méndez' },
  note: null, rules: [{ type: 'NONE' }], combine: 'MAX', appliesTo: { carrier: true, ownRouteSurcharge: true },
  maxPerOrderCents: null, botEscalation: { orderTotalAboveCents: null, supportAboveCents: null },
}

const httpError = (status: number, data: Record<string, unknown>) => ({ response: { status, data: { statusCode: status, ...data } } })

describe('mapPublishError (PUT /shipping/support-policy)', () => {
  it('400 SUPPORT_POLICY_INVALID on a rule field lands under that rule, in Spanish', () => {
    const err = httpError(400, { error: 'SUPPORT_POLICY_INVALID', message: 'x', details: { field: 'rules[1].percent', rule: 'OUT_OF_RANGE' } })
    expect(mapPublishError(err, body)).toEqual({
      kind: 'invalid',
      fieldKey: 'rule:PERCENT_OF_COST:percent',
      message: 'Porcentaje del costo de envío: el valor está fuera del rango permitido.',
    })
  })

  it('accepts dotted paths and the details at the top level of the body', () => {
    const err = httpError(400, { code: 'SUPPORT_POLICY_INVALID', field: 'rules.0.amountCents', rule: 'NEGATIVE' })
    expect(mapPublishError(err, body)).toMatchObject({ kind: 'invalid', fieldKey: 'rule:PER_PIECE:amountCents' })
  })

  it('maps the policy-level fields and rules', () => {
    const max = mapPublishError(httpError(400, { error: 'SUPPORT_POLICY_INVALID', details: { field: 'maxPerOrderCents', rule: 'NEGATIVE' } }), body)
    expect(max).toEqual({ kind: 'invalid', fieldKey: 'maxPerOrderCents', message: 'Tope por pedido: no puede ser negativo.' })
    const bot = mapPublishError(httpError(400, { error: 'SUPPORT_POLICY_INVALID', details: { field: 'botEscalation.supportAboveCents', rule: 'OUT_OF_RANGE' } }), body)
    expect(bot).toMatchObject({ kind: 'invalid', fieldKey: 'botEscalation.supportAboveCents' })
    const dup = mapPublishError(httpError(400, { error: 'SUPPORT_POLICY_INVALID', details: { field: 'rules', rule: 'DUPLICATE_TYPE' } }), body)
    expect(dup).toEqual({ kind: 'invalid', fieldKey: 'rules', message: 'Reglas: hay dos reglas del mismo tipo.' })
    const empty = mapPublishError(httpError(400, { error: 'SUPPORT_POLICY_INVALID', details: { field: 'rules', rule: 'EMPTY' } }), body)
    expect(empty).toMatchObject({ kind: 'invalid', fieldKey: 'rules', message: 'Reglas: agrega al menos una regla o deja «Sin apoyo».' })
  })

  it('409 POLICY_VERSION_CONFLICT keeps the current version to rebase on', () => {
    const err = httpError(409, { error: 'POLICY_VERSION_CONFLICT', details: { currentVersion: 3, current } })
    expect(mapPublishError(err, body)).toEqual({ kind: 'conflict', currentVersion: 3, current })
    const flat = httpError(409, { code: 'POLICY_VERSION_CONFLICT', currentVersion: 3, current })
    expect(mapPublishError(flat, body)).toEqual({ kind: 'conflict', currentVersion: 3, current })
  })

  it('403 and anything else become a message, never the backend text', () => {
    expect(mapPublishError(httpError(403, { error: 'Forbidden', message: 'Forbidden resource' }), body)).toEqual({
      kind: 'forbidden',
      message: 'Necesitas el permiso «Administrar apoyo de envío» para publicar.',
    })
    expect(mapPublishError(new Error('Network Error'), body)).toEqual({ kind: 'unknown', message: 'No se pudo publicar. Revisa tu conexión e intenta de nuevo.' })
    expect(mapPublishError(httpError(400, { error: 'Bad Request', message: 'x' }), body)).toEqual({
      kind: 'unknown', message: 'No se pudo publicar. Revisa los valores e intenta de nuevo.',
    })
  })

  it('a rule path without an editable field (rules[1].type) lands on the rule list', () => {
    const err = httpError(400, { error: 'SUPPORT_POLICY_INVALID', details: { field: 'rules[1].type', rule: 'OUT_OF_RANGE' } })
    expect(mapPublishError(err, body)).toMatchObject({ kind: 'invalid', fieldKey: 'rules' })
  })
})

describe('mapPreviewError (POST …/preview, handoff 40 §6)', () => {
  it('strips the «policy.» prefix of a draft error and lands it under the field', () => {
    const err = httpError(400, { error: 'SUPPORT_POLICY_INVALID', details: { field: 'policy.rules[1].percent', rule: 'OUT_OF_RANGE' } })
    expect(mapPreviewError(err, body)).toEqual({
      fieldKey: 'rule:PERCENT_OF_COST:percent',
      message: 'Porcentaje del costo de envío: el valor está fuera del rango permitido.',
    })
    const max = httpError(400, { error: 'SUPPORT_POLICY_INVALID', details: { field: 'policy.maxPerOrderCents', rule: 'NEGATIVE' } })
    expect(mapPreviewError(max, body)).toEqual({ fieldKey: 'maxPerOrderCents', message: 'Tope por pedido: no puede ser negativo.' })
  })

  it('sample errors and other failures have no field', () => {
    const line = httpError(400, { error: 'SUPPORT_POLICY_INVALID', details: { field: 'lines[0].quantity', rule: 'OUT_OF_RANGE' } })
    expect(mapPreviewError(line, body)).toEqual({ fieldKey: null, message: 'Revisa el pedido de prueba: cantidades de 1 a 10,000 y montos sin negativos.' })
    expect(mapPreviewError(httpError(500, {}), body)).toBeNull()
    expect(mapPreviewError(null, body)).toBeNull()
  })
})
