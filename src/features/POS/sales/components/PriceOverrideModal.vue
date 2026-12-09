<script setup lang="ts">
/**
 * PriceOverrideModal — «Cambiar precio» for one sale line (T4d / S8, board
 * design/pos-sale-ux-redesign/05-cambiar-precio.html).
 *
 * «Lista de precios | Precio manual» segmented control:
 * - Lista: one listbox of full-row options («Nombre … $precio», «Actual» tag,
 *   difference against the current price). The whole row is the target; the
 *   selected row has a tint, an inset border and a check (never color alone).
 *   Lists whose price for this product is 0 or missing are disabled with
 *   «Sin precio en esta lista»: the backend prices them at PUBLICO (handoff 43
 *   §3), so offering them would apply a price the cashier never saw.
 * - Manual: a large money field, the live difference and a required reason,
 *   sent as the top-level `reason` (handoff 44 §4, L8):
 *   `{ customPriceCents, reason }`. A price list choice stays `{ priceListId }`
 *   and never asks for a manager (handoff 44 §4: configured lists are approved).
 *
 * Manager approval (T4h1, S11): when the manual price answers
 * `422 APPROVAL_REQUIRED`, ManagerApprovalDialog asks for the approver, PIN and
 * reason and re-sends the same body plus `reason` and `approval` once.
 *
 * «Aplicar» is disabled while nothing changes. Keyboard: ↑ ↓ (Home/End) move
 * the selection, Enter applies, M / L switch mode, Esc closes; focus goes back
 * to the opener (the row's ⋮ trigger when opened from its menu).
 * Below `sm` the dialog is a bottom sheet with 48px footer buttons.
 */
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { saleApi } from '../api/sale.api'
import type { ApprovalRequiredDetails } from '../interfaces/approval.types'
import type { AvailablePriceOption, OverrideItemPricePayload } from '../interfaces/sale.types'
import ManagerApprovalDialog from './approval/ManagerApprovalDialog.vue'
import { REASON_MAX, isValidReason, normalizeReason, readApprovalRequired } from './approval/managerApproval'
import { formatCentsMXN } from '../utils/currency.utils'
import { hasSalesEntryToken } from '../utils/salesEntryPortal'

const props = defineProps<{
  open: boolean
  saleId: string
  itemId: string
  onSubmit: (itemId: string, payload: OverrideItemPricePayload) => Promise<unknown>
  /**
   * Optional teleport boundary marker forwarded to the installed Modal's
   * `ui.content`. Absent by default, so the dialog keeps every native default.
   */
  portalClass?: string
  /** Optional context for the header («Producto · 2 unidades») and the line total. */
  productName?: string
  quantity?: number
  /** bulk-selling (handoff 73 §9.2): a weight line's unit («kg» / «l»); its price is per that unit. */
  unitLabel?: string | null
  /** «0.400 kg»: the weight line's quantity, for the description. */
  quantityText?: string | null
  /**
   * The line's unit price today. When absent the current list's price is used
   * (a current list without price gives no difference rather than a wrong one).
   */
  currentUnitPriceCents?: number
}>()
const emit = defineEmits<{ 'update:open': [value: boolean] }>()

type Mode = 'price_list' | 'custom'

const MODE_ITEMS = [
  { label: 'Lista de precios', value: 'price_list' },
  { label: 'Precio manual', value: 'custom' },
] as const

const REASONS = [
  { value: 'match', label: 'Igualar precio de otra tienda' },
  { value: 'damaged', label: 'Producto dañado o de exhibición' },
  { value: 'loyal', label: 'Cliente frecuente' },
  { value: 'other', label: 'Otro' },
] as const

const uid = useId()
const listboxRef = ref<HTMLElement | null>(null)

const mode = ref<Mode>('price_list')
const selectedPriceListId = ref('')
// Typed in HfMoneyInput with the one app-wide money rule (T22/S18): cents,
// never `Number(text) * 100`. The parse error blocks Aplicar.
const customPriceCents = ref<number | null>(null)
const customPriceError = ref<string | null>(null)
const reasonChoice = ref<string | null>(null)
const reasonOther = ref('')
const validationError = ref<string | null>(null)
const apiError = ref<string | null>(null)
const isLoading = ref(false)
const isSubmitting = ref(false)
const listFocused = ref(false)
const options = ref<AvailablePriceOption[]>([])

