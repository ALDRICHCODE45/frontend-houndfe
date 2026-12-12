<script setup lang="ts">
/**
 * linked-products T3 (S2, S5, artboard 06 «Copiar a sucursales… desde la selección»; handoff 75
 * §4.2–§4.3): copy the selected products to other branches «Igual que aquí» (no per-field changes
 * here). Branches without `create:Product` stay visible, disabled, with the reason. The stock is
 * «Sin stock (0)» by default; one product with its own stock may take a number per branch
 * (bulk: typed in its unit, sent in base units). Then one result per product and branch in the
 * words of the alta (Creado / Ya estaba / Omitido / Falló), «Reintentar» only where it failed.
 */
import { computed, reactive, ref, useId, watch } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import HfSelectableRows from '@/core/shared/components/selection/HfSelectableRows.vue'
import { productLinksApi } from '../api/product-links.api'
import { useLinkedBranches } from '../composables/useLinkedBranches'
import type { LinkedCopyItemOutcome, LinkedCopyResult, LinkedCopyTarget } from '../interfaces/product-links.types'
import type { Product } from '../interfaces/product.types'
import { buildCopyItems, copyTakesStock, type CopyStockMode } from '../utils/linkedCopy'
import { joinBranchNames, linkedResultView } from '../utils/linkedCreate'

const props = defineProps<{
  products: readonly Product[]
  currentBranchName: string
}>()

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ copied: [] }>()

const uid = useId()
const branchesApi = useLinkedBranches()
const selected = ref<string[]>([])
const stockMode = ref<CopyStockMode>('ZERO')
const stock = reactive<Record<string, string>>({})
const selectError = ref('')
const stockErrors = ref<Record<string, string>>({})
const submitting = ref(false)
const submitError = ref('')
const outcomes = ref<LinkedCopyItemOutcome[] | null>(null)
/** What was asked per product, for «Reintentar». */
const asked = ref<Record<string, LinkedCopyTarget[]>>({})
const retrying = reactive<Record<string, boolean>>({})
const retryError = reactive<Record<string, string>>({})

watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    selected.value = []
    stockMode.value = 'ZERO'
    for (const key of Object.keys(stock)) delete stock[key]
    selectError.value = ''
    stockErrors.value = {}
    submitError.value = ''
    outcomes.value = null
    asked.value = {}
    void branchesApi.load()
  },
  { immediate: true },
)

const branches = computed(() => branchesApi.branches.value ?? [])
const branchName = (tenantId: string) => branches.value.find((branch) => branch.tenantId === tenantId)?.name ?? 'otra sucursal'
const rows = computed(() =>
  branches.value.map((branch) => ({
    value: branch.tenantId,
    label: branch.name,
    description: branch.canCreate ? undefined : `Te falta el permiso «Crear productos» en ${branch.name}.`,
    disabled: !branch.canCreate,
  })),
)
const creatable = computed(() => branches.value.filter((branch) => branch.canCreate).length)
const countLabel = (count: number) => `${count} de ${creatable.value} ${creatable.value === 1 ? 'sucursal' : 'sucursales'}`

const single = computed(() => props.products.length === 1)
const takesStock = computed(() => copyTakesStock(props.products))
const bulkUnit = computed(() => (props.products[0]?.soldInBulk ? props.products[0]?.displayUnit ?? 'kg' : null))
const STOCK_ITEMS = [
  { label: 'Sin stock (0)', value: 'ZERO' },
  { label: 'Escribir por sucursal', value: 'PER_BRANCH' },
]

