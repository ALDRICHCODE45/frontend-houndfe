/**
 * «Cuándo se descuenta el inventario» and «Stock apartado» (handoff 70 §2): the choices and the plain
 * explanation of each one. Labels are short (a segmented control); the explanation says what changes.
 */
import type { ReservedStockPolicy, StockDeductionMode } from '../interfaces/pos-settings.types'

export const STOCK_MODE_ITEMS: ReadonlyArray<{ value: StockDeductionMode; label: string }> = [
  { value: 'AT_SALE', label: 'Al vender' },
  { value: 'AT_DELIVERY', label: 'Al entregar' },
]

export const RESERVED_POLICY_ITEMS: ReadonlyArray<{ value: ReservedStockPolicy; label: string }> = [
  { value: 'BLOCK', label: 'Bloquear' },
  { value: 'ALLOW_WITH_PIN', label: 'Permitir con PIN de gerente' },
]

const STOCK_MODE_HELP: Record<StockDeductionMode, string> = {
  AT_SALE: 'El inventario baja al cobrar, aunque el pedido se entregue después. Así funciona hoy.',
  AT_DELIVERY:
    'En las ventas por entregar (pedidos, reparto, paquetería y chatbot) el cobro aparta el stock y el inventario baja cuando se entrega. Si la venta se cancela, lo apartado vuelve a estar disponible. Las ventas de mostrador siempre descuentan al cobrar.',
}

const RESERVED_POLICY_HELP: Record<ReservedStockPolicy, string> = {
  BLOCK: 'Nadie puede vender lo que está apartado para ventas por entregar.',
  ALLOW_WITH_PIN:
    'Un gerente puede autorizar con su PIN que se venda lo apartado. La venta por entregar de la que se toma queda con faltante de stock hasta que se vuelva a apartar.',
}

export const stockModeHelp = (mode: StockDeductionMode) => STOCK_MODE_HELP[mode]
export const reservedPolicyHelp = (policy: ReservedStockPolicy) => RESERVED_POLICY_HELP[policy]

/** The mode is captured by each sale when it is charged: a change never touches open sales. */
export const STOCK_MODE_SCOPE_NOTE =
  'El cambio aplica a las ventas que se cobren desde ahora; las que ya se cobraron conservan la forma con la que se cobraron.'
