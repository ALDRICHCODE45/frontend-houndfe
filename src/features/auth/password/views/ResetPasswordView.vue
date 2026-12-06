<script setup lang="ts">
import { onBeforeUnmount, reactive, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import type { FormSubmitEvent } from '@nuxt/ui'
import { passwordRecoveryApi } from '../api/passwordRecovery.api'
import { resetPasswordSchema, type ResetPasswordValues } from '../composables/usePasswordRecoveryForms'
import {
  PASSWORD_RESET_NOTICE_QUERY,
  RESET_LINK_INVALID,
  describePasswordRecoveryError,
} from '../utils/passwordRecoveryErrors'
import { takeResetToken } from '../utils/resetToken'
import '@/features/auth/styles/auth-visual.css'

// D23 (handoff 51 §3). The router already removed the token from the address bar; it is
// held in this closure only (not reactive state) and dropped as soon as it is spent.
let token = takeResetToken()

const router = useRouter()
const state = reactive<ResetPasswordValues>({ newPassword: '', confirmPassword: '' })
const showPassword = shallowRef(false)
const saving = shallowRef(false)
const linkInvalid = shallowRef(token === null)
const errorMessage = shallowRef<string | null>(null)

function clearPasswords() {
  state.newPassword = ''
  state.confirmPassword = ''
}

onBeforeUnmount(() => {
  token = null
  clearPasswords()
})

async function handleSubmit(event: FormSubmitEvent<ResetPasswordValues>) {
  if (saving.value || token === null) return
  saving.value = true
  errorMessage.value = null
  try {
    await passwordRecoveryApi.reset({ token, newPassword: event.data.newPassword })
    token = null
    clearPasswords()
    await router.replace({ name: 'login', query: { notice: PASSWORD_RESET_NOTICE_QUERY } })
  } catch (error: unknown) {
    const failure = describePasswordRecoveryError(error, 'reset')
    if (failure.kind === 'token-invalid') {
      token = null
      clearPasswords()
      linkInvalid.value = true
      return
    }
    errorMessage.value = failure.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="hf-auth-page">
    <div class="hf-auth-card">
      <img src="/hounfeLogos/primary.png" alt="HounFe" class="hf-auth-logo" />

      <div class="hf-auth-form">
        <div class="hf-auth-head space-y-1">
          <h2 class="hf-auth-title">Elige una nueva contrase&ntilde;a</h2>
          <p v-if="!linkInvalid" class="hf-auth-help">
            Usa al menos 8 caracteres. Al guardarla se cerrarán tus sesiones abiertas.
          </p>
        </div>

        <template v-if="linkInvalid">
          <div data-testid="reset-invalid-link" aria-live="assertive">
            <UAlert color="error" variant="subtle" icon="i-lucide-link-2-off" :title="RESET_LINK_INVALID" />
          </div>
          <p class="hf-auth-help text-center">
            <RouterLink to="/forgot-password" class="hf-auth-link">¿Olvidaste tu contraseña?</RouterLink>
          </p>
        </template>

        <UForm
          v-else
          class="space-y-4"
          :schema="resetPasswordSchema"
          :state="state"
          :validate-on="['input', 'change']"
          @submit="handleSubmit"
        >
          <UFormField label="Nueva contraseña" name="newPassword">
            <UInput
              id="reset-new-password"
              v-model="state.newPassword"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="new-password"
              size="lg"
              class="w-full"
              :disabled="saving"
            >
              <template #trailing>
                <UButton
                  :icon="showPassword ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                  :aria-label="showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  @click="showPassword = !showPassword"
                />
              </template>
            </UInput>
          </UFormField>

          <UFormField label="Repite la nueva contraseña" name="confirmPassword">
            <UInput
              id="reset-confirm-password"
              v-model="state.confirmPassword"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="new-password"
              size="lg"
              class="w-full"
              :disabled="saving"
            />
          </UFormField>

          <div data-testid="reset-feedback" class="hf-auth-feedback" aria-live="assertive">
            <UAlert
              v-if="errorMessage"
              color="error"
              variant="subtle"
              icon="i-lucide-triangle-alert"
              :title="errorMessage"
            />
          </div>

          <UButton
            type="submit"
            size="lg"
            block
            class="hf-primary-control mt-2"
            :loading="saving"
            :aria-busy="saving ? 'true' : undefined"
          >
            Guardar contraseña
          </UButton>
        </UForm>

        <p v-if="!linkInvalid" class="hf-auth-help text-center">
          <RouterLink to="/login" class="hf-auth-link">Volver a iniciar sesi&oacute;n</RouterLink>
        </p>
      </div>
    </div>
  </div>
</template>
