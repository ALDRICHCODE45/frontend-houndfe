/**
 * linkedMoneySettingsCopy.ts — the words of «Clientes vinculados: crédito y saldo a favor» (handoff 76
 * §9.2–§9.4, linked-customers T3a). Board 07's copy is provisional; these follow §9:
 * - two independent switches (personalization before all-or-nothing, S2), both off by default (S6);
 * - store credit: each branch KEEPS its balance; another branch may USE it, and then the branch the
 *   balance came from owes the selling branch (§9 correction note: «Centro le debe a Norte» when the
 *   customer spends Centro's balance in Norte);
 * - credit: each branch keeps its limit, days and policy; the debt that counts is the customer's in every
 *   linked branch; payments stay per branch;
 * - switching moves no money and rewrites nothing; it applies to operations that start after saving.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { LinkedMoneySettings, LinkedMoneySwitch } from '../interfaces/linkedMoneySettings.types'

export const SETTINGS_PERMISSION_LABEL = 'Cambiar si el crédito y el saldo a favor se comparten'

export interface ExampleBranches {
  /** The branch whose store credit is used (it becomes the debtor). */
  source: string
  /** The branch that sells (it becomes the creditor). */
  seller: string
}

/**
 * Two real branch names for the examples: the session branch sells, the next branch of the user's
 * memberships (server order) holds the store credit. Fewer than two branches: «Centro» and «Norte».
 */
export function exampleBranches(
  memberships: ReadonlyArray<{ id?: string; name?: string | null }>,
  currentTenantId: string,
): ExampleBranches {
  const current = memberships.find((tenant) => tenant.id === currentTenantId)?.name?.trim()
  const other = memberships.find((tenant) => tenant.id !== currentTenantId && tenant.name?.trim())?.name?.trim()
  if (!current || !other) return { source: 'Centro', seller: 'Norte' }
  return { source: other, seller: current }
}

const money = (pesos: number) => formatCentsMXN(pesos * 100)

export interface SettingCopy {
  label: string
  description: string
  example: string
}

export function settingCopy(key: LinkedMoneySwitch, names: ExampleBranches): SettingCopy {
  if (key === 'sharedStoreCredit') {
    return {
      label: 'Saldo a favor compartido',
      description:
        'Cada sucursal conserva su saldo; al cobrar se podrá usar también el que el cliente tiene en otra sucursal vinculada, y esa sucursal le queda debiendo el monto a la que cobró.',
      example: `Ejemplo: si el cliente usa en ${names.seller} ${money(200)} de su saldo de ${names.source}, ${names.source} le debe ${money(200)} a ${names.seller}.`,
    }
  }
  return {
    label: 'Crédito compartido',
    description:
      'Cada sucursal conserva su límite, plazo y regla, pero cuenta la deuda del cliente en todas sus sucursales vinculadas. Los abonos siguen por sucursal.',
    example: `Ejemplo: con límite de ${money(2000)} en ${names.seller} y deudas de ${money(500)} en ${names.seller} y ${money(1000)} en ${names.source}, en ${names.seller} le quedan ${money(500)} disponibles.`,
  }
}

export interface SwitchConfirmCopy {
  title: string
  confirmLabel: string
  changes: string[]
  unchanged: string[]
}

const AFTER_SAVE = 'Aplica a los cobros que empiecen después de guardar.'
const BALANCES_STAY = 'Los saldos que ya existen se quedan en su sucursal: no se mueve ni se junta dinero.'
const UNLINKED_SAME = 'Los clientes que no están vinculados no cambian.'

export function switchConfirmCopy(key: LinkedMoneySwitch, turnOn: boolean, names: ExampleBranches): SwitchConfirmCopy {
  if (key === 'sharedStoreCredit') {
    return turnOn
      ? {
          title: '¿Prender el saldo a favor compartido?',
          confirmLabel: 'Prender saldo compartido',
          changes: [
            'Al cobrar a un cliente vinculado se podrá usar el saldo a favor que tiene en otra sucursal.',
            `Cada uso queda en «Cuentas entre sucursales»: si en ${names.seller} se usa saldo de ${names.source}, ${names.source} le debe a ${names.seller}.`,
            AFTER_SAVE,
          ],
          unchanged: [BALANCES_STAY, UNLINKED_SAME, 'En pedidos de WhatsApp el bot sigue usando solo el saldo de su sucursal.'],
        }
      : {
          title: '¿Apagar el saldo a favor compartido?',
          confirmLabel: 'Apagar saldo compartido',
          changes: ['Cada sucursal solo podrá usar el saldo a favor que el cliente tiene en ella.', AFTER_SAVE],
          unchanged: [
            BALANCES_STAY,
            'Lo que una sucursal ya le debe a otra sigue en «Cuentas entre sucursales» hasta que se registre su liquidación.',
            'Si se cancela una venta que usó saldo de otra sucursal, ese saldo vuelve a su sucursal.',
          ],
        }
  }
  return turnOn
    ? {
        title: '¿Prender el crédito compartido?',
        confirmLabel: 'Prender crédito compartido',
        changes: [
          'El crédito disponible de un cliente vinculado se calculará con su deuda en todas sus sucursales vinculadas, contra el límite de la sucursal donde compra.',
          'Una venta vencida en cualquier sucursal vinculada contará como vencida en todas.',
          'Algunos clientes podrían quedarse sin crédito disponible al sumar sus deudas: podrán pagar, pero no comprar a crédito, hasta bajarla.',
          AFTER_SAVE,
        ],
        unchanged: [
          'Los límites, plazos y reglas de crédito de cada sucursal no cambian.',
          'Cada deuda sigue en la venta de su sucursal y cada abono paga ventas de la sucursal donde se hace: no se mueve dinero.',
          UNLINKED_SAME,
        ],
      }
    : {
        title: '¿Apagar el crédito compartido?',
        confirmLabel: 'Apagar crédito compartido',
        changes: ['Cada sucursal volverá a contar solo la deuda del cliente en ella.', AFTER_SAVE],
        unchanged: ['Los límites, las deudas y los abonos no cambian: no se mueve dinero.'],
      }
}

interface ApiErrorShape {
  response?: { status?: number; data?: Record<string, unknown> }
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

export function settingsSaveErrorMessage(error: unknown): string {
  const response = (error as ApiErrorShape | null)?.response
  const data = response?.data ?? {}
  if (data.error === 'NO_PERMISSION_IN_ALL_BRANCHES' || response?.status === 403) {
    const base = `No se guardó: para cambiar este ajuste necesitas el permiso «${SETTINGS_PERMISSION_LABEL}» en todas las sucursales activas.`
    const names = Array.isArray(data.branches)
      ? data.branches
          .map((branch) => (branch && typeof branch === 'object' ? (branch as Record<string, unknown>).name : null))
          .filter((name): name is string => typeof name === 'string' && name.length > 0)
      : []
    return names.length ? `${base} Te falta en ${joinNames(names)}.` : base
  }
  return 'No se guardó el cambio. Revisa tu conexión e intenta de nuevo.'
}

export function updatedByLine(settings: LinkedMoneySettings): string | null {
  if (!settings.updatedBy) return null
  const when = settings.updatedAt ? ` · ${formatShortDateTime(settings.updatedAt)}` : ''
  return `Último cambio: ${settings.updatedBy.name}${when}`
}
