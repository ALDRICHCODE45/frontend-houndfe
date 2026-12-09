<script setup lang="ts">
/**
 * ApprovalPinSection — «PIN de autorización» in Mi perfil (handoff 44 §3, ODD pos-sale-ux-redesign T4h1).
 *
 * Rendered by ProfileView with `validate:PriceOverride`, `approve:ReservedStockOverride` or
 * `approve:CreditLimitOverride` (customer-credit T2); the copy names what this person authorizes.
 * Shows the caller's own status
 * (`GET /pos-settings/approval-pin`: hasPin, lockedUntil, pinSetAt) and «Crear PIN» / «Cambiar PIN»:
 * login password + PIN (4–6 digits) + confirmation, `PUT { currentPassword, pin }`. Setting a PIN also
 * lifts an active lock.
 *
 * Security (risk item 2): the password and the PINs live only in local refs, are cleared after every
 * request (success or error) and on cancel/unmount, and are sent with a plain call (no mutation cache).
 * Only the status, which carries no secret, is cached.
 */
import { computed, nextTick, onBeforeUnmount, ref, useId } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { approvalPinApi } from '../api/approval-pin.api'
import { profileKeys } from '../constants/queryKeys'
import { approvalPinErrorMessage, approvalScopes, joinScopes } from '../utils/approvalPin'

const auth = useAuthStore()
const queryClient = useQueryClient()
const uid = useId()
const headingId = `${uid}-heading`
const ids = { password: `${uid}-password`, pin: `${uid}-pin`, confirm: `${uid}-confirm` }

const userId = computed(() => auth.user?.id ?? '')
const queryKey = computed(() => profileKeys.approvalPin(userId.value))
const query = useQuery({
  queryKey,
  queryFn: () => approvalPinApi.getStatus(),
  enabled: computed(() => userId.value.length > 0),
  retry: false,
  refetchOnWindowFocus: false,
})

const status = computed(() => query.data.value ?? null)
const scopesText = computed(() =>
  joinScopes(approvalScopes(auth.userCan)),
)

const formOpen = ref(false)
const currentPassword = ref('')
const pin = ref('')
const confirm = ref('')
const submitting = ref(false)
const passwordError = ref<string | null>(null)
const formError = ref<string | null>(null)
const savedNotice = ref(false)

const DATE = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
const TIME = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const DAY = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })

function formatUntil(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  return sameDay ? `las ${TIME.format(date)}` : `el ${DAY.format(date).replace('.', '')}, ${TIME.format(date)}`
}

const lockedText = computed(() => {
  const until = status.value?.lockedUntil
  if (!until || new Date(until).getTime() <= Date.now()) return null
  return `Bloqueado hasta ${formatUntil(until)} por intentos fallidos. Crear un PIN nuevo lo desbloquea.`
})

const statusText = computed(() => {
  const current = status.value
  if (!current) return ''
  if (!current.hasPin) return 'Todavía no tienes PIN. Sin él no puedes autorizar en el punto de venta.'
  const date = current.pinSetAt ? new Date(current.pinSetAt) : null
  return date && !Number.isNaN(date.getTime())
    ? `Tienes un PIN desde el ${DATE.format(date).replace('.', '')}.`
    : 'Tienes un PIN.'
})

const openLabel = computed(() => (status.value?.hasPin ? 'Cambiar PIN' : 'Crear PIN'))

const pinValid = computed(() => /^\d{4,6}$/.test(pin.value))
const pinHint = computed(() => (pin.value.length > 0 && !pinValid.value ? 'El PIN lleva de 4 a 6 dígitos.' : null))
const confirmHint = computed(() =>
  confirm.value.length > 0 && confirm.value !== pin.value ? 'Los PIN no coinciden.' : null,
)
const canSave = computed(
  () => !submitting.value && currentPassword.value.length > 0 && pinValid.value && confirm.value === pin.value,
)

function digitsOnly(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/\D/g, '')
    .slice(0, 6)
}

/** Keep the DOM value in step when the typed text had non-digits that left the model unchanged. */
function syncField(id: string, value: string) {
  void nextTick(() => {
    const el = document.getElementById(id) as HTMLInputElement | null
    if (el && el.value !== value) el.value = value
  })
}

function onPin(value: string | number | null | undefined) {
  pin.value = digitsOnly(value)
  syncField(ids.pin, pin.value)
}

function onConfirm(value: string | number | null | undefined) {
  confirm.value = digitsOnly(value)
  syncField(ids.confirm, confirm.value)
}

function clearSecrets() {
  currentPassword.value = ''
  pin.value = ''
  confirm.value = ''
  if (typeof document === 'undefined') return
  for (const id of Object.values(ids)) {
    const el = document.getElementById(id) as HTMLInputElement | null
    if (el) el.value = ''
  }
}

async function openForm() {
  clearSecrets()
  passwordError.value = null
  formError.value = null
  savedNotice.value = false
  formOpen.value = true
  await nextTick()
  document.getElementById(ids.password)?.focus()
}

