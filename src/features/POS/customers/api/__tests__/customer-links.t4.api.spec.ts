/**
 * linked-customers T4 (handoff 76 §5.1 `linkable`, §5.4 inbox, §6 preview/apply/preference, §7.1
 * history): typed, defensive transport. Unknown values fall back to the safest reading; with `NONE`
 * nothing but the name and the branch survives (S5).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { customerLinksApi, decisionErrorMessage, inboxErrorMessage } from '../customer-links.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

beforeEach(() => vi.clearAllMocks())

const httpError = (status: number, code?: string) => ({ isAxiosError: true, response: { status, data: code ? { code } : {} } })

describe('POST /customers/duplicate-check `linkable` (§5.1, optional while it lands)', () => {
  it('reads linkable and GROUP_CONFLICT, and an absent flag as linkable', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        matches: [
          { tenantId: 'n', branchName: 'Norte', customerId: 'c-n', customerName: 'Ana', matchedBy: ['PHONE'], access: 'EDIT', linkable: false, linkReason: 'GROUP_CONFLICT', matchToken: 't1' },
          { tenantId: 's', branchName: 'Sur', customerId: 'c-s', customerName: 'Ana', matchedBy: ['EMAIL'], access: 'READ', matchToken: 't2' },
          { tenantId: 'p', branchName: 'Poniente', customerId: null, customerName: 'Ana', matchedBy: ['EMAIL'], access: 'NONE', linkable: true, linkReason: 'GROUP_CONFLICT', matchToken: 't3' },
        ],
      },
    })
    const matches = await customerLinksApi.duplicateCheck({ email: 'a@b.mx' })
    expect(matches.map((match) => [match.tenantId, match.linkable, match.linkReason])).toEqual([
      ['n', false, 'GROUP_CONFLICT'],
      ['s', true, null],
      ['p', true, null],
    ])
  })

  it('reads a non-linkable match with an unknown reason as GROUP_CONFLICT (the only reason today)', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: { matches: [{ tenantId: 'n', branchName: 'Norte', customerId: 'c', customerName: 'Ana', matchedBy: ['PHONE'], access: 'EDIT', linkable: false, linkReason: 'NEW_THING' }] },
    })
    const [match] = await customerLinksApi.duplicateCheck({ email: 'a@b.mx' })
    expect(match).toMatchObject({ linkable: false, linkReason: 'GROUP_CONFLICT' })
  })
})

describe('Possible duplicates inbox (§5.4)', () => {
  it('lists pending pairs with paging and drops malformed items; NONE keeps only name and branch', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        items: [
          {
            id: 'd1', status: 'PENDING', matchedBy: ['PHONE', 'EMAIL', 'FAX'],
            customer: { customerId: 'c1', customerName: 'Carlos Medina' },
            other: { tenantId: 's', name: 'Sucursal Sur', customerId: 'o1', customerName: 'Carlos Medina V.' },
            by: { userId: 'u', name: 'Laura' }, at: '2026-12-12T10:00:00.000Z',
          },
          { id: 'd2', status: 'PENDING', matchedBy: ['EMAIL'], customer: { customerId: 'c2', customerName: 'Diego' }, other: { tenantId: 'p', name: 'Poniente', customerId: null, customerName: 'Diego C.' }, by: null, at: '2026-12-11T10:00:00.000Z' },
          { id: 'd3', status: 'PENDING', matchedBy: [], customer: { customerId: 'c3', customerName: 'x' }, other: { tenantId: 'p', name: 'P', customerName: 'y' } },
          { id: 'd4', status: 'PENDING', matchedBy: ['PHONE'], customer: null, other: { tenantId: 'p', name: 'P', customerName: 'y' } },
          'nope',
        ],
        nextCursor: 'cur-2',
      },
    })
    const page = await customerLinksApi.listDecisions({ status: 'PENDING', cursor: 'cur-1' })
    expect(http.get).toHaveBeenCalledWith('/customer-links/decisions', { params: { status: 'PENDING', limit: 50, cursor: 'cur-1' } })
    expect(page.nextCursor).toBe('cur-2')
    expect(page.items).toEqual([
      {
        id: 'd1', status: 'PENDING', matchedBy: ['PHONE', 'EMAIL'],
        customer: { customerId: 'c1', customerName: 'Carlos Medina' },
        other: { tenantId: 's', name: 'Sucursal Sur', customerId: 'o1', customerName: 'Carlos Medina V.' },
        byName: 'Laura', at: '2026-12-12T10:00:00.000Z',
      },
      {
        id: 'd2', status: 'PENDING', matchedBy: ['EMAIL'],
        customer: { customerId: 'c2', customerName: 'Diego' },
        other: { tenantId: 'p', name: 'Poniente', customerId: null, customerName: 'Diego C.' },
        byName: null, at: '2026-12-11T10:00:00.000Z',
      },
    ])
  })

  it('asks DISTINCT without a cursor and reads a bad body as an empty last page', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: null })
    expect(await customerLinksApi.listDecisions({ status: 'DISTINCT' })).toEqual({ items: [], nextCursor: null })
    expect(http.get).toHaveBeenCalledWith('/customer-links/decisions', { params: { status: 'DISTINCT', limit: 50 } })
  })

  it('resolves a pair with SAME or DISTINCT', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { status: 'LINKED', groupId: 'g' } })
    expect(await customerLinksApi.resolveDecision('d1', 'SAME')).toEqual({ status: 'LINKED', groupId: 'g', decisionId: null })
    expect(http.post).toHaveBeenCalledWith('/customer-links/decisions/d1/resolve', { answer: 'SAME' })
  })

  it('says each inbox error in words, never the server message', () => {
    expect(inboxErrorMessage(httpError(409, 'GROUP_CONFLICT'))).toMatch(/dos clientes de la misma sucursal/)
    expect(inboxErrorMessage(httpError(400, 'CUSTOMERS_DO_NOT_MATCH'))).toMatch(/Ya no comparten/)
    expect(inboxErrorMessage(httpError(404, 'DECISION_NOT_FOUND'))).toMatch(/Otra persona ya lo resolvió|ya no está/)
    expect(inboxErrorMessage(httpError(409, 'ALREADY_LINKED'))).toMatch(/Ya estaban vinculados/)
    expect(inboxErrorMessage(httpError(409))).toBe('Uno de los dos clientes cambió al mismo tiempo. No se guardó nada.')
    expect(inboxErrorMessage(httpError(500))).toMatch(/No se pudo/)
    // The §5.2 words stay as they were.
    expect(decisionErrorMessage(httpError(410, 'MATCH_TOKEN_EXPIRED'))).toMatch(/venció/)
  })
})

describe('Linked edits (§6)', () => {
  it('previews: source values, redacted phone, NONE branches and per-key fields', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        groupId: 'g',
        source: { values: { firstName: 'Ana', phone: { redacted: true } }, redacted: ['phone', 7] },
        branches: [
          {
            tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Ana P.', archived: false, token: 'v1.x',
            fields: { firstName: { value: 'Anita', sameAsSource: false }, phone: { redacted: true }, junk: 3 },
          },
          { tenantId: 'p', name: 'Sucursal Poniente', access: 'NONE', customerId: 'leak', customerName: 'Ana', skipReason: 'NOT_A_MEMBER', token: 'leak', fields: { firstName: { value: 'leak', sameAsSource: true } } },
          { tenantId: 'r', name: 'Sucursal Sur', access: 'NONE', customerId: null, customerName: 'Ana' },
          { name: 'sin tenant' },
        ],
      },
    })
    const preview = await customerLinksApi.preview('c1', ['firstName', 'phone'])
    expect(http.post).toHaveBeenCalledWith('/customers/c1/linked/preview', { changes: ['firstName', 'phone'] })
    expect(preview.groupId).toBe('g')
    expect(preview.source).toEqual({ values: { firstName: 'Ana', phone: { redacted: true } }, redacted: ['phone'] })
    expect(preview.branches).toEqual([
      {
        tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Ana P.', token: 'v1.x', skipReason: null,
        fields: { firstName: { kind: 'value', value: 'Anita', sameAsSource: false }, phone: { kind: 'redacted' } },
      },
      { tenantId: 'p', name: 'Sucursal Poniente', access: 'NONE', customerId: null, customerName: 'Ana', token: null, skipReason: 'NOT_A_MEMBER', fields: {} },
      { tenantId: 'r', name: 'Sucursal Sur', access: 'NONE', customerId: null, customerName: 'Ana', token: null, skipReason: null, fields: {} },
    ])
  })

  it('applies and reads each result; UNCHANGED stays its own status and FAILED anything unknown', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        results: [
          { tenantId: 'a', status: 'APPLIED', applied: ['email'], excluded: ['comments'], warnings: ['POSSIBLE_DUPLICATE_THERE', 'OTHER'] },
          { tenantId: 'b', status: 'UNCHANGED', excluded: [] },
          { tenantId: 'c', status: 'SKIPPED', reason: 'CONFLICT', fields: { email: { value: 'x@y.mx' }, phone: { redacted: true } } },
          { tenantId: 'd', status: 'SKIPPED', reason: 'VALIDATION', code: 'VALIDATION_ERROR', message: 'nope' },
          { tenantId: 'e', status: 'SKIPPED', reason: 'WHATEVER' },
          { tenantId: 'f', status: 'FAILED', reason: 'UNEXPECTED' },
          { tenantId: 'g', status: 'BOOM' },
          { status: 'APPLIED' },
        ],
      },
    })
    const results = await customerLinksApi.apply('c1', { changes: ['email'], targets: [{ tenantId: 'a', token: 't' }] })
    expect(http.post).toHaveBeenCalledWith('/customers/c1/linked/apply', { changes: ['email'], targets: [{ tenantId: 'a', token: 't' }] })
    expect(results).toEqual([
      { tenantId: 'a', status: 'APPLIED', applied: ['email'], excluded: ['comments'], warnings: ['POSSIBLE_DUPLICATE_THERE'] },
      { tenantId: 'b', status: 'UNCHANGED' },
      { tenantId: 'c', status: 'SKIPPED', reason: 'CONFLICT', code: null, fields: { email: { kind: 'value', value: 'x@y.mx', sameAsSource: null }, phone: { kind: 'redacted' } } },
      { tenantId: 'd', status: 'SKIPPED', reason: 'VALIDATION', code: 'VALIDATION_ERROR', fields: null },
      { tenantId: 'e', status: 'SKIPPED', reason: 'VALIDATION', code: null, fields: null },
      { tenantId: 'f', status: 'FAILED' },
      { tenantId: 'g', status: 'FAILED' },
    ])
  })

  it('never sends a money key', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { groupId: null, source: { values: {}, redacted: [] }, branches: [] } })
    await customerLinksApi.preview('c1', ['email', 'creditEnabled', 'isTrusted', 'storeCreditBalanceCents', 'sales'])
    expect(http.post).toHaveBeenCalledWith('/customers/c1/linked/preview', { changes: ['email'] })
  })

  it('reads and writes the preference; an unknown value is ASK', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { applyMode: 'SOMETIMES' } })
    expect(await customerLinksApi.getPreference()).toEqual({ applyMode: 'ASK' })
    expect(http.get).toHaveBeenCalledWith('/me/preferences/linked-customers')
    vi.mocked(http.put).mockResolvedValue({ data: { applyMode: 'ALL_EXCEPT_OWN' } })
    expect(await customerLinksApi.setPreference('ALL_EXCEPT_OWN')).toEqual({ applyMode: 'ALL_EXCEPT_OWN' })
    expect(http.put).toHaveBeenCalledWith('/me/preferences/linked-customers', { applyMode: 'ALL_EXCEPT_OWN' })
  })
})

describe('GET /customers/:id/link-history (§7.1)', () => {
  it('reads a page; unknown op/status read as UNKNOWN; malformed events are dropped', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        items: [
          {
            id: 'e1', at: '2026-12-12T14:20:22.000Z', op: 'APPLY', status: 'APPLIED', reason: null, code: null,
            by: { userId: 'u', name: 'Ana' },
            source: { tenantId: 'c', name: 'Centro', customerId: 'c1', customerName: 'Roberto' },
            target: { tenantId: 's', name: 'Sur', customerId: null, customerName: 'Roberto P.' },
            keys: { applied: ['businessName', 'addAddress:a1', 4], excluded: ['comments'] },
            warnings: ['POSSIBLE_DUPLICATE_THERE', 'X'],
          },
          { id: 'e2', at: '2026-12-12T14:00:00.000Z', op: 'TELEPORT', status: 'MAYBE', source: { tenantId: 'c', name: 'Centro', customerId: 'c1', customerName: null }, target: null, by: null },
          { id: 'e3', op: 'LINK' },
        ],
        nextCursor: 'n2',
      },
    })
    const page = await customerLinksApi.linkHistory('c1', 'n1')
    expect(http.get).toHaveBeenCalledWith('/customers/c1/link-history', { params: { limit: 50, cursor: 'n1' } })
    expect(page.nextCursor).toBe('n2')
    expect(page.items).toEqual([
      {
        id: 'e1', at: '2026-12-12T14:20:22.000Z', op: 'APPLY', status: 'APPLIED', reason: null, code: null,
        byName: 'Ana',
        source: { tenantId: 'c', name: 'Centro', customerId: 'c1', customerName: 'Roberto' },
        target: { tenantId: 's', name: 'Sur', customerId: null, customerName: 'Roberto P.' },
        keys: { applied: ['businessName', 'addAddress:a1'], excluded: ['comments'] },
        warnings: ['POSSIBLE_DUPLICATE_THERE'],
      },
      {
        id: 'e2', at: '2026-12-12T14:00:00.000Z', op: 'UNKNOWN', status: 'UNKNOWN', reason: null, code: null,
        byName: null,
        source: { tenantId: 'c', name: 'Centro', customerId: 'c1', customerName: null },
        target: null,
        keys: { applied: [], excluded: [] },
        warnings: [],
      },
    ])
  })
})
