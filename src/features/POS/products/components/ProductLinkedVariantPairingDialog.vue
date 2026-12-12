<script setup lang="ts">
/**
 * linked-products T5 (S5; handoff 75 §6.3): «Emparejar variantes» with one linked branch.
 *
 * Each variant here picks its pair there or «Sin pareja». Choosing a variant there that another
 * one had moves it (the server does the same). Only the changes are sent, unpairs first. The
 * whole body is all or nothing: 409 LINKED_CONCURRENT_UPDATE says nothing was saved and offers
 * «Volver a intentar» with the same body; 403 names the permission (no code comes with it).
 * Pairing never changes product data or stock. Opened from the product detail or from the link
 * results (where the variants without a pair are listed).
 */
import { computed, ref, useId, watch } from 'vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { productLinksApi } from '../api/product-links.api'
import type { VariantPairLink } from '../interfaces/product-links.types'
import { assignPair, pairingChanges, type PairingDraft, type PairingModel } from '../utils/linkedVariantPairing'

export interface PairingBranch {
  tenantId: string
  name: string
  model: PairingModel
}

const props = withDefaults(
  defineProps<{
    productId: string
    productName: string
    currentBranchName: string
    branches: readonly PairingBranch[]
    initialTenantId?: string | null
  }>(),
  { initialTenantId: null },
)

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [tenantId: string] }>()

const NONE = '__none__'
const uid = useId()
const activeTenantId = ref('')
const drafts = ref<Record<string, PairingDraft>>({})
const saving = ref(false)
type Failure = 'conflict' | 'forbidden' | 'notLinked' | 'invalid' | 'generic'
const failure = ref<Failure | null>(null)
/** The exact body of the last attempt, for «Volver a intentar». */
let lastBody: VariantPairLink[] = []

watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    activeTenantId.value = props.initialTenantId ?? props.branches[0]?.tenantId ?? ''
    drafts.value = Object.fromEntries(props.branches.map((branch) => [branch.tenantId, { ...branch.model.initial }]))
    failure.value = null
    lastBody = []
  },
  { immediate: true },
)

const branch = computed(() => props.branches.find((item) => item.tenantId === activeTenantId.value) ?? null)
const draft = computed(() => drafts.value[activeTenantId.value] ?? {})
const branchItems = computed(() => props.branches.map((item) => ({ label: item.name, value: item.tenantId })))
const selectItems = computed(() => [
  { label: 'Sin pareja', value: NONE },
  ...(branch.value?.model.there ?? []).map((variant) => ({
    label: variant.name,
    value: variant.variantId,
    ...(variant.detail ? { description: variant.detail } : {}),
  })),
])
const changes = computed(() => (branch.value ? pairingChanges(branch.value.model.initial, draft.value, branch.value.tenantId) : []))
const pairedCount = computed(() => Object.values(draft.value).filter(Boolean).length)

function valueOf(hereId: string) {
  return draft.value[hereId] ?? NONE
}

function choose(hereId: string, value: unknown) {
  if (!branch.value) return
  const target = typeof value === 'string' && value !== NONE ? value : null
  drafts.value = { ...drafts.value, [branch.value.tenantId]: assignPair(draft.value, hereId, target) }
  failure.value = null
}

function failureOf(error: unknown): Failure {
  const response = (error as { response?: { status?: number; data?: { error?: unknown; code?: unknown } } })?.response
  const code = response?.data?.error ?? response?.data?.code
  if (response?.status === 409 || code === 'LINKED_CONCURRENT_UPDATE') return 'conflict'
  if (response?.status === 403) return 'forbidden'
  if (code === 'PRODUCT_NOT_LINKED' || response?.status === 404) return 'notLinked'
  if (response?.status === 400) return 'invalid'
  return 'generic'
}

const failureText = computed(() => {
  const there = branch.value?.name ?? 'la otra sucursal'
  switch (failure.value) {
    case 'conflict':
      return 'Alguien más cambió estas parejas al mismo tiempo. No se guardó nada.'
    case 'forbidden':
      return `Te falta el permiso «Editar productos» en ${props.currentBranchName} o en ${there}. No se guardó nada.`
    case 'notLinked':
      return 'Este producto ya no está vinculado. No se guardó nada.'
    case 'invalid':
      return `Alguna variante ya no es de estos productos. Cierra y vuelve a abrir el producto. No se guardó nada.`
    case 'generic':
      return 'No se pudieron guardar las parejas. No se guardó nada; inténtalo de nuevo.'
    default:
      return ''
  }
})
const canRetry = computed(() => failure.value === 'conflict' || failure.value === 'generic')

