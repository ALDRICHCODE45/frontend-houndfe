<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { computed, ref, watch } from 'vue'
import { refDebounced } from '@vueuse/core'
import type { AxiosError } from 'axios'
import {
  useMembershipForm,
  type CreateMembershipFormValues,
  type UpdateMembershipFormValues,
} from '../composables/useMembershipForm'
import type { MembershipTableRow } from '../interfaces/membership.types'
import { mapEligibleUsersError } from '../api/memberships.api'
import { useEligibleUsersQuery } from '../composables/useEligibleUsersQuery'
import { looksLikeFullEmail } from '../utils/member-search.utils'
import { useTenantRolesQuery } from '../composables/useTenantRolesQuery'
import '../../styles/tenants-visual.css'

declare const useToast: () => {
  add: (options: {
    title?: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

interface UserSelectOption {
  label: string
  value: string
  email: string
  avatar: {
    alt: string
  }
}

interface RoleSelectOption {
  label: string
  value: string
}

const props = withDefaults(
  defineProps<{
    mode: 'create' | 'edit'
    tenantId: string
    loading?: boolean
    membership?: MembershipTableRow | null
    /**
     * Handoff 51 §4e (L9): a non-super-admin finds a person only by the full email,
     * with no suggestions. Super admins keep the partial search.
     */
    fullEmailSearch?: boolean
  }>(),
  {
    loading: false,
    membership: null,
    fullEmailSearch: false,
  },
)

const open = defineModel<boolean>('open', { required: true })
const toast =
  typeof useToast === 'function'
    ? useToast()
    : (globalThis as unknown as { useToast?: () => ReturnType<typeof useToast> }).useToast?.() ?? {
        add: () => undefined,
      }

const emit = defineEmits<{
  create: [payload: CreateMembershipFormValues]
  edit: [payload: UpdateMembershipFormValues]
}>()

const { schema, createState, editState, resetForm, setValues } = useMembershipForm(props.mode)
const userSearchTerm = ref('')
const debouncedUserSearchTerm = refDebounced(userSearchTerm, 300)

const { users, isLoading: isLoadingUsers, isError: isEligibleUsersError, error: eligibleUsersError } =
  useEligibleUsersQuery(() => props.tenantId, debouncedUserSearchTerm, {
    fullEmailOnly: () => props.fullEmailSearch,
  })
const {
  roles,
  isLoading: isLoadingRoles,
  isError: isRolesError,
} = useTenantRolesQuery(() => props.tenantId)

const userOptions = computed<UserSelectOption[]>(() =>
  users.value.map((user) => ({
    value: user.id,
    label: user.name,
    email: user.email,
    avatar: {
      alt: user.name,
    },
  })),
)

/** Every role of the member (D6, handoff 51 §8); older rows carry only the first one. */
function currentRoles(membership: MembershipTableRow) {
  if (membership.roles?.length) return membership.roles
  return membership.roleId ? [{ id: membership.roleId, name: membership.roleName }] : []
}

const roleOptions = computed<RoleSelectOption[]>(() => {
  const fetched = roles.value.map((role) => ({
    value: role.id,
    label: role.name,
  }))

  // In edit mode, seed the options with every current role of the member so that
  // USelectMenu can resolve their labels immediately — even before
  // useTenantRolesQuery resolves, or if a role is no longer in the tenant's
  // role catalog. Prevents raw UUIDs from leaking into the trigger.
  if (props.mode === 'edit' && props.membership) {
    const missing = currentRoles(props.membership)
      .filter((role) => !fetched.some((opt) => opt.value === role.id))
      .map((role) => ({ value: role.id, label: role.name }))
    return [...missing, ...fetched]
  }

  return fetched
})

const isLoadingOptions = computed(() => isLoadingUsers.value || isLoadingRoles.value)
// New branches come with four roles (handoff 51 §5, ADMIN-SISTEMA-02). Only a branch whose
// roles were read and are truly empty gets the «no roles» notice; a failed read says so instead.
const noRolesMessage = computed(() => {
  if (props.mode !== 'create' || isLoadingRoles.value) return null
  if (isRolesError.value) {
    return 'No pudimos cargar los roles de esta sucursal. Cierra y vuelve a abrir el formulario.'
  }
  return roles.value.length === 0
    ? 'Esta sucursal todavía no tiene roles, así que aún no se le pueden agregar miembros. Entra a la sucursal y créalos en «Roles».'
    : null
})
const trimmedSearchTerm = computed(() => userSearchTerm.value.trim())
const isSingleCharSearch = computed(
  () => !props.fullEmailSearch && trimmedSearchTerm.value.length === 1,
)

const FULL_EMAIL_HINT = 'Escribe el correo completo; por seguridad no se muestran sugerencias.'
const isFullEmailTyped = computed(() => looksLikeFullEmail(trimmedSearchTerm.value))
const userFieldLabel = computed(() => (props.fullEmailSearch ? 'Correo completo del usuario' : 'Usuario'))
const userSearchInput = computed(() => ({
  placeholder: props.fullEmailSearch ? 'nombre@correo.com' : 'Escribe para buscar usuarios',
}))
const userEmptyMessage = computed(() => {
  if (props.fullEmailSearch) {
    return isFullEmailTyped.value ? 'No hay un usuario disponible con ese correo.' : FULL_EMAIL_HINT
  }
  return isSingleCharSearch.value
    ? 'Escribe al menos 2 caracteres para buscar usuarios'
    : 'No hay usuarios activos disponibles para agregar.'
})

function notifyEligibleUsersSearchError(error: AxiosError<{ message?: string; code?: string }> | null) {
  if (error?.response?.status !== 400) return

  const responseData = error.response.data
  const mappedMessage = mapEligibleUsersError(
    responseData?.code ?? responseData?.message ?? error.message ?? '',
  )
  toast.add({
    color: 'warning',
    description: mappedMessage,
  })
}

const title = computed(() => (props.mode === 'create' ? 'Agregar miembro' : 'Editar roles'))


const formId = computed(() =>
  props.mode === 'create' ? 'create-membership-form' : 'edit-membership-form',
)

const activeState = computed(() => (props.mode === 'create' ? createState : editState))

const selectedUserAvatar = computed(() => {
  const user = userOptions.value.find((u) => u.value === createState.userId)
  return user?.avatar
})

watch(isEligibleUsersError, (isError) => {
  if (!isError) return

  const axiosError = eligibleUsersError.value as AxiosError<{ message?: string; code?: string }> | null
  notifyEligibleUsersSearchError(axiosError)
}, { immediate: true })

watch(
  () => props.membership,
  (membership) => {
    if (props.mode === 'edit' && membership) {
      setValues({
        roleIds: currentRoles(membership).map((role) => role.id),
      })
    }
  },
  { immediate: true },
)

function handleClose() {
  resetForm()
  userSearchTerm.value = ''
  open.value = false
}

function onSubmit(
  event: FormSubmitEvent<CreateMembershipFormValues | UpdateMembershipFormValues>,
) {
  if (props.mode === 'create') {
    emit('create', event.data as CreateMembershipFormValues)
  } else {
    emit('edit', event.data as UpdateMembershipFormValues)
  }
}
</script>

<template>
  <USlideover
    v-model:open="open"
    :title="title"
    side="right"
    inset
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay tenants-form-portal' }"
    @after-leave="resetForm"
  >
    <template #body>
      <UForm
        :id="formId"
        :schema="schema"
        :state="activeState"
        class="space-y-4"
        @submit="onSubmit"
      >
        <template v-if="mode === 'create'">
          <UFormField :label="userFieldLabel" name="userId">
            <USelectMenu
              :ui="{ content: 'hf-theme hf-ui hf-form-overlay tenants-form-portal' }"
              v-model="createState.userId"
              :items="userOptions"
              value-key="value"
              label-key="label"
              description-key="email"
              placeholder="Selecciona un usuario"
              v-model:search-term="userSearchTerm"
              :search-input="userSearchInput"
              :ignore-filter="true"
              :loading="isLoadingUsers"
              :avatar="selectedUserAvatar"
              class="w-full"
              size="lg"
            >
              <template #empty>
                <span>{{ userEmptyMessage }}</span>
              </template>
            </USelectMenu>
          </UFormField>
          <p
            v-if="fullEmailSearch"
            class="text-sm text-muted"
            data-testid="member-email-hint"
          >
            {{ FULL_EMAIL_HINT }}
          </p>
        </template>

        <template v-else>
          <div class="space-y-2">
            <label class="block text-sm font-medium text-highlighted">Usuario</label>
            <div class="rounded-lg border border-default bg-elevated/30 p-3">
              <p class="font-medium text-highlighted">{{ membership?.userName }}</p>
              <p class="text-sm text-muted">{{ membership?.userEmail }}</p>
            </div>
          </div>
        </template>

        <UFormField label="Roles" name="roleIds">
          <USelectMenu
            :ui="{ content: 'hf-theme hf-ui hf-form-overlay tenants-form-portal' }"
            v-model="activeState.roleIds"
            :items="roleOptions"
            multiple
            value-key="value"
            label-key="label"
            placeholder="Selecciona uno o más roles"
            class="w-full"
            size="lg"
          />
        </UFormField>

        <p v-if="noRolesMessage" class="text-sm text-muted" role="status" data-testid="no-roles-message">
          {{ noRolesMessage }}
        </p>

        <p
          v-if="
            mode === 'create' &&
            !fullEmailSearch &&
            !isLoadingOptions &&
            userOptions.length === 0 &&
            !isSingleCharSearch
          "
          class="text-sm text-muted"
        >
          No hay usuarios activos disponibles para agregar.
        </p>
      </UForm>
    </template>

    <template #footer>
      <div class="flex justify-end gap-3">
        <UButton label="Cancelar" color="neutral" variant="outline" @click="handleClose" />
        <UButton
          :label="mode === 'create' ? 'Agregar miembro' : 'Guardar cambios'"
          :loading="loading"
          type="submit"
          :form="formId"
        />
      </div>
    </template>
  </USlideover>
</template>
