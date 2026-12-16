/** ODD move-user-customer T3 (S2–S4, S6, S11; doc 80 §3; boards 01, 03, 04): rules and words of the panel. */
import { describe, expect, it } from 'vitest'
import type { StaffMoveBlocker, StaffMovePreview, StaffWorkGroup } from '../../interfaces/staff-move.types'
import { StaffMoveBlockedError, StaffMoveRequestError } from '../../api/staffMove.api'
import { getPermissionLabel } from '@/features/admin/roles/i18n/permissions'
import {
  STAFF_MOVE_PERMISSION,
  buildStaffMoveRequest,
  emptyStaffChoices,
  groupChoice,
  personBlockerCopy,
  reconcileStaffChoices,
  setGroupChoice,
  setItemChoice,
  staffMoveFailureOf,
  staffMoveFingerprint,
  staffMovePending,
  staffReasonState,
  targetBlockerReason,
  warningSentence,
  workGroupStatus,
} from '../staffMove.utils'

const blocker = (code: string, extra: Partial<StaffMoveBlocker> = {}): StaffMoveBlocker => ({
  code,
  message: null,
  cashSessionId: null,
  branchNames: [],
  ...extra,
})

const ctx = { personName: 'Diego Ramírez', originName: 'Sucursal Centro', targetName: 'Sucursal Norte' }

function group(kind: StaffWorkGroup['kind'], items: StaffWorkGroup['items'], candidates = [{ userId: 'ana', name: 'Ana López' }]): StaffWorkGroup {
  return { kind, label: kind, items, candidates }
}

function preview(overrides: Partial<StaffMovePreview> = {}): StaffMovePreview {
  return {
    token: 'tok',
    expiresAt: null,
    keepOrigin: false,
    targetRoles: [
      { id: 'r-caj', name: 'Cajero', grantable: true, reason: null },
      { id: 'r-adm', name: 'Administrador', grantable: false, reason: 'INSUFFICIENT_RANK' },
    ],
    currentTargetRoleIds: [],
    openWork: [
      group('DRAFT_SALE', [
        { id: 's1', title: 'Borrador 1', subtitle: null, updatedAt: null, required: false },
        { id: 's2', title: 'Borrador 2', subtitle: null, updatedAt: null, required: false },
      ]),
      group('QUOTATION', []),
      group('DELIVERY_ROUTE', [{ id: 'dr1', title: 'Ruta del martes', subtitle: null, updatedAt: null, required: true }], [{ userId: 'jorge', name: 'Jorge Castillo' }]),
      group('CHATBOT_REQUEST', []),
    ],
    warnings: [],
    ...overrides,
  }
}

describe('staffReasonState (§3.3: trimmed, 3 to 500)', () => {
  it('counts the trimmed text', () => {
    expect(staffReasonState('  ab ')).toMatchObject({ length: 2, valid: false })
    expect(staffReasonState('abc')).toMatchObject({ length: 3, valid: true, counter: '3 / 500' })
    expect(staffReasonState('x'.repeat(501)).valid).toBe(false)
  })
})

describe('personBlockerCopy (board 03: every code in words, title + what to do)', () => {
  it.each([
    ['OPEN_TILL', 'Tiene una caja abierta', 'Haz el corte'],
    ['CASH_IN_HANDS', 'Tiene efectivo de reparto en mano', 'entregue el efectivo'],
    ['INSUFFICIENT_RANK', 'Tiene permisos que tú no tienes', 'Pídeselo a alguien con esos permisos en Centro'],
    ['SELF', 'No puedes moverte a ti', 'Pídeselo a otra persona'],
    ['SUPER_ADMIN', 'Es una cuenta general', 'No hace falta moverla'],
    ['NOT_IN_BRANCH', 'Ya no está en Centro', 'Actualiza la lista de Usuarios'],
    ['NO_PERMISSION', 'Te falta «Mover empleados a otra sucursal» en Centro', 'Pide el permiso'],
  ])('%s', (code, title, next) => {
    const copy = personBlockerCopy(blocker(code), ctx)
    expect(copy.title).toBe(title)
    expect(`${copy.text} ${copy.next}`).toContain(next)
  })

  it('ACCOUNT_MANAGED_ELSEWHERE names the other branches', () => {
    const copy = personBlockerCopy(blocker('ACCOUNT_MANAGED_ELSEWHERE', { branchNames: ['Sucursal Sur'] }), ctx)
    expect(copy.title).toBe('También trabaja en Sucursal Sur')
    expect(copy.next).toContain('Sur')
  })

  it('an unknown code says the server message, never the code', () => {
    const copy = personBlockerCopy(blocker('SOMETHING_NEW', { message: 'Motivo del servidor.' }), ctx)
    expect(copy.title).toBe('No se puede mover ahora')
    expect(copy.text).toBe('Motivo del servidor.')
    expect(JSON.stringify(copy)).not.toContain('SOMETHING_NEW')
  })
})

