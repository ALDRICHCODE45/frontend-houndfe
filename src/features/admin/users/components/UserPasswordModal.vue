<script setup lang="ts">
/**
 * ADMIN-SISTEMA-03 (handoff 51 §4b): an admin sets a new password for a user.
 * The rule is the backend one (at least 8 characters, same as «Crear usuario»); the
 * confirmation is frontend-only. The typed values live only in this dialog and are
 * cleared whenever it opens or closes.
 */
import { reactive, shallowRef, watch } from 'vue'
import type { FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'
import '../styles/users-visual.css'

withDefaults(
  defineProps<{
    userName: string
    loading?: boolean
    errorMessage?: string
  }>(),
  { loading: false, errorMessage: '' },
)

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{ submit: [password: string] }>()

const schema = z
  .object({
    password: z
      .string({ required_error: 'Escribe la nueva contraseña' })
      .min(1, 'Escribe la nueva contraseña')
      .min(8, 'La contraseña debe tener al menos 8 caracteres'),
    confirmPassword: z
      .string({ required_error: 'Repite la nueva contraseña' })
      .min(1, 'Repite la nueva contraseña'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  })

type PasswordValues = z.infer<typeof schema>

const state = reactive<PasswordValues>({ password: '', confirmPassword: '' })
const showPassword = shallowRef(false)

function clear() {
  state.password = ''
  state.confirmPassword = ''
  showPassword.value = false
}

watch(open, clear)

function handleSubmit(event: FormSubmitEvent<PasswordValues>) {
  emit('submit', event.data.password)
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Cambiar contraseña"
    :dismissible="!loading"
    :close="!loading"
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay users-form-portal' }"
  >
    <template #body>
      <p class="mb-4 text-sm text-muted">
        Se cerrarán las sesiones abiertas de {{ userName }}. Tendrá que entrar con la nueva contraseña.
      </p>
      <div v-if="errorMessage" role="alert" class="mb-4 text-error">
        <p>{{ errorMessage }}</p>
      </div>
      <UForm
        id="user-password-form"
        :schema="schema"
        :state="state"
        :disabled="loading"
        :validate-on="['input', 'change']"
        class="space-y-4"
        @submit="handleSubmit"
      >
        <UFormField label="Nueva contraseña" name="password">
          <UInput
            id="user-new-password"
            v-model="state.password"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="new-password"
            class="w-full"
            size="lg"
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
            id="user-confirm-password"
            v-model="state.confirmPassword"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="new-password"
            class="w-full"
            size="lg"
          />
        </UFormField>
      </UForm>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <UButton label="Cancelar" color="neutral" variant="outline" :disabled="loading" @click="open = false" />
        <UButton
          label="Cambiar contraseña"
          type="submit"
          form="user-password-form"
          :loading="loading"
          :disabled="loading"
        />
      </div>
    </template>
  </UModal>
</template>
