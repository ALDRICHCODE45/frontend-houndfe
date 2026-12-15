/** ODD move-user-customer T3 (S3, S8; doc 80 §5; board 06): «Crear usuario» with the «Sucursal» field. */
import { describe, expect, it } from 'vitest'
import {
  branchCreateError,
  buildCreateMemberships,
  createBranchPending,
  createButtonLabel,
  initialCreateBranches,
  parseCreateOptions,
} from '../userCreateBranches.utils'

const RAW = {
  branches: [
    {
      tenantId: 'centro',
      name: 'Sucursal Centro',
      isCurrent: true,
      roles: [
        { id: 'r-caj', name: 'Cajero', grantable: true },
        { id: 'r-adm', name: 'Administrador', grantable: false },
      ],
    },
    { tenantId: 'norte', name: 'Sucursal Norte', isCurrent: false, roles: [{ id: 'r-ven', name: 'Vendedor', grantable: true }] },
    { tenantId: '', name: 'Sin id', roles: [] },
    'basura',
  ],
}

describe('parseCreateOptions', () => {
  it('keeps only usable branches, the current one first, and every role with its grantable flag', () => {
    const options = parseCreateOptions({ branches: [RAW.branches[1], RAW.branches[0]] })
    expect(options.map((branch) => branch.tenantId)).toEqual(['centro', 'norte'])
    expect(options[0]).toEqual({
      tenantId: 'centro',
      name: 'Sucursal Centro',
      isCurrent: true,
      roles: [
        { id: 'r-caj', name: 'Cajero', grantable: true },
        { id: 'r-adm', name: 'Administrador', grantable: false },
      ],
    })
    expect(parseCreateOptions(RAW)).toHaveLength(2)
    expect(parseCreateOptions(null)).toEqual([])
  })

  it('a role without an explicit grantable is never offered as grantable', () => {
    const [branch] = parseCreateOptions({ branches: [{ tenantId: 'c', name: 'C', roles: [{ id: 'r', name: 'R' }] }] })
    expect(branch!.roles[0]!.grantable).toBe(false)
  })
})

describe('initialCreateBranches (S8: current branch preselected, no role preselected — S3)', () => {
  it('selects only the current branch, with no roles', () => {
    expect(initialCreateBranches(parseCreateOptions(RAW))).toEqual({ selected: ['centro'], roles: { centro: [] } })
  })

  it('with no current branch in the list, selects nothing', () => {
    expect(initialCreateBranches(parseCreateOptions({ branches: [RAW.branches[1]] }))).toEqual({ selected: [], roles: {} })
  })
})

describe('buildCreateMemberships', () => {
  it('one entry per chosen branch, in the order of the options, with only grantable roles of that branch', () => {
    const options = parseCreateOptions(RAW)
    expect(
      buildCreateMemberships(options, { selected: ['norte', 'centro'], roles: { centro: ['r-caj', 'r-adm', 'r-ven'], norte: ['r-ven'] } }),
    ).toEqual([
      { tenantId: 'centro', roleIds: ['r-caj'] },
      { tenantId: 'norte', roleIds: ['r-ven'] },
    ])
  })
})

describe('createBranchPending', () => {
  it('asks for at least one branch and at least one role in each chosen branch', () => {
    const options = parseCreateOptions(RAW)
    expect(createBranchPending(options, { selected: [], roles: {} })).toEqual({ branches: 'Elige al menos una sucursal.', roles: {} })
    expect(createBranchPending(options, { selected: ['centro', 'norte'], roles: { centro: [], norte: ['r-ven'] } })).toEqual({
      branches: null,
      roles: { centro: 'Elige al menos un rol en Centro.' },
    })
  })
})

describe('createButtonLabel', () => {
  it('names how many branches the account is created in', () => {
    expect(createButtonLabel(1)).toBe('Crear usuario')
    expect(createButtonLabel(2)).toBe('Crear en 2 sucursales')
  })
})

describe('branchCreateError (doc 80 §5.2: every branch error names its branch, nothing was created)', () => {
  const options = parseCreateOptions(RAW)
  const fail = (status: number, data: Record<string, unknown>) => ({ response: { status, data } })

  it.each([
    [403, 'ROLE_NOT_GRANTABLE', { roleId: 'r-ven' }, 'Ya no puedes dar «Vendedor» en Norte. Quítalo o elige otro.'],
    [403, 'ROLE_NOT_GRANTABLE', {}, 'Ya no puedes dar uno de esos roles en Norte. Quítalo o elige otro.'],
    [400, 'ROLE_TENANT_MISMATCH', {}, 'Uno de esos roles ya no existe en Norte. Quítalo y elige otro.'],
    [403, 'TENANT_ACCESS_DENIED', {}, 'Ya no puedes agregar miembros en Norte. Quita Norte para crear la cuenta.'],
    [403, 'INSUFFICIENT_PERMISSIONS_IN_TARGET_TENANT', {}, 'Ya no puedes agregar miembros en Norte. Quita Norte para crear la cuenta.'],
  ])('%s %s says it in words on its branch', (status, code, extra, text) => {
    expect(branchCreateError(fail(status, { code, tenantId: 'norte', ...extra }), options)).toEqual({ tenantId: 'norte', text })
  })

  it('reads the code from `error` too, and ignores errors without a branch', () => {
    expect(branchCreateError(fail(400, { error: 'ROLE_TENANT_MISMATCH', tenantId: 'centro' }), options)?.tenantId).toBe('centro')
    expect(branchCreateError(fail(400, { code: 'ROLE_TENANT_MISMATCH' }), options)).toBeNull()
    expect(branchCreateError(fail(409, { code: 'EMAIL_ALREADY_EXISTS', tenantId: 'norte' }), options)).toBeNull()
  })
})