const title = computed(() =>
  single.value
    ? `Copiar «${props.products[0]?.name ?? 'producto'}» a otras sucursales`
    : `Copiar ${props.products.length} productos a otras sucursales`,
)
const description = computed(() => {
  const names = props.products.map((product) => product.name)
  const shown = names.length > 3 ? `${names.slice(0, 3).join(', ')} y ${names.length - 3} más` : joinBranchNames(names)
  const linked = single.value ? 'Queda vinculado con el de' : 'Quedan vinculados con los de'
  return single.value ? `${linked} ${props.currentBranchName}.` : `${shown}. ${linked} ${props.currentBranchName}.`
})
const submitLabel = computed(() => {
  const count = selected.value.length
  if (count === 0) return 'Copiar'
  return count === 1 ? 'Copiar a 1 sucursal' : `Copiar a ${count} sucursales`
})
const preview = computed(() => {
  const count = selected.value.length
  if (count === 0) return ''
  const total = count * props.products.length
  const where = joinBranchNames(selected.value.map(branchName))
  if (total === 1) return `Se creará 1 producto en ${where}. Si ya está vinculado allí, se omite sin duplicarlo.`
  return `Se crearán hasta ${total} productos en ${where}. Si alguno ya está vinculado allí, se omite sin duplicarlo.`
})

watch(selected, () => {
  if (selected.value.length > 0) selectError.value = ''
})

async function submit() {
  if (submitting.value) return
  if (selected.value.length === 0) {
    selectError.value = 'Elige al menos una sucursal.'
    return
  }
  // Keep the branches' list order, not the click order.
  const order = branches.value.map((branch) => branch.tenantId).filter((id) => selected.value.includes(id))
  const { items, errors } = buildCopyItems(props.products, order, { stockMode: stockMode.value, stock })
  stockErrors.value = errors
  if (items.length === 0) return
  submitting.value = true
  submitError.value = ''
  try {
    const result = await productLinksApi.copy(items)
    asked.value = Object.fromEntries(items.map((item) => [item.sourceProductId, item.targets]))
    outcomes.value = result
    if (result.some((item) => item.results.some((entry) => entry.status === 'CREATED'))) emit('copied')
  } catch {
    submitError.value = 'No se pudo copiar. Inténtalo de nuevo en un momento; reintentar no duplica nada.'
  } finally {
    submitting.value = false
  }
}

const productName = (id: string) => props.products.find((product) => product.id === id)?.name ?? 'Producto'
const resultKey = (productId: string, tenantId: string) => `${productId}:${tenantId}`
const ICONS = { success: 'i-lucide-circle-check', warning: 'i-lucide-triangle-alert', danger: 'i-lucide-circle-x', neutral: 'i-lucide-circle-minus' } as const
const TONE_CLASS = {
  success: 'text-[var(--hf-success)]',
  warning: 'text-[var(--hf-warning)]',
  danger: 'text-[var(--hf-danger)]',
  neutral: 'text-[var(--hf-muted)]',
} as const

const resultGroups = computed(() =>
  (outcomes.value ?? []).map((item) => ({
    item,
    name: productName(item.sourceProductId),
    rows: item.results.map((result) => ({
      result,
      name: branchName(result.tenantId),
      view: linkedResultView(result, branchName(result.tenantId)),
    })),
  })),
)
const resultSummary = computed(() => {
  const all = resultGroups.value.flatMap((group) => group.rows)
  const created = all.filter((row) => row.result.status === 'CREATED').length
  const already = all.filter((row) => row.result.status === 'SKIPPED' && row.result.reason === 'ALREADY_LINKED').length
  const pending = all.length - created - already
  const parts = [created === 1 ? 'Se creó 1 producto' : `Se crearon ${created} productos`]
  if (already > 0) parts.push(already === 1 ? '1 ya estaba vinculado' : `${already} ya estaban vinculados`)
  if (pending > 0) parts.push(pending === 1 ? '1 por revisar' : `${pending} por revisar`)
  return `${parts.join(', ')}.`
})

