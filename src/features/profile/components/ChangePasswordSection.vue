<script setup lang="ts">
/**
 * ChangePasswordSection — «Contraseña» in Mi perfil (D23, AUTH-RRHH-15, backend handoff 51 §1).
 *
 * Any signed-in person changes their own password: current + new + confirmation (the confirmation
 * check is frontend-only; the backend rule is at least 8 characters). The answer carries fresh tokens
 * for the same session and revokes the previous refresh tokens, so the new pair is stored through the
 * auth store at once and the permissions of this same session are kept while they reload.
 *
 * Security: the three secrets live only in local refs, are cleared when the request starts (and on
 * cancel/unmount), are sent with a plain call (no mutation cache) and an axios error drops the
 * serialized body. Nothing is logged.
 */
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { passwordApi } from '../api/password.api'
import { MIN_PASSWORD_LENGTH, changePasswordErrorMessage } from '../utils/changePassword'

const auth = useAuthStore()
const uid = useId()
const headingId = `${uid}-heading`
const ids = { current: `${uid}-current`, next: `${uid}-new`, confirm: `${uid}-confirm` }

const formOpen = ref(false)
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const submitting = ref(false)
const attempted = ref(false)
const currentError = ref<string | null>(null)
const serverNewError = ref<string | null>(null)
const formError = ref<string | null>(null)
const savedNotice = ref(false)

// A server message about the new password goes away as soon as it is edited.
watch(newPassword, () => {
  serverNewError.value = null
})

const newPasswordRule = `La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`

const newError = computed(() => {
  if (serverNewError.value) return serverNewError.value
  if (!attempted.value && newPassword.value.length === 0) return null
  if (newPassword.value.length < MIN_PASSWORD_LENGTH && (attempted.value || newPassword.value.length > 0)) {
    return newPasswordRule
  }
  if (currentPassword.value.length > 0 && newPassword.value === currentPassword.value) {
    return 'La nueva contraseña debe ser distinta de la actual.'
  }
  return null
})
const confirmError = computed(() => {
  if (!attempted.value && confirmPassword.value.length === 0) return null
  return confirmPassword.value !== newPassword.value ? 'Las contraseñas no coinciden.' : null
})
const currentRequired = computed(() =>
  attempted.value && currentPassword.value.length === 0 ? 'Escribe tu contraseña actual.' : null,
)

function clearSecrets() {
  currentPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
  if (typeof document === 'undefined') return
  for (const id of Object.values(ids)) {
    const el = document.getElementById(id) as HTMLInputElement | null
    if (el) el.value = ''
  }
}

function resetMessages() {
  attempted.value = false
  currentError.value = null
  serverNewError.value = null
  formError.value = null
}

async function openForm() {
  clearSecrets()
  resetMessages()
  savedNotice.value = false
  formOpen.value = true
  await nextTick()
  document.getElementById(ids.current)?.focus()
}

function cancel() {
  clearSecrets()
  resetMessages()
  formOpen.value = false
}

/** An axios error keeps the serialized request (both passwords) in `config.data`; drop it. */
function dropRequestBody(error: unknown) {
  if (!error || typeof error !== 'object') return
  const config = (error as { config?: { data?: unknown } }).config
  if (config && typeof config === 'object' && 'data' in config) config.data = undefined
}

async function save() {
  attempted.value = true
  currentError.value = null
  serverNewError.value = null
  formError.value = null
  if (currentRequired.value || newError.value || confirmError.value) return

  submitting.value = true
  const request = passwordApi.changePassword({
    currentPassword: currentPassword.value,
    newPassword: newPassword.value,
  })
  clearSecrets()
  attempted.value = false
  try {
    const tokens = await request
    // Same session, same sucursal: keep the permissions while they reload with the new token.
    const permissionCodes = [...auth.permissionCodes]
    auth.setSessionFromTokens(tokens.accessToken, tokens.refreshToken)
    if (permissionCodes.length > 0) auth.setPermissionCodes(permissionCodes)
    void auth.fetchPermissions().catch(() => undefined)
    formOpen.value = false
    savedNotice.value = true
  } catch (error) {
    dropRequestBody(error)
    const view = changePasswordErrorMessage(error)
    if (view.field === 'currentPassword') currentError.value = view.message
    else if (view.field === 'newPassword') serverNewError.value = view.message
    else formError.value = view.message
    await nextTick()
    document.getElementById(ids.current)?.focus()
  } finally {
    submitting.value = false
  }
}

onBeforeUnmount(clearSecrets)
</script>

<template>
  <section class="pf-group" :aria-labelledby="headingId" data-testid="profile-change-password">
    <div class="pf-group-head">
      <div class="grid gap-0.5">
        <h2 :id="headingId" class="pf-group-title">Contraseña</h2>
        <p class="pf-group-sub">La que usas para entrar al sistema. Al cambiarla, tus otras sesiones se cierran.</p>
      </div>
    </div>

    <div class="pf-surface space-y-4 px-4 py-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p v-if="savedNotice" class="text-[13px] text-(--hf-success)" role="status" data-testid="change-password-saved">
          Tu contraseña se cambió.
        </p>
        <p v-else class="text-sm text-(--hf-muted)">Mínimo {{ MIN_PASSWORD_LENGTH }} caracteres.</p>
        <UButton
          v-if="!formOpen"
          type="button"
          variant="outline"
          color="neutral"
          label="Cambiar contraseña"
          data-testid="change-password-open"
          @click="openForm"
        />
      </div>

      <form
        v-if="formOpen"
        class="grid gap-4 border-t border-(--hf-border) pt-4"
        data-testid="change-password-form"
        novalidate
        @submit.prevent="save"
      >
        <UFormField label="Contraseña actual" :error="(currentError ?? currentRequired) ?? undefined">
          <UInput
            :id="ids.current"
            v-model="currentPassword"
            data-testid="change-password-current"
            type="password"
            autocomplete="current-password"
            class="w-full sm:max-w-xs"
          />
          <template v-if="currentError" #error>
            <span data-testid="change-password-current-error">{{ currentError }}</span>
          </template>
        </UFormField>
        <div class="grid gap-4 sm:grid-cols-2">
          <UFormField label="Nueva contraseña" :error="newError ?? undefined">
            <UInput
              :id="ids.next"
              v-model="newPassword"
              data-testid="change-password-new"
              type="password"
              autocomplete="new-password"
              class="w-full"
            />
          </UFormField>
          <UFormField label="Confirma la nueva contraseña" :error="confirmError ?? undefined">
            <UInput
              :id="ids.confirm"
              v-model="confirmPassword"
              data-testid="change-password-confirm"
              type="password"
              autocomplete="new-password"
              class="w-full"
            />
          </UFormField>
        </div>
        <p v-if="formError" class="text-[13px] text-(--hf-danger)" role="alert" data-testid="change-password-error">
          {{ formError }}
        </p>
        <div class="flex flex-wrap justify-end gap-2">
          <UButton type="button" variant="outline" color="neutral" label="Cancelar" @click="cancel" />
          <UButton
            type="submit"
            color="primary"
            label="Guardar contraseña"
            data-testid="change-password-save"
            :loading="submitting"
            :disabled="submitting"
          />
        </div>
      </form>
    </div>
  </section>
</template>
