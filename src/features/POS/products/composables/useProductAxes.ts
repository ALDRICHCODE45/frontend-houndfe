/**
 * useProductAxes — The four axes endpoints of a saved product (handoff 68 «Editar los ejes»).
 *
 * - Rename, reorder and remove ask first (useConfirm) and say plainly what happens to the
 *   variant names; saved sales, quotes and other records keep their text (handoff «Notas»).
 * - Every endpoint answers the full product detail: it replaces the cached detail and, when it
 *   carries them, the cached variants (no refetch). The list is invalidated (names may change).
 * - Errors read in Spanish (handoff copy); removing an axis that would repeat a combination shows
 *   the backend message, which names the clashing variants.
 */
import { nextTick, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { productApi } from '../api/product.api'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { translateServerMessage } from '@/core/shared/utils/error.utils'
import { useConfirm } from '@/core/shared/composables/useConfirm'
import { variantAxisErrorMessage } from '../utils/variantAxes'
import type {
  AddProductAxisBody,
  ProductAxis,
  ProductDetailWithVariants,
} from '../interfaces/product.types'

type Toast = (options: { title: string; description?: string; color?: 'success' | 'error' }) => void

interface UseProductAxesOptions {
  productId: MaybeRefOrGetter<string>
  tenantId: MaybeRefOrGetter<string>
  toast: Toast
  /** Runs right before the cached product is replaced (the view keeps its unsaved form edits). */
  beforeReplace?: () => void
}

const KEEP_TEXT = 'Las ventas, cotizaciones y demás registros ya guardados conservan su texto.'
const GENERIC_ERROR = 'No pudimos completar la operación. Reintenta en unos segundos.'
/** UX audit 5.7 / X.1: the axis confirmations use the 44px dialog footer. */
const DIALOG_CLASS = 'hf-dialog'

/** UX audit 5.7: the reorder confirmation shows a real variant, «Chico / Azul» → «Azul / Chico». */
export interface AxisReorderExample {
  from: string
  to: string
}

function serverMessage(error: unknown): string | null {
  const message = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message
  return typeof message === 'string' && message ? translateServerMessage(message) : null
}

export function useProductAxes(options: UseProductAxesOptions) {
  const queryClient = useQueryClient()
  const { confirm } = useConfirm()
  const isPending = shallowRef(false)
  const error = shallowRef('')

  async function replaceProduct(detail: ProductDetailWithVariants) {
    const tenantId = toValue(options.tenantId)
    const productId = toValue(options.productId)
    const { variants, ...product } = detail
    options.beforeReplace?.()
    queryClient.setQueryData(productQueryKeys.detail(tenantId, productId), product)
    if (variants) queryClient.setQueryData(productQueryKeys.variants(tenantId, productId), variants)
    else await queryClient.invalidateQueries({ queryKey: productQueryKeys.variants(tenantId, productId) })
    await nextTick()
    void queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenantId) })
  }

  async function run(
    request: () => Promise<ProductDetailWithVariants>,
    success: { title: string; description: string },
    errorTitle: string,
    preferServerMessage = false,
  ): Promise<boolean> {
    isPending.value = true
    error.value = ''
    try {
      await replaceProduct(await request())
      options.toast({ ...success, color: 'success' })
      return true
    } catch (cause) {
      const message = variantAxisErrorMessage(cause, { preferServerMessage }) ?? serverMessage(cause) ?? GENERIC_ERROR
      error.value = message
      options.toast({ title: errorTitle, description: message, color: 'error' })
      return false
    } finally {
      isPending.value = false
    }
  }

  /** Adding needs no extra question: its form already says what happens to the names. */
  function addAxis(body: AddProductAxisBody): Promise<boolean> {
    return run(
      () => productApi.addAxis(toValue(options.productId), body),
      { title: 'Eje agregado', description: `Las variantes ya tienen ${body.name}.` },
      'No se pudo agregar el eje',
    )
  }

  async function renameAxis(axis: ProductAxis, name: string): Promise<boolean> {
    const ok = await confirm({
      title: '¿Cambiar el nombre del eje?',
      description: `El eje «${axis.name}» pasa a llamarse «${name}» en todas las variantes. Sus nombres no cambian porque solo llevan los valores. ${KEEP_TEXT}`,
      confirmLabel: 'Cambiar nombre',
      cancelLabel: 'Cancelar',
      dialogClass: DIALOG_CLASS,
    })
    if (!ok) return false
    return run(
      () => productApi.renameAxis(toValue(options.productId), axis.id, { name }),
      { title: 'Eje actualizado', description: `El eje ahora se llama ${name}.` },
      'No se pudo cambiar el nombre del eje',
    )
  }

  async function reorderAxes(axisIds: string[], example?: AxisReorderExample | null): Promise<boolean> {
    const sample = example && example.from !== example.to ? `«${example.from}» pasa a «${example.to}»` : null
    const ok = await confirm({
      title: '¿Cambiar el orden de los ejes?',
      description: `Los nombres de todas las variantes se vuelven a armar con el nuevo orden${sample ? ` (por ejemplo, ${sample})` : ''}. ${KEEP_TEXT}`,
      confirmLabel: 'Cambiar orden',
      cancelLabel: 'Cancelar',
      dialogClass: DIALOG_CLASS,
    })
    if (!ok) return false
    return run(
      () => productApi.reorderAxes(toValue(options.productId), { axisIds }),
      { title: 'Orden guardado', description: 'Los nombres de las variantes ya siguen el nuevo orden.' },
      'No se pudo cambiar el orden',
    )
  }

  async function removeAxis(axis: ProductAxis, isLast: boolean): Promise<boolean> {
    const effect = isLast
      ? `Las variantes se quedan con su nombre actual y sin ejes; después puedes agregar otro.`
      : `Se borran los valores de ${axis.name} en todas las variantes y sus nombres se vuelven a armar con los ejes que quedan.`
    const ok = await confirm({
      title: `¿Quitar el eje «${axis.name}»?`,
      description: `${effect} Las variantes no se borran. ${KEEP_TEXT}`,
      confirmLabel: 'Quitar eje',
      cancelLabel: 'Cancelar',
      tone: 'danger',
      dialogClass: DIALOG_CLASS,
    })
    if (!ok) return false
    return run(
      () => productApi.removeAxis(toValue(options.productId), axis.id),
      { title: 'Eje quitado', description: `Las variantes ya no tienen ${axis.name}.` },
      'No se pudo quitar el eje',
      true,
    )
  }

  function clearError() {
    error.value = ''
  }

  return { isPending, error, addAxis, renameAxis, reorderAxes, removeAxis, clearError }
}