async function retry(productId: string, result: LinkedCopyResult) {
  const key = resultKey(productId, result.tenantId)
  if (retrying[key]) return
  const target = asked.value[productId]?.find((entry) => entry.tenantId === result.tenantId) ?? { tenantId: result.tenantId, mode: 'SAME' as const }
  retrying[key] = true
  delete retryError[key]
  try {
    const [item] = await productLinksApi.copy([{ sourceProductId: productId, targets: [target] }])
    const next = item?.results.find((entry) => entry.tenantId === result.tenantId)
    if (!item || item.error || !next) {
      retryError[key] = 'No se pudo reintentar: el producto ya no está disponible aquí.'
      return
    }
    outcomes.value = (outcomes.value ?? []).map((outcome) =>
      outcome.sourceProductId === productId
        ? { ...outcome, results: outcome.results.map((entry) => (entry.tenantId === result.tenantId ? next : entry)) }
        : outcome,
    )
    if (next.status === 'CREATED') emit('copied')
  } catch {
    retryError[key] = 'No se pudo reintentar. Intenta de nuevo en un momento.'
  } finally {
    retrying[key] = false
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    :title="outcomes ? 'Resultado de la copia' : title"
    :description="outcomes ? currentBranchName : description"
    :dismissible="!submitting"
    :content="{ class: 'hf-theme hf-ui sm:max-w-xl' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <!-- Results: one group per product, one row per branch. -->
      <div v-if="outcomes" class="flex flex-col gap-4" data-testid="copy-results">
        <p class="text-sm text-[var(--hf-ink)]" role="status">{{ resultSummary }}</p>
        <section v-for="group in resultGroups" :key="group.item.sourceProductId" class="flex flex-col gap-2">
          <h3 class="font-semibold text-[var(--hf-heading)]">{{ group.name }}</h3>
          <p
            v-if="group.item.error"
            class="flex items-start gap-1.5 text-[13px] text-[var(--hf-muted)]"
            data-testid="copy-result"
            :data-product="group.item.sourceProductId"
          >
            <UIcon name="i-lucide-circle-minus" class="mt-px size-4 shrink-0" aria-hidden="true" />
            Ya no está en {{ currentBranchName }}: no se copió.
          </p>
          <ul v-else class="flex flex-col divide-y divide-[var(--hf-border)] rounded-[var(--hf-radius-card)] border border-[var(--hf-border)]">
            <li
              v-for="row in group.rows"
              :key="row.result.tenantId"
              class="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 p-3"
              data-testid="copy-result"
              :data-product="group.item.sourceProductId"
            >
              <UIcon :name="ICONS[row.view.tone]" class="mt-0.5 size-5" :class="TONE_CLASS[row.view.tone]" aria-hidden="true" />
              <div class="flex min-w-0 flex-col gap-1">
                <p class="flex flex-wrap items-center gap-2 font-semibold text-[var(--hf-heading)]">
                  {{ row.name }} <span class="hf-status-badge" :data-tone="row.view.tone">{{ row.view.badge }}</span>
                </p>
                <p class="text-[13px] text-[var(--hf-ink)]">{{ row.view.text }}</p>
                <p v-if="row.view.note" class="flex items-start gap-1.5 text-xs font-semibold text-[var(--hf-warning)]">
                  <UIcon name="i-lucide-image-off" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
                  {{ row.view.note }}
                </p>
                <UButton
                  v-if="row.result.status === 'FAILED'"
                  variant="outline"
                  color="neutral"
                  class="mt-1 min-h-11 justify-center self-start max-sm:w-full"
                  icon="i-lucide-refresh-cw"
                  :loading="retrying[resultKey(group.item.sourceProductId, row.result.tenantId)]"
                  :label="`Reintentar en ${row.name}`"
                  @click="retry(group.item.sourceProductId, row.result)"
                />
                <p
                  v-if="retryError[resultKey(group.item.sourceProductId, row.result.tenantId)]"
                  class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]"
                  role="alert"
                >
                  <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
                  {{ retryError[resultKey(group.item.sourceProductId, row.result.tenantId)] }}
                </p>
              </div>
            </li>
          </ul>
        </section>
        <p class="flex items-start gap-1.5 text-xs text-[var(--hf-muted)]">
          <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
          En {{ currentBranchName }} no cambió nada. Reintentar nunca duplica un producto.
        </p>
      </div>

      <div v-else-if="branchesApi.loading.value && !branchesApi.branches.value" class="flex flex-col gap-2" aria-busy="true">
        <p class="text-sm text-[var(--hf-muted)]">Buscando tus sucursales…</p>
        <USkeleton v-for="n in 2" :key="n" class="h-12 w-full" />
      </div>

      <EmptyState
        v-else-if="branchesApi.error.value"
        kind="error"
        title="No se pudieron cargar tus sucursales"
        description="Inténtalo de nuevo en un momento."
        action-label="Reintentar"
        @action="branchesApi.load()"
      />

      <EmptyState
        v-else-if="branches.length === 0"
        title="No hay otra sucursal"
        :description="`Solo perteneces a ${currentBranchName}, así que no hay a dónde copiar.`"
      />

      <form v-else :id="`${uid}-form`" class="flex flex-col gap-5" @submit.prevent="submit">
        <section class="flex flex-col gap-2">
          <h3 :id="`${uid}-branches`" class="text-sm font-semibold text-[var(--hf-heading)]">A qué sucursales</h3>
          <HfSelectableRows
            v-model="selected"
            :items="rows"
            :labelledby="`${uid}-branches`"
            :count-label="countLabel"
            :error="selectError || undefined"
          />
        </section>

        <section class="flex flex-col gap-1">
          <h3 class="text-sm font-semibold text-[var(--hf-heading)]">Datos</h3>
          <p class="text-sm text-[var(--hf-ink)]">
            <span class="font-semibold">Igual que aquí.</span>
            Mismo precio, impuestos, categoría, variantes e imágenes que en {{ currentBranchName }}.
          </p>
        </section>

        <section class="flex flex-col gap-2">
          <h3 :id="`${uid}-stock`" class="text-sm font-semibold text-[var(--hf-heading)]">Stock inicial</h3>
          <template v-if="takesStock">
            <HfSegmented v-model="stockMode" :items="STOCK_ITEMS" :labelledby="`${uid}-stock`" />
            <div v-if="stockMode === 'PER_BRANCH'" class="flex flex-col gap-3">
              <p v-if="selected.length === 0" class="text-[13px] text-[var(--hf-muted)]">Elige una sucursal para escribir su stock.</p>
              <label v-for="tenantId in selected" :key="tenantId" class="flex flex-col gap-1">
                <span class="text-sm font-medium text-[var(--hf-ink)]">Stock inicial en {{ branchName(tenantId) }}</span>
                <UInput
                  v-model="stock[tenantId]"
                  class="w-full sm:max-w-48"
                  inputmode="decimal"
                  placeholder="0"
                  :aria-label="`Stock inicial en ${branchName(tenantId)}`"
                  :aria-invalid="stockErrors[tenantId] ? 'true' : undefined"
                >
                  <template v-if="bulkUnit" #trailing><span class="text-sm text-[var(--hf-muted)]">{{ bulkUnit }}</span></template>
                </UInput>
                <span v-if="stockErrors[tenantId]" class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]" role="alert">
                  <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
                  {{ stockErrors[tenantId] }}
                </span>
              </label>
            </div>
            <p class="text-[13px] text-[var(--hf-muted)]">El stock nunca se copia. Vacío = 0; lo puedes cargar después con una entrada o un traspaso.</p>
          </template>
          <p v-else class="text-[13px] text-[var(--hf-muted)]">
            Se copian sin stock (0): el stock nunca se copia. Cárgalo después en cada sucursal con una entrada o un traspaso.
          </p>
        </section>

        <p v-if="preview" class="flex items-start gap-1.5 text-[13px] text-[var(--hf-ink)]" aria-live="polite">
          <UIcon name="i-lucide-info" class="mt-px size-4 shrink-0 text-[var(--hf-muted)]" aria-hidden="true" />
          {{ preview }}
        </p>
        <p v-if="submitError" class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]" role="alert">
          <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
          {{ submitError }}
        </p>
      </form>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <template v-if="outcomes">
          <UButton label="Listo" color="primary" class="hf-primary-control justify-center" @click="open = false" />
        </template>
        <template v-else>
          <UButton label="Cancelar" color="neutral" variant="outline" class="justify-center" :disabled="submitting" @click="open = false" />
          <UButton
            v-if="branches.length > 0"
            :label="submitLabel"
            type="submit"
            :form="`${uid}-form`"
            color="primary"
            class="hf-primary-control justify-center"
            :loading="submitting"
          />
        </template>
      </div>
    </template>
  </UModal>
</template>
