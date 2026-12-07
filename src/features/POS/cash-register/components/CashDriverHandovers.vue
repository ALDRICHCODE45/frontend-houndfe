<script setup lang="ts">
/**
 * CashDriverHandovers — «Efectivo de repartidores» in Caja (handoff 63 §3.4/§3.5,
 * ODD owner-decisions-permissions T4).
 *
 * A cashier with update:DriverCashHandover receives a driver's handover into their OWN open till
 * (`openSessionId`); the money enters that till and its corte as a DRIVER_HANDOVER movement for
 * exactly what the cashier counted.
 *
 *   - Rendered only with the permission (the composable's `allowed`); the server decides the rest.
 *   - «Recibir» needs an own open till; without it the button stays disabled and says why.
 *   - A driver never receives their own handover (the server answers 422): no button on it.
 *   - Notes are required on ANY difference: received ≠ declared OR received ≠ expected. What is
 *     missing stays in the driver's custody; what is extra enters the till.
 *   - Idempotency-Key: one per attempt (createAttemptKeys).
 */
import { computed, ref } from 'vue'
import HfMoneyInput from '@/core/shared/components/form/HfMoneyInput.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import {
  useDriverCashHandovers,
  useReceiveDriverCashHandover,
} from '@/features/delivery-routes/composables/useDriverCash'
import {
  createAttemptKeys,
  driverCashErrorMessage,
  receiptNeedsNotes,
} from '@/features/delivery-routes/utils/driver-cash.utils'
import type { DriverCashHandover } from '@/features/delivery-routes/interfaces/driver-cash.types'

const props = defineProps<{
  /** The signed-in cashier's own OPEN session, or null. */
  openSessionId: string | null
  currentUserId: string | null
}>()

const handovers = useDriverCashHandovers('PENDING')
const { mutateAsync: receive } = useReceiveDriverCashHandover()
const attempts = createAttemptKeys()

const activeId = ref<string | null>(null)
const receivedCents = ref<number | null>(null)
const amountTextError = ref<string | null>(null)
const notes = ref('')
const submitting = ref(false)
const submitError = ref<string | null>(null)
const uncertain = ref(false)
const success = ref<string | null>(null)

const active = computed<DriverCashHandover | null>(
  () => handovers.items.value.find((item) => item.id === activeId.value) ?? null,
)
const notesRequired = computed(
  () => !!active.value && receivedCents.value !== null && receiptNeedsNotes(active.value, receivedCents.value),
)
const notesMissing = computed(() => notesRequired.value && notes.value.trim() === '')
const amountError = computed<string | null>(() => {
  if (amountTextError.value) return amountTextError.value
  if (receivedCents.value === null || receivedCents.value < 0) return 'Escribe cuánto contaste (puede ser 0).'
  return null
})
const canSubmit = computed(
  () => !!active.value && !!props.openSessionId && !amountError.value && !notesMissing.value && !submitting.value,
)

function isOwn(item: DriverCashHandover): boolean {
  return !!props.currentUserId && item.driver.id === props.currentUserId
}

function open(item: DriverCashHandover): void {
  if (!props.openSessionId || isOwn(item)) return
  activeId.value = item.id
  receivedCents.value = item.declaredCents
  amountTextError.value = null
  notes.value = ''
  submitError.value = null
  uncertain.value = false
  success.value = null
}

function close(): void {
  if (!submitting.value) activeId.value = null
}

