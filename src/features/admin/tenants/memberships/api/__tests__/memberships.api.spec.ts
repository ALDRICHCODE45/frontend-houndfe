import { describe, it, expect, vi, beforeEach } from 'vitest'
import { membershipsApi, mapEligibleUsersError } from '../memberships.api'
import { http } from '@/core/shared/api/http'
import type { MembershipResponse } from '../../interfaces/membership.types'
import type { ServerTableParams } from '@/core/shared/types/table.types'

vi.mock('@/core/shared/api/http')

describe('membershipsApi', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('getPaginated', () => {
    function makeBackendMember(overrides: Record<string, unknown> = {}) {
      return {
        id: 'm1',
        userId: 'u1',
        tenantId: 't1',
        roleId: 'r1',
        createdAt: '2026-05-26T20:24:00.000Z',
        user: {
          id: 'u1',
          name: 'Ana Pérez',
          email: 'ana@test.com',
          isActive: true,
        },
        role: {
          id: 'r1',
          name: 'Administrador',
        },
        ...overrides,
      }
    }

    function mockMembersEnvelope(members: Array<Record<string, unknown>>) {
      vi.mocked(http.get).mockResolvedValue({
        data: {
          data: members,
        },
      })
    }

    it('parses { data: [] } envelope and maps embedded user/role to flat rows', async () => {
      mockMembersEnvelope([makeBackendMember()])

      const result = await membershipsApi.getPaginated('tenant-1', {
        pageIndex: 0,
        pageSize: 10,
      })

      expect(result.data[0]).toMatchObject({
        id: 'm1',
        userId: 'u1',
        tenantId: 't1',
        roleId: 'r1',
        createdAt: '2026-05-26T20:24:00.000Z',
        userName: 'Ana Pérez',
        userEmail: 'ana@test.com',
        roleName: 'Administrador',
        userIsActive: true,
      })
    })

    const mockMemberships = [
      makeBackendMember(),
      makeBackendMember({
        id: 'm2',
        userId: 'u2',
        roleId: 'r2',
        createdAt: '2026-05-26T20:25:00.000Z',
        user: { id: 'u2', name: 'Bruno Díaz', email: 'bruno@test.com', isActive: true },
        role: { id: 'r2', name: 'Operador' },
      }),
      makeBackendMember({
        id: 'm3',
        userId: 'u3',
        createdAt: '2026-05-26T20:26:00.000Z',
        user: { id: 'u3', name: 'Carla Ruiz', email: 'carla@test.com', isActive: false },
      }),
    ]

    // D6 (handoff 51 §8): one entry per person with every role.
    it('keeps every role of the person and joins their names', async () => {
      mockMembersEnvelope([
        makeBackendMember({
          roles: [
            { id: 'r1', name: 'Cajero' },
            { id: 'r2', name: 'Repartidor' },
          ],
        }),
      ])

      const result = await membershipsApi.getPaginated('tenant-1', { pageIndex: 0, pageSize: 10 })

      expect(result.data[0]).toMatchObject({
        roles: [
          { id: 'r1', name: 'Cajero' },
          { id: 'r2', name: 'Repartidor' },
        ],
        roleName: 'Cajero, Repartidor',
      })
    })

    it('falls back to the single role when the answer has no roles list', async () => {
      mockMembersEnvelope([makeBackendMember()])
      const result = await membershipsApi.getPaginated('tenant-1', { pageIndex: 0, pageSize: 10 })
      expect(result.data[0]?.roles).toEqual([{ id: 'r1', name: 'Administrador' }])
    })

    it('calls GET /admin/tenants/:tenantId/members', async () => {
      mockMembersEnvelope([])

      const params: ServerTableParams = {
        pageIndex: 0,
        pageSize: 10,
      }

      await membershipsApi.getPaginated('tenant-1', params)

      expect(http.get).toHaveBeenCalledWith('/admin/tenants/tenant-1/members')
    })

    it('calls backend with different tenantId parameter', async () => {
      mockMembersEnvelope([])

      const params: ServerTableParams = {
        pageIndex: 0,
        pageSize: 10,
      }

      await membershipsApi.getPaginated('tenant-2', params)

      expect(http.get).toHaveBeenCalledWith('/admin/tenants/tenant-2/members')
    })

    it('maps backend array to paginated response with correct structure', async () => {
      mockMembersEnvelope(mockMemberships)

      const params: ServerTableParams = {
        pageIndex: 0,
        pageSize: 10,
      }

      const result = await membershipsApi.getPaginated('tenant-1', params)

      expect(result).toHaveProperty('data')
      expect(result).toHaveProperty('pagination')
      expect(result.pagination).toHaveProperty('pageIndex')
      expect(result.pagination).toHaveProperty('pageSize')
      expect(result.pagination).toHaveProperty('totalCount')
      expect(result.pagination).toHaveProperty('pageCount')
    })

    it('applies client-side pagination correctly', async () => {
      mockMembersEnvelope(mockMemberships)

      const params: ServerTableParams = {
        pageIndex: 0,
        pageSize: 2,
      }

      const result = await membershipsApi.getPaginated('tenant-1', params)

      expect(result.data).toHaveLength(2)
      expect(result.pagination.totalCount).toBe(3)
      expect(result.pagination.pageCount).toBe(2)
    })

    it('returns correct page 2 data', async () => {
      mockMembersEnvelope(mockMemberships)

      const params: ServerTableParams = {
        pageIndex: 1,
        pageSize: 2,
      }

      const result = await membershipsApi.getPaginated('tenant-1', params)

      expect(result.data).toHaveLength(1)
      expect(result.data[0]?.id).toBe('m3')
      expect(result.pagination.pageIndex).toBe(1)
    })

    it('filters rows by globalFilter in user label', async () => {
      mockMembersEnvelope(mockMemberships)

      const params: ServerTableParams = {
        pageIndex: 0,
        pageSize: 10,
        globalFilter: 'bruno',
      }

      const result = await membershipsApi.getPaginated('tenant-1', params)

      expect(result.data).toHaveLength(1)
      expect(result.data[0]?.userName).toBe('Bruno Díaz')
    })

    it('filters rows by globalFilter in roleName', async () => {
      mockMembersEnvelope(mockMemberships)

      const params: ServerTableParams = {
        pageIndex: 0,
        pageSize: 10,
        globalFilter: 'operador',
      }

      const result = await membershipsApi.getPaginated('tenant-1', params)

      expect(result.data).toHaveLength(1)
      expect(result.data[0]?.roleName).toBe('Operador')
    })

    it('filters case-insensitively', async () => {
      mockMembersEnvelope(mockMemberships)

      const params: ServerTableParams = {
        pageIndex: 0,
        pageSize: 10,
        globalFilter: 'ANa',
      }

      const result = await membershipsApi.getPaginated('tenant-1', params)

      expect(result.data).toHaveLength(1)
      expect(result.data[0]?.userName).toBe('Ana Pérez')
    })

    it('sorts by userId ascending', async () => {
      mockMembersEnvelope(mockMemberships)

      const params: ServerTableParams = {
        pageIndex: 0,
        pageSize: 10,
        sorting: [{ id: 'userId', desc: false }],
      }

      const result = await membershipsApi.getPaginated('tenant-1', params)

      expect(result.data[0]?.userId).toBe('u1')
      expect(result.data[1]?.userId).toBe('u2')
      expect(result.data[2]?.userId).toBe('u3')
    })

    it('sorts by userId descending', async () => {
      mockMembersEnvelope(mockMemberships)

      const params: ServerTableParams = {
        pageIndex: 0,
        pageSize: 10,
        sorting: [{ id: 'userId', desc: true }],
      }

      const result = await membershipsApi.getPaginated('tenant-1', params)

      expect(result.data[0]?.userId).toBe('u3')
      expect(result.data[1]?.userId).toBe('u2')
      expect(result.data[2]?.userId).toBe('u1')
    })

    it('returns empty array when no memberships match filter', async () => {
      mockMembersEnvelope(mockMemberships)

      const params: ServerTableParams = {
        pageIndex: 0,
        pageSize: 10,
        globalFilter: 'nonexistent',
      }

      const result = await membershipsApi.getPaginated('tenant-1', params)

      expect(result.data).toEqual([])
      expect(result.pagination.totalCount).toBe(0)
    })

    it('normalizes nested user/role payload for table rendering', async () => {
      mockMembersEnvelope([
        makeBackendMember({
          user: { id: 'u1', name: 'Ana Pérez', email: 'ana@test.com', isActive: true },
          role: { id: 'r1', name: 'Administrador' },
        }),
      ])

      const result = await membershipsApi.getPaginated('tenant-1', {
        pageIndex: 0,
        pageSize: 10,
      })

      expect(result.data[0]).toMatchObject({
        userName: 'Ana Pérez',
        userEmail: 'ana@test.com',
        roleName: 'Administrador',
      })
    })

  })

  describe('create', () => {
    it('calls POST /admin/tenants/:tenantId/members with payload', async () => {
      const payload = {
        userId: 'user-uuid',
        roleIds: ['role-uuid', 'role-2'],
      }

      const mockResponse: MembershipResponse = {
        id: 'new-membership-id',
        userId: 'user-uuid',
        tenantId: 'tenant-1',
        roleId: 'role-uuid',
        createdAt: '2026-05-26T20:24:00.000Z',
      }

      vi.mocked(http.post).mockResolvedValue({ data: mockResponse })

      const result = await membershipsApi.create('tenant-1', payload)

      expect(http.post).toHaveBeenCalledWith('/admin/tenants/tenant-1/members', payload)
      expect(result).toEqual(mockResponse)
    })

    it('calls POST with different tenantId', async () => {
      const payload = {
        userId: 'user-uuid',
        roleIds: ['role-uuid', 'role-2'],
      }

      const mockResponse: MembershipResponse = {
        id: 'new-membership-id',
        userId: 'user-uuid',
        tenantId: 'tenant-2',
        roleId: 'role-uuid',
        createdAt: '2026-05-26T20:24:00.000Z',
      }

      vi.mocked(http.post).mockResolvedValue({ data: mockResponse })

      await membershipsApi.create('tenant-2', payload)

      expect(http.post).toHaveBeenCalledWith('/admin/tenants/tenant-2/members', payload)
    })
  })

  describe('updateRole', () => {
    it('calls PATCH /admin/tenants/:tenantId/members/:membershipId with payload', async () => {
      const payload = {
        roleIds: ['new-role-uuid'],
      }

      const mockResponse: MembershipResponse = {
        id: 'membership-1',
        userId: 'user-uuid',
        tenantId: 'tenant-1',
        roleId: 'new-role-uuid',
        createdAt: '2026-05-26T20:24:00.000Z',
      }

      vi.mocked(http.patch).mockResolvedValue({ data: mockResponse })

      const result = await membershipsApi.updateRole('tenant-1', 'membership-1', payload)

      expect(http.patch).toHaveBeenCalledWith(
        '/admin/tenants/tenant-1/members/membership-1',
        payload,
      )
      expect(result).toEqual(mockResponse)
    })

    it('calls PATCH with different tenantId and membershipId', async () => {
      const payload = {
        roleIds: ['another-role', 'third-role'],
      }

      const mockResponse: MembershipResponse = {
        id: 'membership-2',
        userId: 'user-uuid',
        tenantId: 'tenant-2',
        roleId: 'another-role',
        createdAt: '2026-05-26T20:24:00.000Z',
      }

      vi.mocked(http.patch).mockResolvedValue({ data: mockResponse })

      await membershipsApi.updateRole('tenant-2', 'membership-2', payload)

      expect(http.patch).toHaveBeenCalledWith(
        '/admin/tenants/tenant-2/members/membership-2',
        payload,
      )
    })
  })

  describe('remove', () => {
    it('calls DELETE /admin/tenants/:tenantId/members/:membershipId', async () => {
      vi.mocked(http.delete).mockResolvedValue({ data: undefined })

      await membershipsApi.remove('tenant-1', 'membership-1')

      expect(http.delete).toHaveBeenCalledWith('/admin/tenants/tenant-1/members/membership-1')
    })

    it('calls DELETE with different tenantId and membershipId', async () => {
      vi.mocked(http.delete).mockResolvedValue({ data: undefined })

      await membershipsApi.remove('tenant-2', 'membership-2')

      expect(http.delete).toHaveBeenCalledWith('/admin/tenants/tenant-2/members/membership-2')
    })
  })
})

