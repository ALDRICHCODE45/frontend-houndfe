// linked-customers T3a (handoff 76 §9.2, §9.4; board 07 copy is provisional, §9 rules). The business
// switches «Saldo a favor compartido» and «Crédito compartido»: the API, the explanation with a concrete
// example in the CORRECT direction (the source branch of the store credit owes the selling branch), the
// confirm texts (what changes / what does not) and the 403 NO_PERMISSION_IN_ALL_BRANCHES in words.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpGet = vi.fn()
const httpPut = vi.fn()
beforeEach(() => vi.clearAllMocks())
vi.mock('@/core/shared/api/http', () => ({
  http: { get: (...args: unknown[]) => httpGet(...args), put: (...args: unknown[]) => httpPut(...args) },
}))

const { linkedMoneySettingsApi } = await import('../api/linkedMoneySettings.api')
const {
  exampleBranches,
  settingCopy,
  switchConfirmCopy,
  settingsSaveErrorMessage,
  updatedByLine,
} = await import('../utils/linkedMoneySettingsCopy')

describe('GET/PUT /business-settings/linked-customers', () => {
  it('reads both switches (false by default) and who changed them', async () => {
    httpGet.mockResolvedValue({
      data: { sharedStoreCredit: false, sharedCredit: false, updatedAt: '2026-12-12T21:57:24.352Z', updatedBy: null },
    })
    expect(await linkedMoneySettingsApi.get()).toEqual({
      sharedStoreCredit: false, sharedCredit: false, updatedAt: '2026-12-12T21:57:24.352Z', updatedBy: null,
    })
    expect(httpGet).toHaveBeenCalledWith('/business-settings/linked-customers')
  })

  it('reads anything that is not exactly true as off', async () => {
    httpGet.mockResolvedValue({ data: { sharedStoreCredit: 'yes', updatedBy: { userId: 'u', name: 'Ana' } } })
    expect(await linkedMoneySettingsApi.get()).toEqual({
      sharedStoreCredit: false, sharedCredit: false, updatedAt: null, updatedBy: { userId: 'u', name: 'Ana' },
    })
  })

  it('PUTs only the switch that changes', async () => {
    httpPut.mockResolvedValue({ data: { sharedStoreCredit: true, sharedCredit: false, updatedAt: null, updatedBy: null } })
    await linkedMoneySettingsApi.put({ sharedStoreCredit: true })
    expect(httpPut).toHaveBeenCalledWith('/business-settings/linked-customers', { sharedStoreCredit: true })
  })
})

describe('the example names two real branches', () => {
  const memberships = [
    { id: 'centro', name: 'Sucursal Centro' },
    { id: 'norte', name: 'Sucursal Norte' },
    { id: 'base', name: 'Integration Baseline Tenant' },
  ]

  it('sells in the session branch with the store credit of the next branch, in membership order', () => {
    expect(exampleBranches(memberships, 'centro')).toEqual({ source: 'Sucursal Norte', seller: 'Sucursal Centro' })
    expect(exampleBranches(memberships, 'norte')).toEqual({ source: 'Sucursal Centro', seller: 'Sucursal Norte' })
  })

  it('falls back to «Centro» and «Norte» with fewer than two branches', () => {
    expect(exampleBranches([{ id: 'centro', name: 'Sucursal Centro' }], 'centro')).toEqual({ source: 'Centro', seller: 'Norte' })
  })
})

describe('switch explanations', () => {
  const names = { source: 'Centro', seller: 'Norte' }

  it('store credit: the source branch owes the selling branch (never the reverse)', () => {
    const copy = settingCopy('sharedStoreCredit', names)
    expect(copy.label).toBe('Saldo a favor compartido')
    expect(copy.example).toBe('Ejemplo: si el cliente usa en Norte $200.00 de su saldo de Centro, Centro le debe $200.00 a Norte.')
    expect(copy.example).not.toContain('Norte le debe')
  })

  it('store credit with the branches swapped keeps the rule: source owes seller', () => {
    expect(settingCopy('sharedStoreCredit', { source: 'Norte', seller: 'Centro' }).example).toBe(
      'Ejemplo: si el cliente usa en Centro $200.00 de su saldo de Norte, Norte le debe $200.00 a Centro.',
    )
  })

  it('credit: the total debt against the limit of the branch that sells', () => {
    const copy = settingCopy('sharedCredit', names)
    expect(copy.label).toBe('Crédito compartido')
    expect(copy.description).toContain('límite')
    expect(copy.example).toBe(
      'Ejemplo: con límite de $2,000.00 en Norte y deudas de $500.00 en Norte y $1,000.00 en Centro, en Norte le quedan $500.00 disponibles.',
    )
  })
})

