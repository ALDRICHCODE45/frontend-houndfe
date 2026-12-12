<script setup lang="ts">
/**
 * linked-products T2 (S3, handoff 75 §4.1; artboard design/multi-branch-products/01-a and 07):
 * «También crear en» — optional section of the alta. Toggle chips choose the other branches
 * (a branch without `create:Product` stays visible, disabled, with the reason). Each chosen
 * branch is a card with «Igual que aquí» (default) / «Personalizar» and its initial stock
 * (empty = 0). «Personalizar» opens only the fields that change, with the value from here as the
 * guide (inherited-value field). Nothing here is sent until the product is created.
 */
import { computed, useId } from 'vue'
import type { LinkableBranch } from '../interfaces/product-links.types'
import {
  LINKED_OVERRIDE_FIELDS,
  LINKED_OVERRIDE_LABELS,
  emptyLinkedDraft,
  joinBranchNames,
  takesProductStock,
  takesVariantStock,
  type LinkedBranchDraft,
  type LinkedDraftValues,
  type LinkedOverrideField,
  type LinkedSourceContext,
} from '../utils/linkedCreate'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { HfSwitchRow } from '@/core/shared/components/selection'
import '@/core/shared/components/selection/hf-selection.css'

/** The values here, shown as the guide of an inherited field. */
export interface LinkedInheritedValues {
  priceCents: number | null
  minQuantity: number
  name: string
  sku: string
  barcode: string
  location: string
}

const props = withDefaults(
  defineProps<{
    /** `null` until GET /product-links/branches answers. */
    branches: readonly LinkableBranch[] | null
    loading?: boolean
    loadError?: boolean
    currentBranchName: string
    source: LinkedSourceContext
    inherited: LinkedInheritedValues
    /** Variant names in body order (products with variants). */
    variantLabels?: readonly string[]
    /** Display unit of a bulk product («kg»). */
    stockUnit?: string | null
    /** Tenant id → message, shown after a create attempt. */
    errors?: Record<string, string>
  }>(),
  { loading: false, loadError: false, variantLabels: () => [], stockUnit: null, errors: () => ({}) },
)

const drafts = defineModel<LinkedBranchDraft[]>('drafts', { required: true })
const emit = defineEmits<{ reload: [] }>()

const uid = useId()
const here = computed(() => props.currentBranchName || 'esta sucursal')
const visible = computed(() => props.loading || props.loadError || (props.branches?.length ?? 0) > 0)
const blocked = computed(() => (props.branches ?? []).filter((branch) => !branch.canCreate))
const allBlocked = computed(() => (props.branches?.length ?? 0) > 0 && blocked.value.length === props.branches!.length)
const reasonId = `${uid}-blocked`
const blockedText = computed(() => {
  return `Te falta el permiso «Crear productos» en ${joinBranchNames(blocked.value.map((branch) => branch.name))}.`
})

const selectedIds = computed(() => new Set(drafts.value.map((draft) => draft.tenantId)))
const branchName = (tenantId: string) => props.branches?.find((branch) => branch.tenantId === tenantId)?.name ?? 'Sucursal'
const initial = (name: string) => name.replace(/^Sucursal\s+/i, '').trim().charAt(0).toUpperCase() || 'S'

function toggle(branch: LinkableBranch) {
  if (!branch.canCreate) return
  if (selectedIds.value.has(branch.tenantId)) {
    drafts.value = drafts.value.filter((draft) => draft.tenantId !== branch.tenantId)
    return
  }
  // Keep the chip order, so the cards follow the chips.
  const order = (props.branches ?? []).map((entry) => entry.tenantId)
  drafts.value = [...drafts.value, emptyLinkedDraft(branch.tenantId, props.source)].sort(
    (a, b) => order.indexOf(a.tenantId) - order.indexOf(b.tenantId),
  )
}

function patch(tenantId: string, change: Partial<LinkedBranchDraft>) {
  drafts.value = drafts.value.map((draft) => (draft.tenantId === tenantId ? { ...draft, ...change } : draft))
}
function patchValue<K extends keyof LinkedDraftValues>(draft: LinkedBranchDraft, key: K, value: LinkedDraftValues[K]) {
  patch(draft.tenantId, { values: { ...draft.values, [key]: value } })
}
function setVariantStock(draft: LinkedBranchDraft, index: number, value: string) {
  const next = [...draft.variantStock]
  while (next.length <= index) next.push('')
  next[index] = value
  patch(draft.tenantId, { variantStock: next })
}

