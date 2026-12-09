<script setup lang="ts">
/**
 * PromotionRemovalDialog — T4i (pos-sale-ux-redesign S11, handoff 44 §6.2).
 *
 * The ✕ of an AUTOMATIC promotion (line badge or order row) opens this dialog: the reason is
 * required (3–200 characters after trimming), with quick toggle chips that fill it and free text.
 * «Quitar promoción» calls `send(reason)` once; an error is explained inline in Spanish and nothing
 * is retried. While the request is in flight the dialog cannot be closed.
 */
import { computed, ref, useId, watch } from 'vue'
import { hasSalesEntryToken } from '../../utils/salesEntryPortal'
import {
  PROMOTION_REASON_MAX,
  PROMOTION_REASON_MIN,
  PROMOTION_REMOVAL_REASONS,
  promotionRemovalErrorMessage,
} from './promotionRemoval'

const props = defineProps<{
  open: boolean
  promotionTitle: string
  /** Removes the promotion with the given reason (the caller's DELETE). */
  send: (reason: string) => Promise<unknown>
  portalClass?: string
}>()

const emit = defineEmits<{ 'update:open': [value: boolean]; removed: [] }>()

const uid = useId()
const reasonId = `${uid}-reason`
const reason = ref('')
const errorText = ref<string | null>(null)
const submitting = ref(false)

const trimmed = computed(() => reason.value.trim())
const reasonValid = computed(
  () => trimmed.value.length >= PROMOTION_REASON_MIN && trimmed.value.length <= PROMOTION_REASON_MAX,
)
const reasonError = computed(() =>
  reason.value.length > 0 && !reasonValid.value
    ? `Escribe de ${PROMOTION_REASON_MIN} a ${PROMOTION_REASON_MAX} caracteres.`
    : undefined,
)
const canSubmit = computed(() => reasonValid.value && !submitting.value)
const modalClose = computed(() => (submitting.value ? { disabled: true } : true))

const modalUi = computed(() => {
  if (!props.portalClass) return undefined
  const content = hasSalesEntryToken(props.portalClass) ? `${props.portalClass} sales-pos-checkout` : props.portalClass
  return { content }
})

function pickReason(label: string) {
  reason.value = label
  errorText.value = null
}

async function submit() {
  if (!canSubmit.value) return
  submitting.value = true
  errorText.value = null
  try {
    await props.send(trimmed.value)
    submitting.value = false
    emit('removed')
    emit('update:open', false)
  } catch (error) {
    errorText.value = promotionRemovalErrorMessage(error)
  } finally {
    submitting.value = false
  }
}

function close() {
  if (submitting.value) return
  emit('update:open', false)
}

function onOpenChange(value: boolean) {
  if (!value) close()
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    reason.value = ''
    errorText.value = null
    submitting.value = false
  },
  { immediate: true },
)
</script>

<template>
  <UModal class="hf-dialog"
    :open="open"
    title="Quitar promoción"
    :description="`Se quitará «${promotionTitle}» de esta venta. Queda registrado quién la quitó y por qué.`"
    :ui="modalUi"
    :dismissible="!submitting"
    :close="modalClose"
    @update:open="onOpenChange"
  >
    <template #body>
      <div class="space-y-3" data-testid="promotion-removal">
        <fieldset class="space-y-2">
          <legend :id="`${uid}-chips`" class="mb-2 text-[13px] font-semibold text-(--hf-ink)">Motivo (obligatorio)</legend>
          <div class="flex flex-wrap gap-2" role="group" :aria-labelledby="`${uid}-chips`">
            <button
              v-for="label in PROMOTION_REMOVAL_REASONS"
              :key="label"
              type="button"
              data-testid="promotion-removal-chip"
              :aria-pressed="trimmed === label ? 'true' : 'false'"
              class="inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] max-sm:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--hf-focus)"
              :class="
                trimmed === label
                  ? 'border-(--hf-active) bg-(--hf-active-soft) font-semibold text-(--hf-active)'
                  : 'border-(--hf-muted) bg-(--hf-surface) font-medium text-(--hf-ink)'
              "
              @click="pickReason(label)"
            >
              <UIcon v-if="trimmed === label" name="i-lucide-check" class="size-4" aria-hidden="true" />{{ label }}
            </button>
          </div>
        </fieldset>

        <UFormField label="Motivo" :error="reasonError" :ui="{ label: 'text-[13px] font-semibold' }">
          <UInput
            :id="reasonId"
            v-model="reason"
            data-testid="promotion-removal-reason"
            :maxlength="PROMOTION_REASON_MAX + 20"
            placeholder="Por qué se quita la promoción"
            class="w-full"
            @keydown.enter.prevent="submit"
          />
        </UFormField>

        <UAlert
          v-if="errorText"
          color="error"
          variant="soft"
          :description="errorText"
          data-testid="promotion-removal-error"
          role="alert"
        />
      </div>
    </template>

    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          label="Cancelar"
          :disabled="submitting"
          class="justify-center max-sm:min-h-12 max-sm:flex-1"
          @click="close"
        />
        <UButton
          type="button"
          color="error"
          label="Quitar promoción"
          :loading="submitting"
          :disabled="!canSubmit"
          class="justify-center max-sm:min-h-12 max-sm:flex-1"
          @click="submit"
        />
      </div>
    </template>
  </UModal>
</template>
