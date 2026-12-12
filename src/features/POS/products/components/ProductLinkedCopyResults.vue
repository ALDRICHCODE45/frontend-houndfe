<script setup lang="ts">
/**
 * linked-products T2 (S3, handoff 75 §4.2-§4.3; artboard 07 «Resultado con falla parcial»):
 * what happened in each branch after the alta. The current branch is already saved and never
 * undone. Each other branch reads Creado / Omitido (with the reason in words) / Falló;
 * «Reintentar» copies that branch only (POST /product-links/copies, idempotent: ALREADY_LINKED is
 * done). A taken SKU or barcode asks for another one for that branch before retrying.
 */
import { computed, reactive, ref, useId, watch } from 'vue'
import { productLinksApi } from '../api/product-links.api'
import type {
  LinkableBranch,
  LinkedCopiesOutcome,
  LinkedCopyResult,
  LinkedCopyTarget,
} from '../interfaces/product-links.types'
import { linkedResultView } from '../utils/linkedCreate'

const props = withDefaults(
  defineProps<{
    productId: string
    productName: string
    currentBranchName: string
    branches: readonly LinkableBranch[]
    outcome: LinkedCopiesOutcome
    /** What was asked per branch (retried as it was). */
    targets: readonly LinkedCopyTarget[]
    codes?: { sku: string | null; barcode: string | null }
  }>(),
  { codes: () => ({ sku: null, barcode: null }) },
)

const emit = defineEmits<{ changed: [] }>()

const uid = useId()
const results = ref<LinkedCopyResult[]>([...props.outcome.results])
watch(
  () => props.outcome,
  (outcome) => {
    results.value = [...outcome.results]
  },
)
const busy = reactive<Record<string, boolean>>({})
const retryError = reactive<Record<string, string>>({})
const newCode = reactive<Record<string, string>>({})

const nameOf = (tenantId: string) => props.branches.find((branch) => branch.tenantId === tenantId)?.name ?? 'otra sucursal'
const rows = computed(() =>
  results.value.map((result) => ({
    result,
    name: nameOf(result.tenantId),
    view: linkedResultView(result, nameOf(result.tenantId), props.codes),
  })),
)
const doneCount = computed(() => rows.value.filter((row) => row.view.done).length)
const pendingCount = computed(() => rows.value.length - doneCount.value)
const summary = computed(() => {
  const total = rows.value.length
  if (pendingCount.value === 0) {
    return total === 1
      ? `Se creó en ${props.currentBranchName} y en 1 sucursal más. Quedaron vinculadas.`
      : `Se creó en ${props.currentBranchName} y en ${total} sucursales más. Quedaron vinculadas.`
  }
  const pending = pendingCount.value === 1 ? '1 sucursal por revisar' : `${pendingCount.value} sucursales por revisar`
  return `Se creó en ${props.currentBranchName}. En otras sucursales: ${doneCount.value} de ${total} listas, ${pending}.`
})

const ICONS = { success: 'i-lucide-circle-check', warning: 'i-lucide-triangle-alert', danger: 'i-lucide-circle-x', neutral: 'i-lucide-circle-minus' } as const
const TONE_CLASS = {
  success: 'text-[var(--hf-success)]',
  warning: 'text-[var(--hf-warning)]',
  danger: 'text-[var(--hf-danger)]',
  neutral: 'text-[var(--hf-muted)]',
} as const

function retryTarget(tenantId: string, kind: 'plain' | 'sku' | 'barcode'): LinkedCopyTarget {
  const asked = props.targets.find((target) => target.tenantId === tenantId) ?? { tenantId, mode: 'SAME' as const }
  if (kind === 'plain') return asked
  const code = (newCode[tenantId] ?? '').trim()
  return { ...asked, mode: 'CUSTOM', overrides: { ...(asked.overrides ?? {}), [kind]: code } }
}