// Manager step (handoff 44 §4): the numbers of the 422 and the body that got it.
const approvalDetails = ref<ApprovalRequiredDetails | null>(null)
const approvalBody = ref<OverrideItemPricePayload | null>(null)
const approvalOpen = ref(false)

function hasPrice(option: AvailablePriceOption): boolean {
  return Number.isFinite(option.priceCents) && option.priceCents > 0
}

/** Priced lists first (API order kept), lists without price last. */
const sortedOptions = computed(() => [
  ...options.value.filter(hasPrice),
  ...options.value.filter((option) => !hasPrice(option)),
])
const selectableOptions = computed(() => sortedOptions.value.filter(hasPrice))
const currentOption = computed(() => options.value.find((option) => option.isCurrent) ?? null)
const selectedOption = computed(
  () => selectableOptions.value.find((option) => option.priceListId === selectedPriceListId.value) ?? null,
)

const currentPriceCents = computed<number | null>(() => {
  if (typeof props.currentUnitPriceCents === 'number' && props.currentUnitPriceCents > 0) {
    return props.currentUnitPriceCents
  }
  const current = currentOption.value
  return current && hasPrice(current) ? current.priceCents : null
})

const currentLabel = computed(() => {
  const name = currentOption.value?.priceListName
  const price = currentPriceCents.value
  if (price === null) return null
  return name ? `${name} (${formatCentsMXN(price)})` : `el precio actual (${formatCentsMXN(price)})`
})

/** «−$110.00 · −8.8 %» against the current price; null when it cannot be told. */
function differenceText(targetCents: number): string | null {
  const current = currentPriceCents.value
  if (current === null) return null
  const diff = targetCents - current
  if (diff === 0) return 'Mismo precio'
  const sign = diff < 0 ? '−' : '+'
  const percent = ((Math.abs(diff) / current) * 100).toFixed(1)
  return `${sign}${formatCentsMXN(Math.abs(diff))} · ${sign}${percent} %`
}

const manualValid = computed(
  () => !customPriceError.value && Number.isInteger(customPriceCents.value) && (customPriceCents.value ?? 0) >= 1,
)
/** The reason as sent: the chip's label, or the written text for «Otro». */
const reasonText = computed(() => {
  if (reasonChoice.value === null) return ''
  if (reasonChoice.value === 'other') return normalizeReason(reasonOther.value)
  return REASONS.find((reason) => reason.value === reasonChoice.value)?.label ?? ''
})
const reasonValid = computed(() => reasonChoice.value !== null && isValidReason(reasonText.value))

/** The chosen price, when it is a valid one. */
const targetCents = computed<number | null>(() => {
  if (mode.value === 'price_list') return selectedOption.value?.priceCents ?? null
  return manualValid.value ? customPriceCents.value : null
})

const isUnchanged = computed(() => {
  if (mode.value === 'price_list') {
    const selected = selectedOption.value
    return !selected || selected.priceListId === currentOption.value?.priceListId
  }
  return manualValid.value && currentPriceCents.value !== null && customPriceCents.value === currentPriceCents.value
})

const canSubmit = computed(() => {
  if (isSubmitting.value || isUnchanged.value) return false
  if (mode.value === 'price_list') return selectedOption.value !== null
  return manualValid.value && reasonValid.value
})

const blockedHint = computed(() => {
  if (isUnchanged.value && targetCents.value !== null) return 'Es el precio actual. Elige otra lista o escribe otro precio.'
  if (mode.value === 'custom' && manualValid.value && !reasonValid.value) {
    return reasonChoice.value === 'other' ? 'Escribe el motivo (al menos 3 caracteres).' : 'Elige el motivo del cambio.'
  }
  return null
})

const manualDifference = computed(() =>
  mode.value === 'custom' && manualValid.value ? differenceText(customPriceCents.value ?? 0) : null,
)

const lineTotals = computed(() => {
  const current = currentPriceCents.value
  const target = targetCents.value
  if (current === null || target === null) return null
  const quantity = typeof props.quantity === 'number' && props.quantity > 0 ? props.quantity : null
  return quantity
    ? { label: 'Total de la línea', before: current * quantity, after: target * quantity }
    : { label: props.unitLabel ? `Precio por ${props.unitLabel}` : 'Precio por unidad', before: current, after: target }
})