// Verify: the permission is named exactly as the roles screen labels it.
describe('the permission name', () => {
  it('is the roles-screen label of move:User, everywhere it is named', () => {
    expect(STAFF_MOVE_PERMISSION).toBe(getPermissionLabel('User', 'move'))
    const texts = ['NO_PERMISSION', 'SELF', 'ACCOUNT_MANAGED_ELSEWHERE'].map((code) => {
      const copy = personBlockerCopy(blocker(code, { branchNames: ['Sucursal Sur'] }), ctx)
      return `${copy.title} ${copy.text} ${copy.next}`
    })
    texts.forEach((text) => expect(text).toContain(`«${STAFF_MOVE_PERMISSION}»`))
    expect(JSON.stringify(texts)).not.toMatch(/«Mover empleado»/)
  })
})

describe('targetBlockerReason (board 03: on its card, the permission named)', () => {
  it.each([
    ['NO_PERMISSION', 'Te falta el permiso «Mover empleados a otra sucursal» en Sur.'],
    ['NOT_A_MEMBER', 'No eres miembro de Sur.'],
    ['TARGET_INACTIVE', 'Sucursal Sur está desactivada.'],
    ['SAME_BRANCH', 'Es la sucursal en la que ya está.'],
    // Backend e358d02d: INSUFFICIENT_RANK also comes per destination.
    ['INSUFFICIENT_RANK', 'Tiene permisos en Sur que tú no tienes: no puedes cambiarlo allá.'],
  ])('%s', (code, text) => {
    expect(targetBlockerReason([blocker(code)], 'Sucursal Sur')).toBe(text)
  })
})

describe('open work (S4, S11; board 04)', () => {
  it('everything starts «Dejar como está», except nothing: a required route has no choice yet', () => {
    const choices = reconcileStaffChoices(preview(), emptyStaffChoices())
    expect(groupChoice(preview().openWork[0]!, choices)).toEqual({ action: 'KEEP' })
    expect(groupChoice(preview().openWork[2]!, choices)).toBeNull()
  })

  it('the group selector writes the same decision on every item; an item can differ («Varias personas»)', () => {
    const p = preview()
    let choices = reconcileStaffChoices(p, emptyStaffChoices())
    choices = setGroupChoice(choices, p.openWork[0]!, { action: 'REASSIGN', toUserId: 'ana' })
    expect(groupChoice(p.openWork[0]!, choices)).toEqual({ action: 'REASSIGN', toUserId: 'ana' })
    choices = setItemChoice(choices, 'DRAFT_SALE', 's2', { action: 'KEEP' })
    expect(groupChoice(p.openWork[0]!, choices)).toBe('MIXED')
    expect(workGroupStatus(p.openWork[0]!, choices, p.keepOrigin)).toEqual({ reassigned: 1, kept: 1 })
  })

  it('a required route cannot be kept: KEEP on it is refused', () => {
    const p = preview()
    let choices = reconcileStaffChoices(p, emptyStaffChoices())
    choices = setGroupChoice(choices, p.openWork[2]!, { action: 'KEEP' })
    expect(groupChoice(p.openWork[2]!, choices)).toBeNull()
  })

  it('a new preview keeps still-valid decisions and drops reassignments to people no longer offered', () => {
    const p = preview()
    let choices = reconcileStaffChoices(p, emptyStaffChoices())
    choices = setGroupChoice(choices, p.openWork[0]!, { action: 'REASSIGN', toUserId: 'ana' })
    choices = setGroupChoice(choices, p.openWork[2]!, { action: 'REASSIGN', toUserId: 'jorge' })
    choices = { ...choices, roleIds: ['r-caj'] }
    const next = preview({
      openWork: [
        group('DRAFT_SALE', [{ id: 's1', title: 'B1', subtitle: null, updatedAt: null, required: false }, { id: 's3', title: 'nuevo', subtitle: null, updatedAt: null, required: false }]),
        group('QUOTATION', []),
        group('DELIVERY_ROUTE', [{ id: 'dr1', title: 'Ruta', subtitle: null, updatedAt: null, required: true }], [{ userId: 'martin', name: 'Martín' }]),
        group('CHATBOT_REQUEST', []),
      ],
    })
    const reconciled = reconcileStaffChoices(next, choices)
    expect(reconciled.work['DRAFT_SALE:s1']).toEqual({ action: 'REASSIGN', toUserId: 'ana' })
    expect(reconciled.work['DRAFT_SALE:s3']).toEqual({ action: 'KEEP' })
    expect(reconciled.work['DRAFT_SALE:s2']).toBeUndefined()
    expect(reconciled.work['DELIVERY_ROUTE:dr1']).toBeUndefined()
    expect(reconciled.roleIds).toEqual(['r-caj'])
  })

  it('roles never come chosen and a role that is no longer grantable is dropped (S3)', () => {
    const choices = reconcileStaffChoices(preview({ currentTargetRoleIds: ['r-caj'] }), { ...emptyStaffChoices(), roleIds: ['r-adm', 'r-caj'] })
    expect(choices.roleIds).toEqual(['r-caj'])
    expect(reconcileStaffChoices(preview({ currentTargetRoleIds: ['r-caj'] }), emptyStaffChoices()).roleIds).toEqual([])
  })
})