const offeredFields = computed(() =>
  LINKED_OVERRIDE_FIELDS.filter((field) => field !== 'minQuantity' || (props.source.useStock && !props.source.hasVariants)),
)
function addField(draft: LinkedBranchDraft, field: LinkedOverrideField) {
  patch(draft.tenantId, { fields: [...draft.fields, field] })
}
/** «Usar el de aquí»: the field goes back to inheriting (closed and empty). */
function resetField(draft: LinkedBranchDraft, field: LinkedOverrideField) {
  const empty = emptyLinkedDraft(draft.tenantId, props.source).values
  patch(draft.tenantId, {
    fields: draft.fields.filter((entry) => entry !== field),
    values: { ...draft.values, [field]: empty[field] },
  })
}

const priceText = computed(() => (props.inherited.priceCents == null ? null : formatCentsMXN(props.inherited.priceCents)))
function inheritedText(field: LinkedOverrideField): string {
  switch (field) {
    case 'priceCents':
      return priceText.value ?? '$0.00'
    case 'minQuantity':
      return String(props.inherited.minQuantity)
    case 'sellInPos':
    case 'includeInOnlineCatalog':
      return props.source[field] ? 'Activado' : 'Desactivado'
    default:
      return props.inherited[field] || 'vacío'
  }
}
function placeholderOf(field: LinkedOverrideField): string {
  if (field === 'priceCents') return props.inherited.priceCents == null ? '0.00' : (props.inherited.priceCents / 100).toFixed(2)
  if (field === 'minQuantity') return String(props.inherited.minQuantity)
  if (field === 'sellInPos' || field === 'includeInOnlineCatalog') return ''
  return props.inherited[field]
}
function isOwn(draft: LinkedBranchDraft, field: LinkedOverrideField): boolean {
  const value = draft.values[field]
  if (field === 'sellInPos' || field === 'includeInOnlineCatalog') return value !== props.source[field]
  if (field === 'priceCents') return typeof value === 'number'
  return typeof value === 'string' && value.trim() !== ''
}
const ownCount = (draft: LinkedBranchDraft) => draft.fields.filter((field) => isOwn(draft, field)).length

function subtitle(draft: LinkedBranchDraft): string {
  if (draft.mode === 'SAME') return `Igual que ${here.value}, salvo el stock`
  const count = ownCount(draft)
  if (count === 0) return 'Sin campos propios todavía'
  return count === 1 ? '1 campo propio' : `${count} campos propios`
}

const MODE_ITEMS = [
  { label: 'Igual que aquí', value: 'SAME' },
  { label: 'Personalizar', value: 'CUSTOM' },
]
const productStock = computed(() => takesProductStock(props.source))
const variantStock = computed(() => takesVariantStock(props.source))
const stockPlaceholder = computed(() => (props.source.bulk ? '0.000' : '0'))
const stockInputMode = computed(() => (props.source.bulk ? 'decimal' : 'numeric'))
const shortName = (name: string) => name.replace(/^Sucursal\s+/i, '') || name
</script>