const applyLabel = computed(() => {
  if (isUnchanged.value || targetCents.value === null) return 'Aplicar'
  if (mode.value === 'price_list' && selectedOption.value) {
    return `Aplicar ${selectedOption.value.priceListName} · ${formatCentsMXN(selectedOption.value.priceCents)}`
  }
  return `Aplicar ${formatCentsMXN(targetCents.value)}`
})

const description = computed(() => {
  if (!props.productName) return undefined
  if (props.quantityText) return `${props.productName} · ${props.quantityText}`
  const quantity = props.quantity
  if (typeof quantity !== 'number' || quantity <= 0) return props.productName
  return `${props.productName} · ${quantity} ${quantity === 1 ? 'unidad' : 'unidades'}`
})

function optionDomId(option: AvailablePriceOption) {
  return `${uid}-price-option-${option.priceListId}`
}

const activeDescendant = computed(() => (selectedOption.value ? optionDomId(selectedOption.value) : undefined))

// The money field remounts with each mode switch and starts clean, so its
// last parse error must not outlive it.
watch(mode, () => {
  customPriceError.value = null
  validationError.value = null
})

// T3: optional, inert unless the caller supplies the marker. The owned
// checkout marker is appended only for the sales opt-in.
const modalUi = computed(() => {
  if (!props.portalClass) return undefined
  const content = hasSalesEntryToken(props.portalClass)
    ? `${props.portalClass} sales-pos-checkout`
    : props.portalClass
  return { content }
})

// ── Focus return ─────────────────────────────────────────────────────────
// Opened from a row menu, the focused element is the menu item, which leaves
// the DOM with the menu; the menu names its trigger with aria-labelledby.
let opener: HTMLElement | null = null

function resolveOpener(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || active === document.body) return null
  const triggerId = active.closest('[role="menu"]')?.getAttribute('aria-labelledby')
  if (triggerId) return document.getElementById(triggerId) ?? active
  return active
}

function restoreFocus() {
  const target = opener
  if (!target) return
  void nextTick(() => {
    if (target.isConnected) target.focus()
  })
}

function onCloseAutoFocus(event: Event) {
  if (opener?.isConnected) {
    event.preventDefault()
    opener.focus()
  }
}

const modalContent = computed(() => ({
  class: [
    'sm:max-w-xl',
    // 390: bottom sheet.
    'max-sm:left-0 max-sm:top-auto max-sm:bottom-0 max-sm:translate-x-0 max-sm:translate-y-0',
    'max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:max-h-[90dvh]',
  ].join(' '),
  onCloseAutoFocus,
}))

function setOpen(value: boolean) {
  emit('update:open', value)
  if (!value) restoreFocus()
}

// ── Data ─────────────────────────────────────────────────────────────────

async function loadAvailablePrices() {
  isLoading.value = true
  apiError.value = null
  try {
    const response = await saleApi.getAvailablePrices(props.saleId, props.itemId)
    options.value = response.prices
    const current = response.prices.find((opt) => opt.isCurrent)
    selectedPriceListId.value = current && hasPrice(current) ? current.priceListId : ''
  } catch {
    apiError.value = 'No se pudieron cargar los precios disponibles.'
  } finally {
    isLoading.value = false
  }
  if (!apiError.value && mode.value === 'price_list') {
    await nextTick()
    listboxRef.value?.focus()
  }
}

async function submit() {
  validationError.value = null
  apiError.value = null
  if (!canSubmit.value) {
    if (mode.value === 'custom' && !manualValid.value && !customPriceError.value && customPriceCents.value !== null) {
      validationError.value = 'Ingresa un precio válido mayor a 0.'
    }
    return
  }

  isSubmitting.value = true
  const isManual = mode.value === 'custom'
  const body: OverrideItemPricePayload = isManual
    ? { customPriceCents: customPriceCents.value ?? 0, reason: reasonText.value }
    : { priceListId: selectedPriceListId.value }
  try {
    await props.onSubmit(props.itemId, body)
    setOpen(false)
  } catch (error) {
    // Only a manual price can need a manager; a price list choice never does.
    const details = isManual ? readApprovalRequired(error) : null
    if (details) {
      approvalBody.value = body
      approvalDetails.value = details
      approvalOpen.value = true
    } else {
      apiError.value = 'No se pudo aplicar el cambio de precio.'
    }
  } finally {
    isSubmitting.value = false
  }
}