async function submit(): Promise<void> {
  const item = active.value
  if (!canSubmit.value || !item || receivedCents.value === null || !props.openSessionId) return
  const note = notes.value.trim()
  const payload = {
    cashSessionId: props.openSessionId,
    receivedCents: receivedCents.value,
    ...(note ? { notes: note } : {}),
  }
  const idempotencyKey = attempts.keyFor([item.id, payload])
  submitting.value = true
  submitError.value = null
  try {
    await receive({ id: item.id, payload, idempotencyKey })
    attempts.succeeded()
    uncertain.value = false
    success.value = `Recibiste ${formatCentsMXN(payload.receivedCents)} de ${item.driver.name} en tu caja.`
    activeId.value = null
  } catch (error) {
    uncertain.value = attempts.failed(error)
    submitError.value = driverCashErrorMessage(error, 'No se pudo recibir el efectivo')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section
    v-if="handovers.allowed.value"
    class="cdh"
    data-testid="cash-driver-handovers"
    aria-labelledby="cash-driver-handovers-title"
  >
    <header class="cdh-head">
      <UIcon name="i-lucide-truck" class="size-5 shrink-0" aria-hidden="true" />
      <h2 id="cash-driver-handovers-title" class="cash-strong">Efectivo de repartidores</h2>
    </header>

    <p v-if="handovers.isError.value" class="cdh-error" role="alert">No se pudieron cargar las entregas de repartidores.</p>
    <p v-else-if="handovers.isLoading.value" class="cash-meta-wrap" aria-busy="true">Cargando…</p>
    <p v-else-if="handovers.items.value.length === 0" class="cash-meta-wrap" data-testid="cash-driver-empty">
      Sin efectivo de repartidores por recibir
    </p>
    <template v-else>
      <p v-if="!openSessionId" class="cash-meta-wrap" data-testid="cash-driver-no-till">
        Abre tu caja para recibir este efectivo: entra a tu caja y a su corte.
      </p>
      <ul class="cdh-list">
        <li
          v-for="item in handovers.items.value"
          :key="item.id"
          class="cdh-item"
          :data-testid="`cash-driver-handover-${item.id}`"
        >
          <div class="cdh-row">
            <span class="cdh-who">
              <span class="cash-strong">{{ item.driver.name }}</span>
              <span class="cash-meta-wrap">{{ formatShortDateTime(item.createdAt) }}</span>
            </span>
            <span class="hf-figure cash-strong">{{ formatCentsMXN(item.declaredCents) }}</span>
          </div>
          <p v-if="item.expectedCents !== item.declaredCents" class="cash-meta-wrap">
            Según el sistema: <span class="hf-figure">{{ formatCentsMXN(item.expectedCents) }}</span>
          </p>
          <p v-if="item.notes" class="cash-meta-wrap">«{{ item.notes }}»</p>
          <p v-if="isOwn(item)" class="cash-meta-wrap">Es tu entrega: la recibe otro cajero.</p>
          <UButton
            v-else-if="activeId !== item.id"
            color="neutral"
            variant="outline"
            class="min-h-11 self-start"
            label="Recibir"
            :disabled="!openSessionId"
            :data-testid="`cash-driver-receive-${item.id}`"
            @click="open(item)"
          />

          <form
            v-if="activeId === item.id"
            class="cdh-form"
            data-testid="cash-driver-form"
            novalidate
            @submit.prevent="submit"
          >
            <label class="cdh-label">
              Efectivo que contaste
              <HfMoneyInput
                data-testid="cash-driver-received"
                :model-value="receivedCents"
                :disabled="submitting"
                class="w-full"
                @update:model-value="(value: number | null) => { receivedCents = value ; submitError = null }"
                @validation="(error: string | null) => (amountTextError = error)"
              />
            </label>
            <p v-if="amountError" class="cdh-error">{{ amountError }}</p>
            <label class="cdh-label">
              Nota {{ notesRequired ? '' : '(opcional)' }}
              <UTextarea
                v-model="notes"
                data-testid="cash-driver-notes"
                :rows="2"
                :maxlength="2000"
                placeholder="Por ejemplo: conté 345 pesos"
                :disabled="submitting"
                class="w-full"
              />
            </label>
            <p v-if="notesRequired" class="cash-meta-wrap" data-testid="cash-driver-notes-required">
              Hay una diferencia con lo declarado o con lo que dice el sistema: escribe una nota. Lo que falte sigue
              en manos del repartidor.
            </p>
            <div v-if="submitError" role="alert">
              <p class="cdh-error" data-testid="cash-driver-error">{{ submitError }}</p>
              <p v-if="uncertain" class="cash-meta-wrap">No hubo respuesta. Reintenta: no se registra dos veces.</p>
            </div>
            <div class="cdh-actions">
              <UButton color="neutral" variant="soft" label="Cancelar" :disabled="submitting" @click="close" />
              <UButton
                label="Recibir en mi caja"
                :loading="submitting"
                :disabled="!canSubmit"
                data-testid="cash-driver-submit"
                @click="submit"
              />
            </div>
          </form>
        </li>
      </ul>
    </template>
    <p v-if="success" class="cash-meta-wrap" role="status" data-testid="cash-driver-success">{{ success }}</p>
  </section>
</template>

<style scoped>
.cdh { display: grid; gap: 8px; padding: 12px 16px; border: 1px solid var(--hf-border); border-radius: 12px; background: var(--hf-surface); font-size: 14px; }
.cdh-head { display: flex; align-items: center; gap: 8px; }
.cdh-list { display: grid; gap: 8px; }
.cdh-item { display: grid; gap: 6px; padding-top: 8px; border-top: 1px solid var(--hf-border); }
.cdh-item:first-child { border-top: 0; padding-top: 0; }
.cdh-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.cdh-who { display: grid; min-width: 0; }
.cdh-form { display: grid; gap: 8px; }
.cdh-label { display: grid; gap: 4px; font-size: 13px; font-weight: 600; }
.cdh-actions { display: flex; justify-content: flex-end; gap: 8px; }
.cdh-error { color: var(--hf-danger); font-size: 13px; }
</style>