function cancel() {
  clearSecrets()
  formOpen.value = false
}

/** T4g (L18): an axios error keeps the serialized request (password + PIN) in `config.data`; drop it. */
function dropRequestBody(error: unknown) {
  if (!error || typeof error !== 'object') return
  const config = (error as { config?: { data?: unknown } }).config
  if (config && typeof config === 'object' && 'data' in config) config.data = undefined
}

async function save() {
  if (!canSave.value) return
  submitting.value = true
  passwordError.value = null
  formError.value = null
  const request = approvalPinApi.setPin({ currentPassword: currentPassword.value, pin: pin.value })
  clearSecrets()
  try {
    const saved = await request
    queryClient.setQueryData(queryKey.value, saved)
    formOpen.value = false
    savedNotice.value = true
  } catch (error) {
    const view = approvalPinErrorMessage(error)
    dropRequestBody(error)
    if (view.field === 'currentPassword') passwordError.value = view.message
    else formError.value = view.message
    await nextTick()
    document.getElementById(ids.password)?.focus()
  } finally {
    submitting.value = false
  }
}

onBeforeUnmount(clearSecrets)
</script>

<template>
  <section class="pf-group" :aria-labelledby="headingId" data-testid="profile-approval-pin">
    <div class="pf-group-head">
      <div class="grid gap-0.5">
        <h2 :id="headingId" class="pf-group-title">PIN de autorización</h2>
        <p class="pf-group-sub">
          Con él autorizas en el punto de venta {{ scopesText }}. Es tuyo: vale en todas tus sucursales y nadie
          más lo ve.
        </p>
      </div>
    </div>

    <div class="pf-surface space-y-4 px-5 py-4">
      <p v-if="query.isLoading.value" class="text-sm text-(--hf-muted)" role="status">Cargando…</p>
      <div v-else-if="query.isError.value" class="flex flex-wrap items-center gap-3">
        <p class="text-sm text-(--hf-danger)" role="alert">No se pudo cargar el estado de tu PIN.</p>
        <UButton type="button" variant="outline" color="neutral" label="Reintentar" @click="query.refetch()" />
      </div>

      <template v-else-if="status">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="grid gap-1">
            <p class="text-sm text-(--hf-ink)" data-testid="approval-pin-status">{{ statusText }}</p>
            <p
              v-if="lockedText"
              class="flex items-start gap-1.5 text-[13px] font-semibold text-(--hf-warning)"
              data-testid="approval-pin-locked"
            >
              <UIcon name="i-lucide-lock" class="mt-px size-3.5 shrink-0" aria-hidden="true" />{{ lockedText }}
            </p>
            <p v-if="savedNotice" class="text-[13px] text-(--hf-success)" role="status">PIN guardado.</p>
          </div>
          <UButton
            v-if="!formOpen"
            type="button"
            variant="outline"
            color="neutral"
            data-testid="approval-pin-open"
            :label="openLabel"
            @click="openForm"
          />
        </div>

        <form v-if="formOpen" class="grid gap-4 border-t border-(--hf-border) pt-4" data-testid="approval-pin-form" @submit.prevent="save">
          <UFormField label="Tu contraseña de acceso" :error="passwordError ?? undefined">
            <UInput
              :id="ids.password"
              v-model="currentPassword"
              data-testid="approval-pin-password"
              type="password"
              autocomplete="current-password"
              class="w-full sm:max-w-xs"
            />
          </UFormField>
          <div class="grid gap-4 sm:grid-cols-2">
            <UFormField :label="status.hasPin ? 'PIN nuevo' : 'PIN'" :error="pinHint ?? undefined">
              <UInput
                :id="ids.pin"
                :model-value="pin"
                data-testid="approval-pin-new"
                type="password"
                inputmode="numeric"
                pattern="[0-9]*"
                autocomplete="off"
                maxlength="6"
                placeholder="4 a 6 dígitos"
                class="w-full"
                @update:model-value="onPin"
              />
            </UFormField>
            <UFormField label="Repite el PIN" :error="confirmHint ?? undefined">
              <UInput
                :id="ids.confirm"
                :model-value="confirm"
                data-testid="approval-pin-confirm"
                type="password"
                inputmode="numeric"
                pattern="[0-9]*"
                autocomplete="off"
                maxlength="6"
                class="w-full"
                @update:model-value="onConfirm"
              />
            </UFormField>
          </div>
          <p v-if="formError" class="text-[13px] text-(--hf-danger)" role="alert">{{ formError }}</p>
          <div class="flex flex-wrap justify-end gap-2">
            <UButton type="button" variant="outline" color="neutral" label="Cancelar" @click="cancel" />
            <UButton
              type="submit"
              color="primary"
              label="Guardar PIN"
              data-testid="approval-pin-save"
              :loading="submitting"
              :disabled="!canSave"
            />
          </div>
        </form>
      </template>
    </div>
  </section>
</template>