/** One re-send of the approved body through the caller's own submit. */
function sendApproved(body: object) {
  return props.onSubmit(props.itemId, body as OverrideItemPricePayload)
}

function onApprovalOpen(value: boolean) {
  approvalOpen.value = value
  if (!value) {
    approvalDetails.value = null
    approvalBody.value = null
  }
}

function onApproved() {
  onApprovalOpen(false)
  setOpen(false)
}

// ── Keyboard ─────────────────────────────────────────────────────────────

function selectOption(option: AvailablePriceOption) {
  if (!hasPrice(option)) return
  selectedPriceListId.value = option.priceListId
}

function onOptionClick(option: AvailablePriceOption) {
  selectOption(option)
  listboxRef.value?.focus()
}

function moveSelection(step: number | 'first' | 'last') {
  const list = selectableOptions.value
  if (list.length === 0) return
  let index: number
  if (step === 'first') index = 0
  else if (step === 'last') index = list.length - 1
  else {
    const at = list.findIndex((option) => option.priceListId === selectedPriceListId.value)
    index = at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length
  }
  selectOption(list[index]!)
}

function onListKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') moveSelection(1)
  else if (event.key === 'ArrowUp') moveSelection(-1)
  else if (event.key === 'Home') moveSelection('first')
  else if (event.key === 'End') moveSelection('last')
  else if (event.key === 'Enter') void submit()
  else return
  event.preventDefault()
  event.stopPropagation()
}

function isTextTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
}

async function switchMode(next: Mode) {
  if (mode.value === next) return
  mode.value = next
  await nextTick()
  if (next === 'custom') document.getElementById(`${uid}-custom`)?.focus()
  else listboxRef.value?.focus()
}

function onFormKeydown(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey || isTextTarget(event.target)) return
  const key = event.key.toLowerCase()
  if (key === 'm') void switchMode('custom')
  else if (key === 'l') void switchMode('price_list')
  else return
  event.preventDefault()
}

function onModeChange(value: string) {
  mode.value = value === 'custom' ? 'custom' : 'price_list'
}

function onReason(value: string) {
  reasonChoice.value = value
}

function reset() {
  mode.value = 'price_list'
  customPriceCents.value = null
  customPriceError.value = null
  reasonChoice.value = null
  reasonOther.value = ''
  validationError.value = null
  onApprovalOpen(false)
}

onMounted(() => {
  if (props.open) opener = resolveOpener()
})

watch(
  () => props.open,
  (isOpen, wasOpen) => {
    if (isOpen) {
      if (wasOpen === false) opener = resolveOpener()
      reset()
      void loadAvailablePrices()
    }
  },
  { immediate: true },
)
</script>