describe('staffMovePending', () => {
  it('lists what is missing: a role, the active route, the reason', () => {
    const p = preview()
    const pending = staffMovePending(p, reconcileStaffChoices(p, emptyStaffChoices()), staffReasonState(''), ctx)
    expect(pending.map((item) => item.label)).toEqual([
      'Falta elegir al menos un rol en Norte',
      'Falta elegir quién se queda con «Ruta del martes»',
      'Falta escribir el motivo',
    ])
    expect(pending.map((item) => item.anchor)).toEqual(['roles', 'work-DELIVERY_ROUTE', 'reason'])
  })

  it('with «Se queda en las dos» an active route may stay', () => {
    const p = preview({
      keepOrigin: true,
      openWork: preview().openWork.map((g) => ({ ...g, items: g.items.map((item) => ({ ...item, required: false })) })),
    })
    const choices = { ...reconcileStaffChoices(p, emptyStaffChoices()), roleIds: ['r-caj'] }
    expect(staffMovePending(p, choices, staffReasonState('Error de alta'), ctx)).toEqual([])
  })
})

describe('buildStaffMoveRequest (§3.3)', () => {
  it('sends one resolution per item, the trimmed reason and only grantable roles', () => {
    const p = preview()
    let choices = reconcileStaffChoices(p, emptyStaffChoices())
    choices = setGroupChoice(choices, p.openWork[0]!, { action: 'REASSIGN', toUserId: 'ana' })
    choices = setItemChoice(choices, 'DRAFT_SALE', 's2', { action: 'KEEP' })
    choices = setGroupChoice(choices, p.openWork[2]!, { action: 'REASSIGN', toUserId: 'jorge' })
    choices = { ...choices, roleIds: ['r-caj'] }

    expect(buildStaffMoveRequest(p, choices, '  Alta por error  ', 'norte')).toEqual({
      token: 'tok',
      targetTenantId: 'norte',
      keepOrigin: false,
      targetRoleIds: ['r-caj'],
      reason: 'Alta por error',
      resolutions: [
        { kind: 'DRAFT_SALE', id: 's1', action: 'REASSIGN', toUserId: 'ana' },
        { kind: 'DRAFT_SALE', id: 's2', action: 'KEEP' },
        { kind: 'DELIVERY_ROUTE', id: 'dr1', action: 'REASSIGN', toUserId: 'jorge' },
      ],
    })
  })

  it('the Idempotency-Key follows the body without the token', () => {
    const p = preview()
    const choices = { ...reconcileStaffChoices(p, emptyStaffChoices()), roleIds: ['r-caj'] }
    const a = buildStaffMoveRequest(p, choices, 'motivo', 'norte')
    expect(staffMoveFingerprint(a)).toBe(staffMoveFingerprint({ ...a, token: 'other' }))
    expect(staffMoveFingerprint(a)).not.toBe(staffMoveFingerprint({ ...a, reason: 'otro' }))
  })
})