describe('mapMembershipError', () => {
  // Import will be added after implementation
  let mapMembershipError: (codeOrMessage: string) => string

  beforeEach(async () => {
    const module = await import('../memberships.api')
    mapMembershipError = module.mapMembershipError
  })

  // Handoff 51 §4e: members PATCH/DELETE/POST answer the rank codes.
  it.each([
    ['INSUFFICIENT_RANK', 'No puedes cambiar a alguien con los mismos o más permisos que tú, ni dar permisos que no tienes.'],
    ['ACCOUNT_MANAGED_ELSEWHERE', 'Esta persona también trabaja en otra sucursal; solo un administrador general puede cambiar su cuenta.'],
    ['ACCOUNT_UNASSIGNED', 'Esta cuenta no pertenece a ninguna sucursal; pide a un administrador general que la asigne.'],
  ])('maps %s to Spanish', (code, expected) => {
    expect(mapMembershipError(code)).toBe(expected)
  })

  it('maps ROLE_TENANT_MISMATCH to user-facing message', () => {
    const result = mapMembershipError('ROLE_TENANT_MISMATCH')
    expect(result).toBe('El rol seleccionado no pertenece a esta sucursal')
  })

  it('maps TENANT_MEMBERSHIP_EXISTS to user-facing message', () => {
    const result = mapMembershipError('TENANT_MEMBERSHIP_EXISTS')
    expect(result).toBe('Esta persona ya es miembro; edita sus roles.')
  })

  it('maps TENANT_MEMBERSHIP_NOT_FOUND to user-facing message', () => {
    const result = mapMembershipError('TENANT_MEMBERSHIP_NOT_FOUND')
    expect(result).toBe('Este miembro cambió o ya no está en la sucursal. Actualizamos la lista; vuelve a intentarlo.')
  })

  it('maps TENANT_ACCESS_DENIED to user-facing message', () => {
    const result = mapMembershipError('TENANT_ACCESS_DENIED')
    expect(result).toBe('No tienes permisos para gestionar esta sucursal')
  })

  it('maps INSUFFICIENT_PERMISSIONS_IN_TARGET_TENANT to user-facing message', () => {
    const result = mapMembershipError('INSUFFICIENT_PERMISSIONS_IN_TARGET_TENANT')
    expect(result).toBe('No tienes permisos suficientes para operar en esta sucursal')
  })

  it('maps TENANT_NOT_FOUND to user-facing message', () => {
    const result = mapMembershipError('TENANT_NOT_FOUND')
    expect(result).toBe('Sucursal no encontrada')
  })

  it('returns fallback message for unknown error code', () => {
    const result = mapMembershipError('UNKNOWN_ERROR_CODE')
    expect(result).toBe('Ocurrió un error inesperado')
  })

  it('returns fallback message for empty string', () => {
    const result = mapMembershipError('')
    expect(result).toBe('Ocurrió un error inesperado')
  })

  it('handles mixed case error codes', () => {
    const result = mapMembershipError('role_tenant_mismatch')
    expect(result).toBe('El rol seleccionado no pertenece a esta sucursal')
  })
})