describe('confirm before turning a switch on or off', () => {
  const names = { source: 'Centro', seller: 'Norte' }

  it('store credit ON: says what changes, the direction, and that balances stay where they are', () => {
    const copy = switchConfirmCopy('sharedStoreCredit', true, names)
    expect(copy.title).toBe('¿Prender el saldo a favor compartido?')
    expect(copy.confirmLabel).toBe('Prender saldo compartido')
    expect(copy.changes.join(' ')).toContain('Centro le debe a Norte')
    expect(copy.unchanged).toContain('Los saldos que ya existen se quedan en su sucursal: no se mueve ni se junta dinero.')
  })

  it('store credit OFF: what is owed between branches stays until it is settled', () => {
    const copy = switchConfirmCopy('sharedStoreCredit', false, names)
    expect(copy.title).toBe('¿Apagar el saldo a favor compartido?')
    expect(copy.confirmLabel).toBe('Apagar saldo compartido')
    expect(copy.unchanged.join(' ')).toContain('Cuentas entre sucursales')
    expect(copy.unchanged).toContain('Los saldos que ya existen se quedan en su sucursal: no se mueve ni se junta dinero.')
  })

  it('credit ON and OFF: limits and debts stay; nothing moves', () => {
    const on = switchConfirmCopy('sharedCredit', true, names)
    expect(on.title).toBe('¿Prender el crédito compartido?')
    expect(on.unchanged.join(' ')).toContain('no se mueve dinero')
    const off = switchConfirmCopy('sharedCredit', false, names)
    expect(off.title).toBe('¿Apagar el crédito compartido?')
    expect(off.changes.join(' ')).toContain('solo la deuda del cliente en ella')
  })

  it('every confirm says it applies to operations that start after saving', () => {
    for (const key of ['sharedStoreCredit', 'sharedCredit'] as const) {
      for (const on of [true, false]) {
        expect(switchConfirmCopy(key, on, names).changes).toContain('Aplica a los cobros que empiecen después de guardar.')
      }
    }
  })
})

describe('settingsSaveErrorMessage', () => {
  it('403 NO_PERMISSION_IN_ALL_BRANCHES names the requirement and the missing branches', () => {
    const error = {
      response: {
        status: 403,
        data: {
          error: 'NO_PERMISSION_IN_ALL_BRANCHES',
          branches: [{ tenantId: 'n', name: 'Sucursal Norte' }, { tenantId: 's', name: 'Sucursal Sur' }],
        },
      },
    }
    expect(settingsSaveErrorMessage(error)).toBe(
      'No se guardó: para cambiar este ajuste necesitas el permiso «Cambiar si el crédito y el saldo a favor se comparten» en todas las sucursales activas. Te falta en Sucursal Norte y Sucursal Sur.',
    )
  })

  it('403 without the list still says the requirement', () => {
    expect(settingsSaveErrorMessage({ response: { status: 403, data: { error: 'NO_PERMISSION_IN_ALL_BRANCHES' } } })).toBe(
      'No se guardó: para cambiar este ajuste necesitas el permiso «Cambiar si el crédito y el saldo a favor se comparten» en todas las sucursales activas.',
    )
  })

  it('anything else asks to retry', () => {
    expect(settingsSaveErrorMessage(new Error('x'))).toBe('No se guardó el cambio. Revisa tu conexión e intenta de nuevo.')
  })
})

describe('updatedByLine', () => {
  it('names who changed it last and when', () => {
    expect(updatedByLine({ sharedCredit: false, sharedStoreCredit: false, updatedAt: '2026-12-12T21:57:24.352Z', updatedBy: { userId: 'u', name: 'Ana López' } })).toMatch(
      /^Último cambio: Ana López · 12 dic, \d{2}:\d{2}$/,
    )
  })
  it('is null when nobody changed it yet', () => {
    expect(updatedByLine({ sharedCredit: false, sharedStoreCredit: false, updatedAt: '2026-12-12T21:57:24.352Z', updatedBy: null })).toBeNull()
  })
})