<template>
  <section
    v-if="visible"
    class="product-also-create-in flex flex-col gap-3"
    :aria-labelledby="`${uid}-title`"
    :aria-busy="loading || undefined"
    data-testid="also-create-in"
  >
    <div class="flex flex-wrap items-center gap-2">
      <h3 :id="`${uid}-title`" class="text-base font-semibold text-[var(--hf-heading)]">También crear en</h3>
      <span class="hf-status-badge" data-tone="neutral">Opcional</span>
    </div>
    <p class="text-sm text-[var(--hf-muted)]">
      Elige otras sucursales donde también vendes este producto. Quedan vinculadas; el stock siempre es de cada sucursal.
    </p>

    <template v-if="loading">
      <p class="flex items-center gap-2 text-sm text-[var(--hf-muted)]" role="status">
        <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Buscando tus sucursales…
      </p>
      <p class="text-xs text-[var(--hf-muted)]">Puedes seguir llenando el producto. Si guardas ahora, se crea solo en {{ here }}.</p>
    </template>

    <div v-else-if="loadError" class="flex flex-wrap items-center gap-2 text-sm text-[var(--hf-muted)]" role="status">
      <UIcon name="i-lucide-circle-alert" class="size-4" aria-hidden="true" />
      <span>No se pudieron cargar tus otras sucursales. Si guardas ahora, se crea solo en {{ here }}.</span>
      <UButton variant="link" class="min-h-11 px-0 text-[var(--hf-action)]" label="Reintentar" @click="emit('reload')" />
    </div>

    <template v-else>
      <div class="hf-toggle-chips" role="group" aria-label="Sucursales donde también se crea">
        <button
          v-for="branch in branches ?? []"
          :key="branch.tenantId"
          type="button"
          class="hf-toggle-chip aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
          :aria-pressed="selectedIds.has(branch.tenantId)"
          :aria-disabled="branch.canCreate ? undefined : 'true'"
          :aria-describedby="branch.canCreate ? undefined : reasonId"
          @click="toggle(branch)"
        >
          <UIcon v-if="!branch.canCreate" name="i-lucide-lock" class="hf-toggle-chip__check" aria-hidden="true" />
          <UIcon v-else-if="selectedIds.has(branch.tenantId)" name="i-lucide-check" class="hf-toggle-chip__check" aria-hidden="true" />
          {{ branch.name }}
        </button>
      </div>
      <p
        v-if="blocked.length > 0"
        :id="reasonId"
        class="flex items-start gap-2 rounded-[var(--hf-radius-card)] border border-[var(--hf-border)] bg-[var(--hf-surface-muted)] p-3 text-[13px] text-[var(--hf-ink)]"
      >
        <UIcon name="i-lucide-lock" class="mt-px size-4 shrink-0 text-[var(--hf-muted)]" aria-hidden="true" />
        <span>
          <b class="font-semibold">{{ blockedText }}</b>
          Pídelo a quien administra tu negocio.<template v-if="allBlocked"> Mientras, se crea solo en {{ here }}.</template>
        </span>
      </p>

      <ul v-if="drafts.length > 0" class="flex flex-col gap-3" aria-label="Cómo se crea en cada sucursal">
        <li
          v-for="draft in drafts"
          :key="draft.tenantId"
          class="@container flex flex-col gap-3 rounded-[var(--hf-radius-card)] border border-[var(--hf-border)] bg-[var(--hf-surface)] p-3 sm:p-4"
          :data-tenant="draft.tenantId"
        >
          <div class="flex items-center gap-3">
            <span
              class="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--hf-surface-muted)] text-[13px] font-semibold text-[var(--hf-heading)]"
              aria-hidden="true"
            >{{ initial(branchName(draft.tenantId)) }}</span>
            <span class="min-w-0">
              <b class="block font-semibold leading-tight text-[var(--hf-heading)]">{{ branchName(draft.tenantId) }}</b>
              <small class="block text-xs text-[var(--hf-muted)]">{{ subtitle(draft) }}</small>
            </span>
          </div>

          <div class="grid gap-3 @md:grid-cols-[minmax(0,1fr)_11rem] @md:items-end">
            <HfSegmented
              :items="MODE_ITEMS"
              :model-value="draft.mode"
              :label="`Datos en ${branchName(draft.tenantId)}`"
              @update:model-value="patch(draft.tenantId, { mode: $event === 'CUSTOM' ? 'CUSTOM' : 'SAME' })"
            />
            <label v-if="productStock" class="flex flex-col gap-1">
              <span class="text-sm font-medium text-[var(--hf-ink)]">Stock inicial en {{ shortName(branchName(draft.tenantId)) }}</span>
              <UInput
                :model-value="draft.stock"
                :placeholder="stockPlaceholder"
                :inputmode="stockInputMode"
                :aria-label="`Stock inicial en ${branchName(draft.tenantId)}`"
                :aria-invalid="errors[draft.tenantId] ? 'true' : undefined"
                class="w-full"
                @update:model-value="patch(draft.tenantId, { stock: String($event ?? '') })"
              >
                <template v-if="stockUnit" #trailing><span class="text-sm text-[var(--hf-muted)]">{{ stockUnit }}</span></template>
              </UInput>
              <span class="text-xs text-[var(--hf-muted)]">Vacío = 0</span>
            </label>
          </div>

          <div v-if="variantStock" class="flex flex-col gap-2">
            <p class="text-sm font-medium text-[var(--hf-ink)]">
              Stock inicial por variante en {{ shortName(branchName(draft.tenantId)) }}
              <span class="font-normal text-[var(--hf-muted)]">· vacío = 0</span>
            </p>
            <div class="grid gap-2 @md:grid-cols-2">
              <label
                v-for="(label, index) in variantLabels"
                :key="`${draft.tenantId}-${index}`"
                class="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-2"
              >
                <span class="truncate text-sm text-[var(--hf-ink)]" :title="label">{{ label }}</span>
                <UInput
                  :model-value="draft.variantStock[index] ?? ''"
                  :placeholder="stockPlaceholder"
                  :inputmode="stockInputMode"
                  :aria-label="`Stock inicial de ${label} en ${branchName(draft.tenantId)}`"
                  class="w-full"
                  @update:model-value="setVariantStock(draft, index, String($event ?? ''))"
                />
              </label>
            </div>
          </div>

          <p v-else-if="source.useStock && source.useLots" class="text-xs text-[var(--hf-muted)]">
            Con lotes, el stock de {{ shortName(branchName(draft.tenantId)) }} se registra allí con sus lotes; se crea con 0.
          </p>

          <p
            v-if="errors[draft.tenantId]"
            class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]"
            role="alert"
          >
            <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
            {{ errors[draft.tenantId] }}
          </p>

          <div
            v-if="draft.mode === 'CUSTOM'"
            class="flex flex-col gap-3 border-l-[3px] border-[var(--hf-active)] py-1 pl-3"
            :aria-label="`Campos propios de ${branchName(draft.tenantId)}`"
            role="group"
          >
            <p v-if="draft.fields.length === 0" class="text-xs text-[var(--hf-muted)]">
              Todo queda igual que {{ here }}. Agrega solo el campo que cambie.
            </p>
            <div v-else class="grid gap-3 @md:grid-cols-2">
              <div v-for="field in draft.fields" :key="field" class="flex flex-col gap-1">
                <template v-if="field === 'sellInPos' || field === 'includeInOnlineCatalog'">
                  <HfSwitchRow
                    :model-value="draft.values[field]"
                    :label="LINKED_OVERRIDE_LABELS[field]"
                    :description="`${here}: ${inheritedText(field)}`"
                    class="rounded-[var(--hf-radius-control)] border border-[var(--hf-border)]"
                    @update:model-value="patchValue(draft, field, $event)"
                  />
                </template>
                <template v-else>
                  <span class="flex items-center gap-2 text-sm font-medium text-[var(--hf-ink)]">
                    {{ LINKED_OVERRIDE_LABELS[field] }}
                    <span
                      v-if="isOwn(draft, field)"
                      class="inline-flex h-5 items-center rounded-[var(--hf-radius-control)] bg-[var(--hf-active-soft)] px-1.5 text-xs font-semibold text-[var(--hf-active)]"
                    >Propio</span>
                  </span>
                  <HfMoneyInput
                    v-if="field === 'priceCents'"
                    :model-value="draft.values.priceCents"
                    :placeholder="placeholderOf(field)"
                    :aria-label="`${LINKED_OVERRIDE_LABELS[field]} en ${branchName(draft.tenantId)}`"
                    @update:model-value="patchValue(draft, 'priceCents', $event)"
                  />
                  <UInput
                    v-else
                    :model-value="draft.values[field]"
                    :placeholder="placeholderOf(field)"
                    :inputmode="field === 'minQuantity' ? 'numeric' : undefined"
                    :aria-label="`${LINKED_OVERRIDE_LABELS[field]} en ${branchName(draft.tenantId)}`"
                    class="w-full"
                    @update:model-value="patchValue(draft, field, String($event ?? ''))"
                  />
                </template>
                <p class="flex flex-wrap items-center gap-x-1 text-xs text-[var(--hf-muted)]">
                  <template v-if="isOwn(draft, field)">
                    {{ here }}: {{ inheritedText(field) }} ·
                  </template>
                  <template v-else-if="field !== 'sellInPos' && field !== 'includeInOnlineCatalog'">
                    Igual que {{ here }} ({{ inheritedText(field) }}) ·
                  </template>
                  <button
                    type="button"
                    class="inline-flex min-h-11 items-center gap-1 font-medium text-[var(--hf-action)] underline-offset-4 hover:underline sm:min-h-8"
                    @click="resetField(draft, field)"
                  >
                    <UIcon name="i-lucide-undo-2" class="size-3.5" aria-hidden="true" />
                    Usar el de {{ shortName(here) }}
                  </button>
                </p>
              </div>
            </div>
            <div
              v-if="offeredFields.some((field) => !draft.fields.includes(field))"
              class="flex flex-wrap items-center gap-2"
              role="group"
              :aria-label="`Personalizar otro campo en ${branchName(draft.tenantId)}`"
            >
              <span class="text-xs text-[var(--hf-muted)]">{{ draft.fields.length ? 'Personalizar otro campo:' : 'Personalizar:' }}</span>
              <button
                v-for="field in offeredFields.filter((entry) => !draft.fields.includes(entry))"
                :key="field"
                type="button"
                class="hf-toggle-chip"
                @click="addField(draft, field)"
              >
                <UIcon name="i-lucide-plus" class="hf-toggle-chip__check" aria-hidden="true" />{{ LINKED_OVERRIDE_LABELS[field] }}
              </button>
            </div>
          </div>
        </li>
      </ul>
      <p v-if="variantStock && drafts.length === 0" class="text-xs text-[var(--hf-muted)]">
        Con opciones del producto (tallas, colores), el stock inicial se pide por variante en cada sucursal.
      </p>
    </template>
  </section>
</template>
