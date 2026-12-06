<script setup lang="ts">
import { reactive, shallowRef } from 'vue'
import type { FormSubmitEvent } from '@nuxt/ui'
import { passwordRecoveryApi } from '../api/passwordRecovery.api'
import { forgotPasswordSchema, type ForgotPasswordValues } from '../composables/usePasswordRecoveryForms'
import {
  FORGOT_PASSWORD_CONFIRMATION,
  describePasswordRecoveryError,
} from '../utils/passwordRecoveryErrors'
import '@/features/auth/styles/auth-visual.css'

// D23 (handoff 51 §2): the answer is the same whether or not the account exists.
const state = reactive<ForgotPasswordValues>({ email: '' })
const sending = shallowRef(false)
const sent = shallowRef(false)
const errorMessage = shallowRef<string | null>(null)

async function handleSubmit(event: FormSubmitEvent<ForgotPasswordValues>) {
  if (sending.value) return
  sending.value = true
  errorMessage.value = null
  try {
    await passwordRecoveryApi.requestReset(event.data.email)
    sent.value = true
    state.email = ''
  } catch (error: unknown) {
    errorMessage.value = describePasswordRecoveryError(error, 'forgot').message
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <div class="hf-auth-page">
    <div class="hf-auth-card">
      <img src="/hounfeLogos/primary.png" alt="HounFe" class="hf-auth-logo" />

      <div class="hf-auth-form">
        <div class="hf-auth-head space-y-1">
          <h2 class="hf-auth-title">Recuperar contrase&ntilde;a</h2>
          <p v-if="!sent" class="hf-auth-help">
            Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una nueva contrase&ntilde;a.
          </p>
        </div>

        <div v-if="sent" data-testid="forgot-confirmation" aria-live="polite">
          <UAlert
            color="success"
            variant="subtle"
            icon="i-lucide-mail-check"
            :title="FORGOT_PASSWORD_CONFIRMATION"
          />
        </div>

        <UForm
          v-else
          class="space-y-4"
          :schema="forgotPasswordSchema"
          :state="state"
          :validate-on="['input', 'change']"
          @submit="handleSubmit"
        >
          <UFormField label="Correo electrónico" name="email">
            <UInput
              id="forgot-email"
              v-model="state.email"
              type="email"
              autocomplete="username"
              placeholder="tu@correo.com"
              size="lg"
              class="w-full"
              :disabled="sending"
            />
          </UFormField>

          <div data-testid="forgot-feedback" class="hf-auth-feedback" aria-live="assertive">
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
            :loading="sending"
            :aria-busy="sending ? 'true' : undefined"
          >
            Enviar enlace
          </UButton>
        </UForm>

        <p class="hf-auth-help text-center">
          <RouterLink to="/login" class="hf-auth-link">Volver a iniciar sesi&oacute;n</RouterLink>
        </p>
      </div>
    </div>
  </div>
</template>
