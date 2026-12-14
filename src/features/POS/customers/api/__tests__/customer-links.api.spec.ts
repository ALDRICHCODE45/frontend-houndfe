/** linked-customers T2 (handoff 76 §3-§5): typed, defensive transport of the linked-customers API. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { customerLinksApi, decisionErrorMessage, linkErrorCode } from '../customer-links.api'
import { customerApi } from '../customer.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

beforeEach(() => vi.clearAllMocks())

const httpError = (status: number, code?: string) => ({ isAxiosError: true, response: { status, data: code ? { code } : {} } })

describe('GET /customer-links/branches (§3.1)', () => {
  it('parses the branches and drops malformed items', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        items: [
          { tenantId: 'n', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true },
          { tenantId: 's', name: 'Sucursal Sur', canRead: true },
          { name: 'sin id' },
          null,
        ],
      },
    })
    expect(await customerLinksApi.listBranches()).toEqual([
      { tenantId: 'n', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true },
      { tenantId: 's', name: 'Sucursal Sur', canRead: true, canCreate: false, canEdit: false },
    ])
    expect(http.get).toHaveBeenCalledWith('/customer-links/branches')
  })

  it('reads an unexpected body as no branches', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: 'nope' })
    expect(await customerLinksApi.listBranches()).toEqual([])
  })
})

describe('GET /customers/:id/linked (§3.3)', () => {
  it('keeps name and branch with NONE and drops anything else there', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        groupId: 'g-1',
        branches: [
          {
            tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Roberto Pérez',
            archived: false, differingFields: ['email', 'bogus', 7], differingValues: { email: 'r@otro.mx' },
          },
          {
            tenantId: 'p', name: 'Sucursal Poniente', access: 'NONE', customerId: 'leak', customerName: 'Roberto P.',
            archived: true, differingFields: ['email'], differingValues: { email: 'leak@x.mx' },
          },
          { tenantId: 'x', name: 'Rara', access: 'WHATEVER', customerName: 'Alguien' },
          { name: 'sin tenant' },
        ],
        decisions: [
          {
            id: 'd-1', status: 'DISTINCT', matchedBy: ['EMAIL', 'FAX'], by: { userId: 'u', name: 'Ana' }, at: '2026-12-12T10:00:00.000Z',
            other: { tenantId: 's', name: 'Sucursal Sur', customerId: null, customerName: 'Roberto Pérez Ruiz' },
          },
          { id: 'd-2', status: 'PENDING', matchedBy: ['PHONE'], other: { tenantId: 'p', name: 'Sucursal Poniente', customerName: 'R' } },
          { id: 'd-3', status: 'WHAT', other: { tenantId: 'p', name: 'P', customerName: 'R' } },
          { status: 'DISTINCT', other: {} },
        ],
      },
    })
    const linked = await customerLinksApi.getLinked('c-1')
    expect(http.get).toHaveBeenCalledWith('/customers/c-1/linked')
    expect(linked.groupId).toBe('g-1')
    expect(linked.branches).toEqual([
      {
        tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Roberto Pérez',
        archived: false, differingFields: ['email'], differingValues: { email: 'r@otro.mx' },
      },
      {
        tenantId: 'p', name: 'Sucursal Poniente', access: 'NONE', customerId: null, customerName: 'Roberto P.',
        archived: null, differingFields: [], differingValues: {},
      },
      {
        tenantId: 'x', name: 'Rara', access: 'NONE', customerId: null, customerName: 'Alguien',
        archived: null, differingFields: [], differingValues: {},
      },
    ])
    expect(linked.decisions).toEqual([
      {
        id: 'd-1', status: 'DISTINCT', matchedBy: ['EMAIL'], byName: 'Ana', at: '2026-12-12T10:00:00.000Z',
        other: { tenantId: 's', name: 'Sucursal Sur', customerId: null, customerName: 'Roberto Pérez Ruiz' },
      },
      {
        id: 'd-2', status: 'PENDING', matchedBy: ['PHONE'], byName: null, at: null,
        other: { tenantId: 'p', name: 'Sucursal Poniente', customerId: null, customerName: 'R' },
      },
    ])
  })

  it('an unlinked customer reads as no group, no branches, and still its decisions', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { groupId: null, branches: [], decisions: [] } })
    expect(await customerLinksApi.getLinked('c-1')).toEqual({ groupId: null, branches: [], decisions: [] })
    vi.mocked(http.get).mockResolvedValue({ data: null })
    expect(await customerLinksApi.getLinked('c-1')).toEqual({ groupId: null, branches: [], decisions: [] })
  })
})

describe('POST /customer-links/copies (§4.1)', () => {
  it('sends include groups and onDuplicate, and parses every status', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        items: [
          {
            sourceCustomerId: 'c-1',
            groupId: 'g-1',
            results: [
              { tenantId: 'n', status: 'CREATED', customerId: 'c-n' },
              { tenantId: 's', status: 'LINKED', customerId: null },
              {
                tenantId: 'p', status: 'SKIPPED', reason: 'POSSIBLE_DUPLICATE',
                candidates: [{ customerId: null, customerName: 'Mónica Herrera', matchedBy: ['PHONE'] }, { nope: 1 }],
              },
              { tenantId: 'o', status: 'SKIPPED', reason: 'SOMETHING_NEW' },
              { tenantId: 'q', status: 'SKIPPED', reason: 'VALIDATION', code: 'GROUP_CONFLICT', message: 'x' },
              { tenantId: 'r', status: 'FAILED', reason: 'UNEXPECTED' },
              { tenantId: 't', status: 'WEIRD' },
              { status: 'CREATED' },
            ],
          },
          { sourceCustomerId: 'c-2', error: 'NOT_FOUND' },
          { nope: true },
        ],
      },
    })
    const request = [
      {
        sourceCustomerId: 'c-1',
        targets: [{ tenantId: 'n', include: { data: true, fiscal: true, commercial: false, notes: true, addresses: true, pets: true }, onDuplicate: 'ASK' as const }],
      },
    ]
    const outcome = await customerLinksApi.copy(request)
    expect(http.post).toHaveBeenCalledWith('/customer-links/copies', { items: request })
    expect(outcome).toHaveLength(2)
    expect(outcome[0]!.groupId).toBe('g-1')
    expect(outcome[0]!.results).toEqual([
      { tenantId: 'n', status: 'CREATED', customerId: 'c-n' },
      { tenantId: 's', status: 'LINKED', customerId: null },
      {
        tenantId: 'p', status: 'SKIPPED', reason: 'POSSIBLE_DUPLICATE', customerId: null, code: null, message: null,
        candidates: [{ customerId: null, customerName: 'Mónica Herrera', matchedBy: ['PHONE'] }],
      },
      { tenantId: 'o', status: 'SKIPPED', reason: 'VALIDATION', customerId: null, candidates: [], code: null, message: null },
      { tenantId: 'q', status: 'SKIPPED', reason: 'VALIDATION', customerId: null, candidates: [], code: 'GROUP_CONFLICT', message: 'x' },
      { tenantId: 'r', status: 'FAILED' },
      { tenantId: 't', status: 'FAILED' },
    ])
    expect(outcome[1]).toEqual({ sourceCustomerId: 'c-2', groupId: null, error: 'NOT_FOUND', results: [] })
  })
})

describe('POST /customers/duplicate-check (§5.1)', () => {
  it('sends the phone as digits with its country code, the email trimmed, and the edited customer', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        matches: [
          {
            tenantId: 'n', branchName: 'Sucursal Norte', customerId: 'c-n', customerName: 'Roberto Pérez Gómez',
            matchedBy: ['PHONE'], access: 'EDIT', linked: false, decision: null, matchToken: 'tok-1',
          },
          {
            tenantId: 'p', branchName: 'Sucursal Poniente', customerId: 'leak', customerName: 'Roberto Pérez',
            matchedBy: ['EMAIL'], access: 'NONE', decision: 'PENDING', matchToken: 'tok-2',
          },
          { tenantId: 'z', branchName: 'Z', customerName: 'Sin coincidencia', matchedBy: [], access: 'READ' },
          { branchName: 'sin tenant' },
        ],
      },
    })
    const matches = await customerLinksApi.duplicateCheck({
      phoneCountryCode: '+52', phone: '55 1234-5678', email: '  Roberto@Mail.mx ', customerId: 'c-1',
    })
    expect(http.post).toHaveBeenCalledWith('/customers/duplicate-check', {
      phoneCountryCode: '52', phone: '5512345678', email: 'Roberto@Mail.mx', customerId: 'c-1',
    })
    expect(matches).toEqual([
      {
        tenantId: 'n', branchName: 'Sucursal Norte', customerId: 'c-n', customerName: 'Roberto Pérez Gómez',
        matchedBy: ['PHONE'], access: 'EDIT', decision: null, matchToken: 'tok-1', linkable: true, linkReason: null,
      },
      {
        tenantId: 'p', branchName: 'Sucursal Poniente', customerId: null, customerName: 'Roberto Pérez',
        matchedBy: ['EMAIL'], access: 'NONE', decision: 'PENDING', matchToken: 'tok-2', linkable: true, linkReason: null,
      },
    ])
  })

  it('omits what is empty and never sends a phone without its country code', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: {} })
    expect(await customerLinksApi.duplicateCheck({ phoneCountryCode: '', phone: '5512345678', email: '' })).toEqual([])
    expect(http.post).toHaveBeenCalledWith('/customers/duplicate-check', {})
  })
})

describe('POST /customer-links/decisions (§5.2)', () => {
  it('sends the answer and reads the status', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { status: 'LINKED', groupId: 'g-1' } })
    const body = { customerId: 'c-1', other: { tenantId: 'n', matchToken: 'tok' }, answer: 'SAME' as const }
    expect(await customerLinksApi.decide(body)).toEqual({ status: 'LINKED', groupId: 'g-1', decisionId: null })
    expect(http.post).toHaveBeenCalledWith('/customer-links/decisions', body)
    vi.mocked(http.post).mockResolvedValue({ data: { status: 'DISTINCT', decisionId: 'd-1' } })
    expect(await customerLinksApi.decide({ ...body, answer: 'DISTINCT' })).toEqual({ status: 'DISTINCT', groupId: null, decisionId: 'd-1' })
  })

  it('every error code reads in words', () => {
    const words = (status: number, code?: string) => decisionErrorMessage(httpError(status, code))
    expect(words(404, 'CUSTOMER_NOT_FOUND')).toBe('Ese cliente ya no existe en una de las dos sucursales.')
    expect(words(403, 'NOT_A_MEMBER')).toBe('Ya no perteneces a esa sucursal.')
    expect(words(403, 'TENANT_INACTIVE')).toBe('Esa sucursal está inactiva.')
    expect(words(403, 'NO_PERMISSION')).toBe('Te falta el permiso «Editar clientes» en esta sucursal.')
    expect(words(403)).toBe('Te falta el permiso «Editar clientes» en esta sucursal.')
    expect(words(409, 'LINKED_CONCURRENT_UPDATE')).toBe('Otra persona estaba cambiando estos clientes al mismo tiempo. No se guardó nada.')
    expect(words(409, 'ALREADY_LINKED')).toBe('Ya estaban vinculados.')
    expect(words(409, 'GROUP_CONFLICT')).toBe('No se pudo vincular: quedarían dos clientes de la misma sucursal juntos.')
    expect(words(400, 'CUSTOMERS_DO_NOT_MATCH')).toBe('Ya no comparten teléfono ni correo, así que no hay nada que decidir.')
    expect(words(400, 'INVALID_ARGUMENT')).toBe('La respuesta no es válida. Revisa de nuevo las coincidencias.')
    expect(words(410, 'MATCH_TOKEN_EXPIRED')).toBe('La revisión venció. Vuelve a revisar las coincidencias.')
    expect(words(500)).toBe('No se pudo guardar la respuesta. Reintenta en un momento.')
    expect(decisionErrorMessage(new Error('offline'))).toBe('No se pudo guardar la respuesta. Reintenta en un momento.')
    expect(linkErrorCode(httpError(409, 'GROUP_CONFLICT'))).toBe('GROUP_CONFLICT')
    expect(linkErrorCode(new Error('x'))).toBeNull()
  })

  it('undoes a decision with DELETE', async () => {
    vi.mocked(http.delete).mockResolvedValue({ data: null })
    await customerLinksApi.undoDecision('d-1')
    expect(http.delete).toHaveBeenCalledWith('/customer-links/decisions/d-1')
  })
})

describe('GET /customers/:id/linked/:tenantId/prefill (§5.3)', () => {
  it('reads fields value by value, a redacted phone, addresses and pets', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        fields: {
          firstName: { value: 'Roberto' },
          lastName: { value: 'Pérez Gómez' },
          phone: { redacted: true },
          email: { value: null },
          bogus: { value: 'x' },
          comments: 'raw',
        },
        addresses: [{ id: 'a-1', street: 'Av. Universidad', exteriorNumber: '1450' }, { street: 'sin id' }],
        pets: [{ id: 'p-1', name: 'Luna', species: 'DOG', breed: 'Labrador' }, { id: 'p-2', species: 'CAT' }],
      },
    })
    const prefill = await customerLinksApi.prefill('c-1', 'n')
    expect(http.get).toHaveBeenCalledWith('/customers/c-1/linked/n/prefill')
    expect(prefill.fields).toEqual({
      firstName: { kind: 'value', value: 'Roberto' },
      lastName: { kind: 'value', value: 'Pérez Gómez' },
      phone: { kind: 'redacted' },
      email: { kind: 'value', value: null },
    })
    expect(prefill.addresses).toHaveLength(1)
    expect(prefill.addresses[0]).toMatchObject({ id: 'a-1', street: 'Av. Universidad', exteriorNumber: '1450', city: null })
    expect(prefill.pets).toHaveLength(1)
    expect(prefill.pets[0]).toMatchObject({ id: 'p-1', name: 'Luna', species: 'DOG', breed: 'Labrador', size: null })
  })
})

describe('POST /customer-links and DELETE /customers/:id/link (§5.5)', () => {
  it('links groups and reads each result', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        results: [
          { status: 'LINKED', groupId: 'g-1', merged: true },
          { status: 'SKIPPED', reason: 'ALREADY_LINKED', groupId: 'g-2' },
          { status: 'SKIPPED', reason: 'NEW_ONE' },
          null,
        ],
      },
    })
    const groups = [{ members: [{ tenantId: 'c', customerId: 'c-1' }, { tenantId: 'n', customerId: 'c-n' }] }]
    expect(await customerLinksApi.link(groups, { dryRun: false })).toEqual([
      { status: 'LINKED', groupId: 'g-1', merged: true },
      { status: 'SKIPPED', reason: 'ALREADY_LINKED', groupId: 'g-2' },
      { status: 'SKIPPED', reason: 'NO_PERMISSION', groupId: null },
      { status: 'FAILED' },
    ])
    expect(http.post).toHaveBeenCalledWith('/customer-links', { dryRun: false, groups })
  })

  it('unlinks with DELETE', async () => {
    vi.mocked(http.delete).mockResolvedValue({ data: null })
    await customerLinksApi.unlink('c-1')
    expect(http.delete).toHaveBeenCalledWith('/customers/c-1/link')
  })
})

describe('linkedBranchCount on the customer rows (§3.2)', () => {
  it('reads it on /customers/listing rows, 0 when absent or malformed', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        data: [
          { id: 'a', firstName: 'Ana', linkedBranchCount: 2, createdAt: '2026-01-01' },
          { id: 'b', firstName: 'Beto', createdAt: '2026-01-01' },
          { id: 'c', firstName: 'Caro', linkedBranchCount: -1, createdAt: '2026-01-01' },
        ],
        pagination: { page: 1, limit: 50, total: 3, totalPages: 1 },
        filterSummary: { count: 3 },
      },
    })
    const page = await customerApi.listCustomersListing({ page: 1, limit: 50 })
    expect(page.data.map((row) => row.linkedBranchCount)).toEqual([2, 0, 0])
  })

  it('reads it on /customers items, 0 when absent', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: [
        { id: 'a', firstName: 'Ana', linkedBranchCount: 1, createdAt: '', updatedAt: '' },
        { id: 'b', firstName: 'Beto', createdAt: '', updatedAt: '' },
      ],
    })
    const page = await customerApi.getPaginated({ pageIndex: 0, pageSize: 10 })
    expect(page.data.map((row) => row.linkedBranchCount)).toEqual([1, 0])
  })
})