async function retry(tenantId: string, kind: 'plain' | 'sku' | 'barcode') {
  if (busy[tenantId]) return
  if (kind !== 'plain' && !(newCode[tenantId] ?? '').trim()) {
    retryError[tenantId] = kind === 'sku' ? 'Escribe el SKU para esta sucursal.' : 'Escribe el código de barras para esta sucursal.'
    return
  }
  busy[tenantId] = true
  delete retryError[tenantId]
  try {
    const [item] = await productLinksApi.copy([{ sourceProductId: props.productId, targets: [retryTarget(tenantId, kind)] }])
    const next = item?.results.find((result) => result.tenantId === tenantId)
    if (!item || item.error || !next) {
      retryError[tenantId] = 'No se pudo reintentar: el producto ya no está disponible aquí.'
      return
    }
    results.value = results.value.map((result) => (result.tenantId === tenantId ? next : result))
    emit('changed')
  } catch {
    retryError[tenantId] = 'No se pudo reintentar. Intenta de nuevo en un momento.'
  } finally {
    busy[tenantId] = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="linked-copy-results">
    <div class="grid justify-items-center gap-2 px-2 pt-2 text-center" role="status">
      <span
        class="grid size-14 place-items-center rounded-[var(--hf-radius-card)] bg-[color-mix(in_srgb,var(--hf-success)_12%,var(--hf-surface))] text-[var(--hf-success)]"
        aria-hidden="true"
      >
        <UIcon name="i-lucide-circle-check" class="size-6" />
      </span>
      <h3 class="text-base font-semibold text-[var(--hf-heading)]">{{ productName }}</h3>
      <p class="text-[13px] text-[var(--hf-muted)]">{{ summary }}</p>
    </div>

    <ul class="flex flex-col divide-y divide-[var(--hf-border)] rounded-[var(--hf-radius-card)] border border-[var(--hf-border)]" aria-label="Resultado por sucursal">
      <li class="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 p-3" data-testid="linked-result">
        <UIcon name="i-lucide-circle-check" class="mt-0.5 size-5 text-[var(--hf-success)]" aria-hidden="true" />
        <div class="min-w-0">
          <p class="flex flex-wrap items-center gap-2 font-semibold text-[var(--hf-heading)]">
            {{ currentBranchName }} <span class="hf-status-badge" data-tone="success">Creado</span>
          </p>
          <p class="text-[13px] text-[var(--hf-muted)]">Aquí, con los datos del formulario.</p>
        </div>
      </li>
      <li
        v-for="row in rows"
        :key="row.result.tenantId"
        class="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 p-3"
        data-testid="linked-result"
        :data-tenant="row.result.tenantId"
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

          <div v-if="row.view.retry !== 'none'" class="mt-2 flex flex-wrap items-end gap-2">
            <label v-if="row.view.retry === 'sku' || row.view.retry === 'barcode'" class="flex min-w-40 flex-1 flex-col gap-1">
              <span class="text-sm font-medium text-[var(--hf-ink)]">
                {{ row.view.retry === 'sku' ? 'Otro SKU' : 'Otro código de barras' }} para {{ row.name }}
              </span>
              <UInput v-model="newCode[row.result.tenantId]" class="w-full" :id="`${uid}-${row.result.tenantId}-code`" />
            </label>
            <UButton
              variant="outline"
              color="neutral"
              class="min-h-11 flex-1 justify-center sm:flex-none"
              icon="i-lucide-refresh-cw"
              :loading="busy[row.result.tenantId]"
              :label="`Reintentar en ${row.name}`"
              @click="retry(row.result.tenantId, row.view.retry)"
            />
          </div>
          <p
            v-if="retryError[row.result.tenantId]"
            class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]"
            role="alert"
          >
            <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
            {{ retryError[row.result.tenantId] }}
          </p>
        </div>
      </li>
    </ul>

    <p class="flex items-start gap-1.5 text-xs text-[var(--hf-muted)]">
      <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
      {{ currentBranchName }} ya quedó guardado; lo de las otras sucursales no lo deshace.
    </p>
  </div>
</template>