describe('warningSentence (S4: never blocks, in words)', () => {
  it('ORPHANED_WORK and LIVE_CHAT_WILL_END', () => {
    expect(warningSentence({ code: 'ORPHANED_WORK', message: null }, ctx)).toBe(
      'Lo que se deje como está quedará a nombre de Diego Ramírez, que ya no estará en Centro.',
    )
    expect(warningSentence({ code: 'LIVE_CHAT_WILL_END', message: 'Ana atiende 1 chat en vivo; se cerrará al moverla.' }, ctx)).toBe(
      'Ana atiende 1 chat en vivo; se cerrará al moverla.',
    )
    expect(warningSentence({ code: 'LIVE_CHAT_WILL_END', message: null }, ctx)).toBe('Su chat en vivo en Centro se cerrará al moverlo.')
  })
})

describe('staffMoveFailureOf (every refusal in words; «No se movió nada»)', () => {
  const fail = (status: number | null, code: string | null, details: ConstructorParameters<typeof StaffMoveRequestError>[2] = {}) =>
    staffMoveFailureOf(new StaffMoveRequestError(status, code, details), ctx, preview())

  it('MOVE_BLOCKED says the first blocker and asks to review again', () => {
    const failure = staffMoveFailureOf(new StaffMoveBlockedError([blocker('OPEN_TILL')]), ctx, preview())
    expect(failure).toMatchObject({ title: 'No se movió nada', action: 'recheck', refused: true })
    expect(failure.text).toContain('Tiene una caja abierta')
  })

  it('CONFLICT names what changed and marks those sections', () => {
    const failure = fail(409, 'CONFLICT', { changed: ['openWork', 'targetRoles'] })
    expect(failure).toMatchObject({ action: 'recheck', changed: ['openWork', 'targetRoles'] })
    expect(failure.text).toContain('el trabajo pendiente y los roles de Norte')
  })

  it('ROLE_NOT_GRANTABLE names the role and goes to the roles', () => {
    expect(fail(403, 'ROLE_NOT_GRANTABLE', { roleId: 'r-caj' })).toMatchObject({
      text: 'Ya no puedes dar «Cajero» en Norte. Quítalo o pide el permiso, y vuelve a mover.',
      action: 'focus',
      focus: 'roles',
    })
  })

  it.each([
    ['TARGET_ROLES_REQUIRED', 400, 'roles'],
    ['ROLE_TENANT_MISMATCH', 400, 'roles'],
    ['INVALID_ARGUMENT', 400, 'reason'],
  ])('%s focuses its section', (code, status, focus) => {
    expect(fail(status, code)).toMatchObject({ action: 'focus', focus })
  })

  it('INVALID_REASSIGNEE and ACTIVE_ROUTE_REQUIRES_REASSIGN point at the group of the item', () => {
    expect(fail(400, 'INVALID_REASSIGNEE', { item: { kind: 'DELIVERY_ROUTE', id: 'dr1' } })).toMatchObject({
      action: 'focus',
      focus: 'work-DELIVERY_ROUTE',
      text: 'Quien elegiste para «Ruta del martes» ya no puede recibirla. Elige a otra persona o «Dejar como está».',
    })
    expect(fail(422, 'ACTIVE_ROUTE_REQUIRES_REASSIGN', { item: { kind: 'DELIVERY_ROUTE', id: 'dr1' } })).toMatchObject({
      action: 'focus',
      focus: 'work-DELIVERY_ROUTE',
    })
  })

  it('CONCURRENT_UPDATE_CONFLICT may be retried with the same key; a reused key is refused', () => {
    expect(fail(409, 'CONCURRENT_UPDATE_CONFLICT')).toMatchObject({ action: 'retry', refused: false })
    expect(fail(409, 'IDEMPOTENCY_KEY_REUSED')).toMatchObject({ action: 'retry', refused: true })
  })

  it('a 403 without a known code is a lost permission, never a code on screen', () => {
    const failure = fail(403, 'INSUFFICIENT_PERMISSIONS')
    expect(failure.text).not.toContain('INSUFFICIENT')
    expect(failure.action).toBe('recheck')
  })
})