async function send(body: VariantPairLink[]) {
  if (saving.value || !branch.value) return
  const tenantId = branch.value.tenantId
  lastBody = body
  saving.value = true
  failure.value = null
  try {
    await productLinksApi.pairVariants(props.productId, body)
    emit('saved', tenantId)
    open.value = false
  } catch (error) {
    failure.value = failureOf(error)
  } finally {
    saving.value = false
  }
}

function save() {
  if (changes.value.length === 0) {
    open.value = false
    return
  }
  void send(changes.value)
}

function retry() {
  void send(lastBody)
}
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    :title="branch ? `Emparejar variantes con ${branch.name}` : 'Emparejar variantes'"
    :description="productName"
    :dismissible="!saving"
    :content="{ class: 'hf-theme hf-ui sm:max-w-2xl' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <div class="flex flex-col gap-4" data-testid="variant-pairing">
        <div v-if="branches.length > 1" class="flex flex-col gap-2">
          <p :id="`${uid}-branch`" class="text-sm font-semibold text-[var(--hf-heading)]">Con qué sucursal</p>
          <HfSegmented v-model="activeTenantId" :items="branchItems" :labelledby="`${uid}-branch`" />
        </div>

        <p class="flex items-start gap-1.5 text-[13px] text-[var(--hf-ink)]">
          <UIcon name="i-lucide-info" class="mt-px size-4 shrink-0 text-[var(--hf-muted)]" aria-hidden="true" />
          <span>
            Elige qué variante de {{ branch?.name }} es cada una de {{ currentBranchName }}. Emparejar no cambia ningún dato ni el
            stock; sirve para aplicar cambios de una variante en las dos.
          </span>
        </p>

        <p v-if="branch && branch.model.there.length === 0" class="text-sm text-[var(--hf-muted)]">
          El producto de {{ branch.name }} no tiene variantes que puedas ver.
        </p>

        <ul v-else-if="branch" class="pairing-list" :aria-label="`Variantes de ${currentBranchName}`">
          <li v-for="variant in branch.model.here" :key="variant.variantId" class="pairing-row" data-testid="pairing-row">
            <div class="min-w-0">
              <p class="font-semibold break-words text-[var(--hf-heading)]">{{ variant.name }}</p>
              <p v-if="variant.detail" class="text-[13px] text-[var(--hf-muted)]">{{ variant.detail }}</p>
            </div>
            <USelect
              :model-value="valueOf(variant.variantId)"
              :items="selectItems"
              :aria-label="`Pareja en ${branch.name} de ${variant.name}`"
              class="w-full min-w-0"
              :ui="{ content: 'hf-theme hf-ui' }"
              :disabled="saving"
              @update:model-value="choose(variant.variantId, $event)"
            />
          </li>
        </ul>

        <p v-if="branch" class="text-[13px] text-[var(--hf-muted)]" aria-live="polite">
          {{ pairedCount }} de {{ branch.model.here.length }} con pareja.
          <template v-if="changes.length > 0">{{ changes.length === 1 ? '1 cambio sin guardar.' : `${changes.length} cambios sin guardar.` }}</template>
        </p>

        <div v-if="failure" class="flex flex-col items-start gap-2" role="alert">
          <p class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]">
            <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
            {{ failureText }}
          </p>
          <UButton
            v-if="canRetry"
            label="Volver a intentar"
            color="neutral"
            variant="outline"
            icon="i-lucide-refresh-cw"
            class="min-h-11 justify-center max-sm:w-full"
            :loading="saving"
            @click="retry"
          />
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <UButton label="Cancelar" color="neutral" variant="outline" class="justify-center" :disabled="saving" @click="open = false" />
        <UButton label="Guardar parejas" color="primary" class="hf-primary-control justify-center" :loading="saving && !failure" @click="save" />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.pairing-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-card);
}

.pairing-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: 8px 16px;
  padding: 12px 16px;
}

.pairing-row + .pairing-row {
  border-top: 1px solid var(--hf-border);
}

/* Phones: the select goes under the name, full width (44px field). */
@media (max-width: 639px) {
  .pairing-row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
