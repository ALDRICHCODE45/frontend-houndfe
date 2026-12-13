/**
 * linked-customers T2 (board 04, S2-S4; handoff 76 §4.1): «Copiar a sucursales…» — branches
 * without permission disabled with the reason, what is copied as chips (commercial off), money
 * never copied in words, ASK by default, POSSIBLE_DUPLICATE with «Vincular con este» / «Crear
 * otro», per-branch results and an idempotent «Reintentar».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerCopyToBranchesDialog from '../linked/CustomerCopyToBranchesDialog.vue'
import { customerLinksApi } from '../../api/customer-links.api'

vi.mock('../../api/customer-links.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/customer-links.api')>()
  return { ...actual, customerLinksApi: { listBranches: vi.fn(), copy: vi.fn(), decide: vi.fn() } }
})

const ana = { id: 'c-1', fullName: 'Ana Sofía Treviño' }
const monica = { id: 'c-2', fullName: 'Mónica Herrera Salas' }

function mountDialog(customers = [ana]) {
  return mountWithUApp(CustomerCopyToBranchesDialog, {
    props: { open: true, customers, currentBranchName: 'Sucursal Centro' },
    attachTo: document.body,
  })
}

const option = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((el) => el.textContent?.includes(name))!
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === label)
const chip = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((el) => el.textContent?.includes(label))!
const result = (tenant: string, customer = 'c-1') =>
  document.querySelector<HTMLElement>(`[data-testid="customer-copy-result"][data-tenant="${tenant}"][data-customer="${customer}"]`)!

beforeEach(() => {
  vi.mocked(customerLinksApi.listBranches).mockReset().mockResolvedValue([
    { tenantId: 'n', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true },
    { tenantId: 's', name: 'Sucursal Sur', canRead: true, canCreate: true, canEdit: true },
    { tenantId: 'p', name: 'Sucursal Poniente', canRead: false, canCreate: false, canEdit: false },
  ])
  vi.mocked(customerLinksApi.copy).mockReset()
  vi.mocked(customerLinksApi.decide).mockReset()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('CustomerCopyToBranchesDialog', () => {
  it('offers every branch, the one without permission disabled with the reason in words', async () => {
    mountDialog()
    await flushPromises()
    expect(option('Sucursal Poniente').getAttribute('aria-disabled')).toBe('true')
    expect(option('Sucursal Poniente').textContent).toContain('Te falta el permiso «Crear clientes» en Sucursal Poniente.')
    expect(document.body.textContent).toContain('0 de 2 sucursales')
  })

  it('copies data, fiscal, notes, addresses and pets by default, never the commercial group, and says money is never copied', async () => {
    vi.mocked(customerLinksApi.copy).mockResolvedValue([
      { sourceCustomerId: 'c-1', groupId: 'g', error: null, results: [{ tenantId: 'n', status: 'CREATED', customerId: 'c-n' }] },
    ])
    const wrapper = mountDialog()
    await flushPromises()
    expect(chip('Lista de precios y forma de pago').getAttribute('aria-pressed')).toBe('false')
    expect(chip('Mascotas').getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('[data-testid="customer-copy-never"]')!.textContent).toContain(
      'Nunca se copian ventas, cobros, saldo a favor, crédito ni deuda.',
    )
    chip('Notas').click()
    option('Sucursal Norte').click()
    await flushPromises()
    expect(document.body.textContent).toContain('Se creará 1 cliente en Sucursal Norte.')
    button('Copiar a 1 sucursal')!.click()
    await flushPromises()
    expect(customerLinksApi.copy).toHaveBeenCalledWith([
      {
        sourceCustomerId: 'c-1',
        targets: [{ tenantId: 'n', include: { data: true, fiscal: true, commercial: false, notes: false, addresses: true, pets: true }, onDuplicate: 'ASK' }],
      },
    ])
    expect(result('n').textContent).toContain('Creado')
    expect(wrapper.emitted('copied')).toHaveLength(1)
  })

  it('asks for at least one branch before copying', async () => {
    mountDialog()
    await flushPromises()
    button('Copiar')!.click()
    await flushPromises()
    expect(document.body.textContent).toContain('Elige al menos una sucursal.')
    expect(customerLinksApi.copy).not.toHaveBeenCalled()
  })

  it('a possible duplicate offers «Vincular con este» (by id) and «Crear otro» (CREATE)', async () => {
    vi.mocked(customerLinksApi.copy)
      .mockResolvedValueOnce([
        {
          sourceCustomerId: 'c-2', groupId: null, error: null,
          results: [
            { tenantId: 'n', status: 'SKIPPED', reason: 'POSSIBLE_DUPLICATE', customerId: null, code: null, message: null, candidates: [{ customerId: 'c-n', customerName: 'Mónica Herrera', matchedBy: ['PHONE'] }] },
            { tenantId: 's', status: 'SKIPPED', reason: 'POSSIBLE_DUPLICATE', customerId: null, code: null, message: null, candidates: [{ customerId: null, customerName: 'Mónica H.', matchedBy: ['EMAIL'] }] },
          ],
        },
      ])
      .mockResolvedValueOnce([{ sourceCustomerId: 'c-2', groupId: 'g', error: null, results: [{ tenantId: 's', status: 'CREATED', customerId: 'c-s' }] }])
    vi.mocked(customerLinksApi.decide).mockResolvedValue({ status: 'LINKED', groupId: 'g', decisionId: null })
    const wrapper = mountDialog([monica])
    await flushPromises()
    option('Sucursal Norte').click()
    await flushPromises()
    option('Sucursal Sur').click()
    await flushPromises()
    button('Copiar a 2 sucursales')!.click()
    await flushPromises()
    expect(document.body.textContent).toContain('2 ya existen allí: dinos qué hacer.')
    expect(document.body.textContent).not.toContain('Se crearon 0')
    expect(result('n', 'c-2').textContent).toContain('Mónica Herrera · mismo teléfono')
    expect(result('s', 'c-2').textContent).toContain('Solo ves el nombre')

    ;[...result('n', 'c-2').querySelectorAll('button')].find((el) => el.textContent?.includes('Vincular con este'))!.click()
    await flushPromises()
    expect(customerLinksApi.decide).toHaveBeenCalledWith({ customerId: 'c-2', other: { tenantId: 'n', customerId: 'c-n' }, answer: 'SAME' })
    expect(result('n', 'c-2').textContent).toContain('Vinculado')

    ;[...result('s', 'c-2').querySelectorAll('button')].find((el) => el.textContent?.includes('Crear otro'))!.click()
    await flushPromises()
    expect(vi.mocked(customerLinksApi.copy).mock.calls[1]![0]).toEqual([
      { sourceCustomerId: 'c-2', targets: [{ tenantId: 's', include: expect.any(Object), onDuplicate: 'CREATE' }] },
    ])
    expect(result('s', 'c-2').textContent).toContain('Creado')
    expect(wrapper.emitted('copied')!.length).toBeGreaterThanOrEqual(2)
  })

  it('a hidden lone candidate links through the copy (LINK)', async () => {
    vi.mocked(customerLinksApi.copy)
      .mockResolvedValueOnce([
        { sourceCustomerId: 'c-1', groupId: null, error: null, results: [{ tenantId: 'n', status: 'SKIPPED', reason: 'POSSIBLE_DUPLICATE', customerId: null, code: null, message: null, candidates: [{ customerId: null, customerName: 'Ana T.', matchedBy: ['PHONE'] }] }] },
      ])
      .mockResolvedValueOnce([{ sourceCustomerId: 'c-1', groupId: 'g', error: null, results: [{ tenantId: 'n', status: 'LINKED', customerId: null }] }])
    mountDialog()
    await flushPromises()
    option('Sucursal Norte').click()
    await flushPromises()
    button('Copiar a 1 sucursal')!.click()
    await flushPromises()
    ;[...result('n').querySelectorAll('button')].find((el) => el.textContent?.includes('Vincular con este'))!.click()
    await flushPromises()
    expect(vi.mocked(customerLinksApi.copy).mock.calls[1]![0]![0]!.targets[0]!.onDuplicate).toBe('LINK')
    expect(result('n').textContent).toContain('Vinculado')
  })

  it('a failed branch is retried alone, and a retry that fails says it in words', async () => {
    vi.mocked(customerLinksApi.copy)
      .mockResolvedValueOnce([{ sourceCustomerId: 'c-1', groupId: null, error: null, results: [{ tenantId: 'n', status: 'FAILED' }] }])
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([{ sourceCustomerId: 'c-1', groupId: 'g', error: null, results: [{ tenantId: 'n', status: 'SKIPPED', reason: 'ALREADY_LINKED', customerId: 'c-n', code: null, message: null, candidates: [] }] }])
    mountDialog()
    await flushPromises()
    option('Sucursal Norte').click()
    await flushPromises()
    button('Copiar a 1 sucursal')!.click()
    await flushPromises()
    expect(result('n').textContent).toContain('No se creó nada en Sucursal Norte. Reintentar es seguro: no duplica.')
    button('Reintentar en Sucursal Norte')!.click()
    await flushPromises()
    expect(result('n').querySelector('[role="alert"]')!.textContent).toContain('No se pudo guardar la respuesta. Reintenta en un momento.')
    button('Reintentar en Sucursal Norte')!.click()
    await flushPromises()
    expect(result('n').textContent).toContain('Ya estaba vinculado en Sucursal Norte; no se duplicó.')
  })

  it('a single-branch user is told there is nowhere to copy', async () => {
    vi.mocked(customerLinksApi.listBranches).mockResolvedValue([])
    mountDialog()
    await flushPromises()
    expect(document.body.textContent).toContain('Solo perteneces a Sucursal Centro, así que no hay a dónde copiar.')
  })
})

// linked-customers T4 · L8 M3 (§4.1: at most 200 customers per request).
describe('CustomerCopyToBranchesDialog · large selections', () => {
  it('splits 450 customers into calls of 200, 200 and 50, in order, and shows every result', async () => {
    const many = Array.from({ length: 450 }, (_, index) => ({ id: `c-${index}`, fullName: `Cliente ${index}` }))
    vi.mocked(customerLinksApi.copy).mockImplementation(async (items) =>
      items.map((item) => ({ sourceCustomerId: item.sourceCustomerId, groupId: 'g', error: null, results: [{ tenantId: 'n', status: 'CREATED' as const, customerId: `${item.sourceCustomerId}-n` }] })),
    )
    mountDialog(many)
    await flushPromises()
    option('Sucursal Norte').click()
    await flushPromises()
    button('Copiar a 1 sucursal')!.click()
    await flushPromises()
    const calls = vi.mocked(customerLinksApi.copy).mock.calls.map(([items]) => items)
    expect(calls.map((items) => items.length)).toEqual([200, 200, 50])
    expect(calls.flat().map((item) => item.sourceCustomerId)).toEqual(many.map((customer) => customer.id))
    expect(result('n', 'c-0')).toBeTruthy()
    expect(result('n', 'c-449')).toBeTruthy()
  })
})