describe('membershipsApi.getEligibleUsers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('calls GET /admin/tenants/:tenantId/eligible-users with all params', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        data: [],
        meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
      },
    } as never)

    await membershipsApi.getEligibleUsers('tenant-1', {
      search: 'mar',
      page: 1,
      limit: 20,
      includeInactive: false,
    })

    expect(http.get).toHaveBeenCalledWith('/admin/tenants/tenant-1/eligible-users', {
      params: { search: 'mar', page: 1, limit: 20, includeInactive: false },
    })
  })

  it('omits undefined params from the request', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: { data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 0 } },
    } as never)

    await membershipsApi.getEligibleUsers('tenant-1', { page: 2, limit: 10 })

    expect(http.get).toHaveBeenCalledWith('/admin/tenants/tenant-1/eligible-users', {
      params: { page: 2, limit: 10 },
    })
  })

  it('returns the backend envelope unchanged', async () => {
    const envelope = {
      data: [
        { id: 'u1', email: 'juan@test.com', name: 'Juan', isActive: true },
      ],
      meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
    }
    vi.mocked(http.get).mockResolvedValue({ data: envelope } as never)

    const result = await membershipsApi.getEligibleUsers('tenant-1', {})

    expect(result).toEqual(envelope)
  })
})

describe('mapEligibleUsersError', () => {
  it('maps SEARCH_QUERY_TOO_SHORT to user-facing message', () => {
    expect(mapEligibleUsersError('SEARCH_QUERY_TOO_SHORT')).toBe(
      'Escribe al menos 2 caracteres para buscar.',
    )
  })

  it('handles mixed-case codes', () => {
    expect(mapEligibleUsersError('search_query_too_short')).toBe(
      'Escribe al menos 2 caracteres para buscar.',
    )
  })

  it('returns fallback for unknown code', () => {
    expect(mapEligibleUsersError('SOMETHING_ELSE')).toBe('Ocurrió un error inesperado')
  })

  it('returns fallback for empty string', () => {
    expect(mapEligibleUsersError('')).toBe('Ocurrió un error inesperado')
  })
})