<template>
  <UModal class="hf-dialog"
    :open="open"
    title="Cambiar precio"
    :description="description"
    :content="modalContent"
    :ui="modalUi"
    @update:open="setOpen"
  >
    <template #body>
      <form
        id="price-override-form"
        class="space-y-4 sales-pos-checkout-window"
        @submit.prevent="submit"
        @keydown="onFormKeydown"
      >
        <div v-if="isLoading" class="text-sm text-muted" role="status">Cargando precios...</div>

        <div v-else-if="apiError && options.length === 0" class="space-y-3">
          <UAlert color="error" variant="soft" :description="apiError" />
          <UButton type="button" variant="soft" label="Reintentar" @click="loadAvailablePrices" />
        </div>

        <div v-else class="space-y-4">
          <HfSegmented
            :items="MODE_ITEMS"
            :model-value="mode"
            label="Origen del precio"
            @update:model-value="onModeChange"
          />

          <!-- Lista de precios: one listbox, whole rows are the targets. -->
          <div
            v-if="mode === 'price_list'"
            :id="`${uid}-list`"
            ref="listboxRef"
            role="listbox"
            tabindex="0"
            aria-label="Listas de precios"
            :aria-activedescendant="activeDescendant"
            class="overflow-hidden rounded-xl border border-(--hf-border) focus:outline-none focus-visible:ring-2 focus-visible:ring-(--hf-focus) focus-visible:ring-offset-2"
            @keydown="onListKeydown"
            @focus="listFocused = true"
            @blur="listFocused = false"
          >
            <div
              v-for="option in sortedOptions"
              :id="optionDomId(option)"
              :key="option.priceListId"
              role="option"
              :data-testid="`price-option-${option.priceListId}`"
              :aria-selected="option.priceListId === selectedPriceListId && hasPrice(option) ? 'true' : 'false'"
              :aria-disabled="hasPrice(option) ? undefined : 'true'"
              class="grid min-h-14 grid-cols-[minmax(0,1fr)_auto_24px] items-center gap-3 border-b border-(--hf-border) px-3.5 py-2 last:border-b-0"
              :class="[
                !hasPrice(option)
                  ? 'cursor-not-allowed bg-(--hf-page)'
                  : option.priceListId === selectedPriceListId
                    ? 'cursor-pointer bg-(--hf-active-soft) shadow-[inset_0_0_0_1px_var(--hf-active)]'
                    : 'cursor-pointer bg-(--hf-surface) hover:bg-(--hf-surface-muted)/45',
                listFocused && option.priceListId === selectedPriceListId && hasPrice(option)
                  ? 'outline-2 -outline-offset-4 outline-(--hf-focus)'
                  : '',
              ]"
              @click="onOptionClick(option)"
            >
              <div class="min-w-0">
                <p class="flex items-center gap-2 text-sm">
                  <span
                    class="truncate"
                    :class="
                      !hasPrice(option)
                        ? 'font-medium text-(--hf-muted)'
                        : option.priceListId === selectedPriceListId
                          ? 'font-semibold text-(--hf-heading)'
                          : 'font-medium text-(--hf-ink)'
                    "
                  >{{ option.priceListName }}</span>
                  <span
                    v-if="option.isCurrent"
                    class="inline-flex h-5 shrink-0 items-center rounded-xs bg-(--hf-active-soft) px-1.5 text-xs font-semibold text-(--hf-active)"
                  >Actual</span>
                </p>
                <p class="text-xs text-(--hf-muted)">
                  {{ hasPrice(option) ? 'Lista de precios' : 'Sin precio en esta lista' }}
                </p>
              </div>
              <div class="grid justify-items-end text-right leading-tight tabular-nums">
                <span
                  class="text-[15px] font-semibold"
                  :class="hasPrice(option) ? 'text-(--hf-ink)' : 'text-(--hf-muted)'"
                >{{ hasPrice(option) ? formatCentsMXN(option.priceCents) : '—' }}</span>
                <small
                  v-if="hasPrice(option) && !option.isCurrent && differenceText(option.priceCents)"
                  class="text-xs font-medium text-(--hf-muted)"
                >{{ differenceText(option.priceCents) }}</small>
              </div>
              <span class="inline-flex size-6 items-center justify-center text-(--hf-active)">
                <span
                  v-if="option.priceListId === selectedPriceListId && hasPrice(option)"
                  data-testid="price-option-check"
                  class="inline-flex"
                >
                  <UIcon name="i-lucide-check" class="size-5" aria-hidden="true" />
                </span>
              </span>
            </div>
          </div>

          <!-- Precio manual -->
          <div v-else class="space-y-4">
            <UFormField label="Nuevo precio por unidad" :ui="{ label: 'text-[13px] font-semibold' }">
              <HfMoneyInput
                :id="`${uid}-custom`"
                v-model="customPriceCents"
                data-testid="price-override-input"
                size="xl"
                :min-cents="1"
                placeholder="0.00"
                class="price-override-amount"
                @validation="customPriceError = $event"
                @keydown.enter.prevent="submit"
              />
            </UFormField>

            <p v-if="currentLabel" class="flex flex-wrap items-baseline justify-between gap-2 text-sm" aria-live="polite">
              <span class="text-(--hf-muted)">Diferencia frente a {{ currentLabel }}</span>
              <span class="font-semibold tabular-nums text-(--hf-heading)">{{ manualDifference ?? '—' }}</span>
            </p>

            <fieldset class="space-y-2">
              <legend :id="`${uid}-reason`" class="mb-2 text-[13px] font-semibold text-(--hf-ink)">
                Motivo (obligatorio)
              </legend>
              <div class="flex flex-wrap gap-2" role="group" :aria-labelledby="`${uid}-reason`">
                <button
                  v-for="reason in REASONS"
                  :key="reason.value"
                  type="button"
                  :aria-pressed="reasonChoice === reason.value ? 'true' : 'false'"
                  class="inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] max-sm:min-h-11"
                  :class="
                    reasonChoice === reason.value
                      ? 'border-(--hf-active) bg-(--hf-active-soft) font-semibold text-(--hf-active)'
                      : 'border-(--hf-muted) bg-(--hf-surface) font-medium text-(--hf-ink)'
                  "
                  @click="onReason(reason.value)"
                >
                  <UIcon v-if="reasonChoice === reason.value" name="i-lucide-check" class="size-4" aria-hidden="true" />{{ reason.label }}
                </button>
              </div>
              <UInput
                v-if="reasonChoice === 'other'"
                v-model="reasonOther"
                :maxlength="REASON_MAX"
                data-testid="price-override-reason-other"
                aria-label="Escribe el motivo"
                placeholder="Escribe el motivo"
                class="w-full"
                @keydown.enter.prevent="submit"
              />
            </fieldset>
          </div>

          <p
            v-if="lineTotals"
            class="flex items-baseline justify-between gap-2 rounded-sm bg-(--hf-page) px-3 py-2.5 text-[13px]"
          >
            <span class="text-(--hf-muted)">{{ lineTotals.label }}</span>
            <span class="tabular-nums">
              <s v-if="lineTotals.before !== lineTotals.after" class="text-(--hf-muted)">{{ formatCentsMXN(lineTotals.before) }}</s>
              <span v-if="lineTotals.before !== lineTotals.after" aria-hidden="true"> → </span>
              <span class="font-semibold text-(--hf-heading)">{{ formatCentsMXN(lineTotals.after) }}</span>
            </span>
          </p>

          <p v-if="blockedHint" class="text-[13px] text-(--hf-muted)" role="status">{{ blockedHint }}</p>
          <UAlert v-if="validationError" color="warning" variant="soft" :description="validationError" />
          <UAlert v-if="apiError" color="error" variant="soft" :description="apiError" />
        </div>
      </form>

      <ManagerApprovalDialog
        v-if="approvalDetails && approvalBody"
        :open="approvalOpen"
        :details="approvalDetails"
        :body="approvalBody"
        :send="sendApproved"
        :initial-reason="reasonText"
        :portal-class="portalClass"
        @update:open="onApprovalOpen"
        @approved="onApproved"
      />
    </template>

    <template #footer>
      <div class="flex w-full items-center gap-2">
        <p class="hidden flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-(--hf-muted) sm:flex" aria-hidden="true">
          <span v-if="mode === 'price_list'"><kbd>↑</kbd> <kbd>↓</kbd> elegir</span>
          <span><kbd>Enter</kbd> aplicar</span>
          <span v-if="mode === 'price_list'"><kbd>M</kbd> manual</span>
          <span v-else><kbd>L</kbd> volver a listas</span>
          <span><kbd>Esc</kbd> cancelar</span>
        </p>
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          label="Cancelar"
          class="justify-center max-sm:min-h-12 max-sm:flex-1"
          @click="setOpen(false)"
        />
        <UButton
          type="submit"
          form="price-override-form"
          color="primary"
          :label="applyLabel"
          :loading="isSubmitting"
          :disabled="!canSubmit"
          class="justify-center max-sm:min-h-12 max-sm:flex-1"
        />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.price-override-amount :deep(input) {
  font-size: 24px;
  font-weight: 600;
  color: var(--hf-heading);
  min-height: 56px;
}

kbd {
  display: inline-flex;
  min-width: 22px;
  height: 22px;
  align-items: center;
  justify-content: center;
  padding: 0 6px;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-control);
  background: var(--hf-page);
  font: inherit;
  font-weight: 600;
}
</style>
