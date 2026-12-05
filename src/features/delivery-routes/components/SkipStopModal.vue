<script setup lang="ts">
/**
 * SkipStopModal — handoff 48 §4 (D25 / ENVIOS-17): the driver marks a stop «No entregada».
 *
 *   - The reason is required: 3–500 characters after trimming (the backend answers 400
 *     SKIP_REASON_REQUIRED / SKIP_REASON_TOO_LONG otherwise; the client checks first).
 *   - Quick reasons fill the field; the driver can still edit it.
 *   - The dialog owns the `useSkipStop` call; the composable refreshes the route and toasts.
 *     A failure keeps the dialog open with the Spanish reason (403, 422 details.reason…).
 *   - The sale is not delivered: it leaves the route and stays pending (said in the description).
 */
import { computed, ref, watch } from 'vue'
import { DELIVERY_ROUTE_COPY } from '../copy'
import { useSkipStop } from '../composables/useSkipStop'
import { resolveStopActionErrorMessage } from '../interfaces/errors'
import {
  SKIP_REASON_MAX,
  SKIP_REASON_MIN,
  type DeliveryRouteStop,
} from '../interfaces/delivery-route.types'

const props = withDefaults(defineProps<{
  open: boolean
  routeId: string
  stop?: DeliveryRouteStop | null
}>(), { stop: null })

const emit = defineEmits<{
  'update:open': [value: boolean]
  skipped: []
}>()

const copy = DELIVERY_ROUTE_COPY.cockpit.skip
const { mutateAsync: skipStop } = useSkipStop()

const reason = ref('')
const submitting = ref(false)
const submitError = ref<string | null>(null)

const trimmed = computed(() => reason.value.trim())
const tooLong = computed(() => trimmed.value.length > SKIP_REASON_MAX)
const reasonError = computed<string | null>(() => (tooLong.value ? copy.reasonTooLong : null))
const canSubmit = computed(
  () => !!props.stop && !submitting.value && trimmed.value.length >= SKIP_REASON_MIN && !tooLong.value,
)

const description = computed(() => {
  const stop = props.stop
  if (!stop) return ''
  return copy.description
    .replace('{N}', String(stop.sortOrder + 1))
    .replace('{customer}', stop.customer?.name ?? DELIVERY_ROUTE_COPY.cockpit.operational.customerFallback)
})

watch(
  () => [props.open, props.stop?.id] as const,
  ([open]) => {
    if (!open) return
    reason.value = ''
    submitError.value = null
  },
  { immediate: true },
)

function onReasonInput(value: string): void {
  reason.value = value
  submitError.value = null
}

function close(): void {
  if (!submitting.value) emit('update:open', false)
}

async function submit(): Promise<void> {
  const stop = props.stop
  if (!canSubmit.value || !stop) return
  submitting.value = true
  submitError.value = null
  try {
    await skipStop({ id: props.routeId, stopId: stop.id, reason: trimmed.value })
    emit('skipped')
    submitting.value = false
    emit('update:open', false)
  } catch (error) {
    submitError.value = resolveStopActionErrorMessage(error, copy.failed)
    submitting.value = false
  }
}
</script>

<template>
  <UModal
    :open="open"
    :title="copy.title"
    :description="description"
    :dismissible="!submitting"
    :close="!submitting"
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay delivery-routes-form-portal' }"
    @update:open="(value: boolean) => (value ? emit('update:open', true) : close())"
  >
    <template #body>
      <div class="flex flex-col gap-3" data-testid="skip-stop-body">
        <p class="text-sm text-muted">{{ description }}</p>
        <div class="flex flex-wrap gap-2">
          <UButton
            v-for="(quick, index) in copy.quickReasons"
            :key="quick"
            :data-testid="`skip-stop-quick-reason-${index}`"
            color="neutral"
            variant="outline"
            size="sm"
            :label="quick"
            :disabled="submitting"
            @click="onReasonInput(quick)"
          />
        </div>
        <UFormField :label="copy.reasonLabel" :hint="copy.reasonHint" :error="reasonError ?? undefined">
          <UTextarea
            data-testid="skip-stop-reason"
            :model-value="reason"
            :rows="3"
            autoresize
            class="w-full"
            :disabled="submitting"
            @update:model-value="(value: string) => onReasonInput(value)"
          />
        </UFormField>
        <p v-if="submitError" class="text-sm text-(--hf-danger)" role="alert" data-testid="skip-stop-error">{{ submitError }}</p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="soft" :label="copy.cancel" :disabled="submitting" data-testid="skip-stop-cancel" @click="close" />
        <UButton
          color="warning"
          :label="copy.submit"
          :loading="submitting"
          :disabled="!canSubmit"
          data-testid="skip-stop-submit"
          @click="submit"
        />
      </div>
    </template>
  </UModal>
</template>
