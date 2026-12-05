<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { computed, ref, watch } from 'vue'
import {
  useUserForm,
  sameRoleIds,
  type CreateUserFormValues,
  type EditUserFormValues,
} from '../composables/useUserForm'
import { useAdminRolesQuery } from '../composables/useAdminRolesQuery'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import type { UserTableRow } from '../interfaces/user.types'
import type { UserWithRolesResponse } from '../../shared/interfaces/rbac.types'
import '../styles/users-visual.css'

const UNGRANTABLE_ROLES_HINT =
  'Los roles con permisos que tú no tienes aparecen desactivados: no puedes otorgar permisos que tú no tienes.'

const props = withDefaults(
  defineProps<{
    mode: 'create' | 'edit'
    loading?: boolean
    user?: UserTableRow | null
    detail?: UserWithRolesResponse | null
    detailLoading?: boolean
    errorMessage?: string
    /** ADMIN-SISTEMA-01: server error for the create email (409 EMAIL_ALREADY_EXISTS). */
    emailError?: string
    session?: number
    /** Handoff 51 §4e: why this account cannot be changed by you (strict rank). */
    lockedReason?: string
  }>(),
  {
    loading: false,
    user: null,
    detail: null,
    detailLoading: false,
    errorMessage: '',
    emailError: '',
    session: 0,
    lockedReason: '',
  },
)

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  create: [payload: CreateUserFormValues]
  edit: [payload: EditUserFormValues, session: number]
  retry: []
}>()

const { schema, createState, editState, resetForm } = useUserForm(props.mode)

const authStore = useAuthStore()
const canReadRoles = computed(() => authStore.userCan('read', 'Role'))

const {
  roleOptions,
  isLoading: isLoadingRoles,
  isError: isRolesError,
} = useAdminRolesQuery(() => authStore.currentTenantId)

// The server email error belongs to the address it was raised for; editing it clears it.
const erroredEmail = ref<string | null>(null)
watch(
  () => props.emailError,
  (error) => {
    erroredEmail.value = error ? createState.email : null
  },
  { immediate: true },
)
const visibleEmailError = computed(() =>
  props.emailError && erroredEmail.value === createState.email ? props.emailError : undefined,
)

const title = computed(() => (props.mode === 'create' ? 'Crear usuario' : 'Editar usuario'))

// Handoff 51 §4e: on your own account the admin route refuses email and password
// changes, so the email is shown read-only and the password lives in «Mi perfil».
const isSelf = computed(
  () => props.mode === 'edit' && !!props.user?.id && authStore.user?.id === props.user.id,
)
const locked = computed(() => props.mode === 'edit' && !!props.lockedReason)
/** Roles carrying a permission you lack are disabled in the picker (403 INSUFFICIENT_RANK). */
const hasUngrantableRoles = computed(() => roleOptions.value.some((option) => option.disabled))


const formId = computed(() => (props.mode === 'create' ? 'create-user-form' : 'edit-user-form'))

// The roles field exists only for identities that can change roles; everyone
// else sees the current roles as a read-only line.
const showRolesField = computed(
  () => canReadRoles.value && authStore.userCan('update', 'TenantMembership'),
)
// The form gives way to a skeleton while the detail loads and to the error state
// when it could not be loaded.
const showDetailPlaceholder = computed(
  () => props.mode === 'edit' && (props.detailLoading || (!!props.errorMessage && !props.detail)),
)

const initialDetail = ref<UserWithRolesResponse | null>(null)
const selectedRoleIds = ref<string[]>([])
const canUpdateUser = computed(() => authStore.userCan('update', 'User'))
const editReady = computed(
  () =>
    open.value &&
    canUpdateUser.value &&
    !!initialDetail.value &&
    props.detail?.user.id === props.user?.id,
)
const canEditRoles = computed(
  () =>
    editReady.value &&
    canReadRoles.value &&
    authStore.userCan('update', 'TenantMembership') &&
    !!authStore.currentTenantId &&
    !isLoadingRoles.value &&
    !isRolesError.value &&
    roleOptions.value.length > 0 &&
    (initialDetail.value?.roles ?? []).every((role) =>
      roleOptions.value.some((option) => option.value === role.id),
    ),
)
// Unavailable role editing must not make profile validation depend on a stale draft.
const activeState = computed(() =>
  props.mode === 'create'
    ? createState
    : {
        ...editState,
        roleIds: canEditRoles.value ? editState.roleIds : undefined,
      },
)

function resetEditor() {
  resetForm()
  initialDetail.value = null
  selectedRoleIds.value = []
}
watch(
  [open, () => props.user?.id, () => props.session, () => authStore.currentTenantId],
  resetEditor,
  { flush: 'sync' },
)
watch(
  () => props.detail,
  (detail) => {
    if (
      props.mode !== 'edit' ||
      !open.value ||
      initialDetail.value ||
      !detail ||
      detail.user.id !== props.user?.id
    )
      return
    // Keep the original baseline and dirty fields when a background refetch completes.
    initialDetail.value = {
      user: { ...detail.user },
      roles: detail.roles.map((role) => ({ ...role })),
    }
    editState.name = detail.user.name
    editState.email = detail.user.email
    selectedRoleIds.value = detail.roles.map((role) => role.id)
  },
  { immediate: true },
)

function updateRoles(ids: string[]) {
  if (!canEditRoles.value) return
  selectedRoleIds.value = [...ids]
  const originalIds = initialDetail.value?.roles.map((role) => role.id) ?? []
  editState.roleIds = sameRoleIds(ids, originalIds) ? undefined : [...ids]
}

function handleClose() {
  resetEditor()
  open.value = false
}

function onSubmit(event: FormSubmitEvent<CreateUserFormValues | EditUserFormValues>) {
  if (props.mode === 'create') {
    emit('create', event.data as CreateUserFormValues)
    return
  }
  if (!editReady.value || props.loading || locked.value) return
  const result = schema.safeParse(activeState.value)
  if (!result.success) return
  const payload: EditUserFormValues = { name: editState.name }
  if (!isSelf.value && editState.email !== initialDetail.value?.user.email) {
    payload.email = editState.email?.trim()
  }
  if (canEditRoles.value && editState.roleIds) {
    if (!editState.roleIds.every((id) => roleOptions.value.some((option) => option.value === id)))
      return
    payload.roleIds = [...editState.roleIds]
  }
  emit('edit', payload, props.session)
}
</script>

<template>
  <USlideover
    v-model:open="open"
    :title="title"
    side="right"
    inset
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay users-form-portal' }"
  >
    <template #body>
      <div
        v-if="mode === 'edit' && detailLoading"
        role="status"
        aria-busy="true"
        class="space-y-4"
        data-testid="user-detail-skeleton"
      >
        <span class="sr-only">Cargando usuario…</span>
        <USkeleton v-for="field in 3" :key="field" class="h-10 w-full" />
      </div>
      <EmptyState
        v-else-if="mode === 'edit' && errorMessage && !detail"
        data-testid="user-detail-error"
        kind="error"
        title="No se pudo cargar el usuario"
        :description="errorMessage"
        action-label="Reintentar"
        @action="emit('retry')"
      />
      <div v-else-if="errorMessage" role="alert" class="mb-4 text-error">
        <p>{{ errorMessage }}</p>
      </div>
      <p
        v-if="locked && !showDetailPlaceholder"
        role="status"
        class="mb-4 text-sm text-muted"
        data-testid="user-rank-locked"
      >{{ lockedReason }}</p>
      <UForm
        v-show="!showDetailPlaceholder"
        :id="formId"
        :schema="schema"
        :state="activeState"
        :disabled="loading || (mode === 'edit' && (!editReady || locked))"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField label="Nombre" name="name">
          <UInput
            :model-value="activeState.name"
            @update:model-value="
              mode === 'create' ? (createState.name = $event) : (editState.name = $event)
            "
            class="w-full"
            size="lg"
            placeholder="Ej: Rodrigo"
          />
        </UFormField>

        <template v-if="mode === 'edit'">
          <div v-if="isSelf" class="space-y-1 text-sm" data-testid="user-self-account">
            <p>
              <span class="text-muted">Correo electrónico:</span>
              {{ initialDetail?.user.email ?? user?.email }}
            </p>
            <p class="text-muted">
              Tu correo solo lo cambia un administrador general. Tu contraseña se cambia en
              <RouterLink to="/perfil" class="underline">Mi perfil → Cambiar contraseña</RouterLink>.
            </p>
          </div>
          <UFormField v-else label="Correo electrónico" name="email">
            <UInput v-model="editState.email" type="email" class="w-full" size="lg" />
          </UFormField>
          <UFormField
            v-if="showRolesField"
            label="Roles"
            name="roleIds"
            :help="hasUngrantableRoles ? UNGRANTABLE_ROLES_HINT : undefined"
          >
            <USelectMenu
              :ui="{ content: 'hf-theme hf-ui hf-form-overlay users-form-portal' }"
              :model-value="selectedRoleIds"
              :items="roleOptions"
              multiple
              value-key="value"
              label-key="label"
              placeholder="Selecciona roles"
              :loading="isLoadingRoles"
              :disabled="!canEditRoles || loading"
              class="w-full"
              size="lg"
              @update:model-value="updateRoles"
            />
          </UFormField>
          <p v-if="initialDetail && !showRolesField" class="text-sm text-muted">
            Roles actuales:
            {{ initialDetail.roles.map((role) => role.name).join(', ') || 'Sin roles' }}
          </p>
          <p v-if="editReady && !canEditRoles" class="text-sm text-muted">
            No se pueden editar los roles ahora. Los cambios de perfil conservarán los roles
            actuales.
          </p>
        </template>

        <template v-if="mode === 'create'">
          <UFormField label="Correo electrónico" name="email" :error="visibleEmailError">
            <UInput
              v-model="createState.email"
              class="w-full"
              size="lg"
              type="email"
              placeholder="rodrigo@empresa.com"
            />
          </UFormField>

          <UFormField label="Contraseña" name="password">
            <UInput
              v-model="createState.password"
              class="w-full"
              size="lg"
              type="password"
              placeholder="********"
            />
          </UFormField>

          <!-- Creation takes one role; «Editar» adds more (ROLES-16). -->
          <UFormField
            label="Rol"
            name="roleId"
            :help="
              hasUngrantableRoles
                ? `${UNGRANTABLE_ROLES_HINT} Después de crear el usuario puedes darle más roles desde «Editar».`
                : 'Después de crear el usuario puedes darle más roles desde «Editar».'
            "
          >
            <USelectMenu
              :ui="{ content: 'hf-theme hf-ui hf-form-overlay users-form-portal' }"
              v-model="createState.roleId"
              :items="roleOptions"
              value-key="value"
              label-key="label"
              placeholder="Selecciona un rol"
              :loading="isLoadingRoles"
              :disabled="!canReadRoles || isRolesError"
              class="w-full"
              size="lg"
            >
              <template #empty>
                <span v-if="!canReadRoles">No tienes permisos para listar roles.</span>
                <span v-else-if="isRolesError">No pudimos cargar los roles.</span>
                <span v-else>No hay roles disponibles.</span>
              </template>
            </USelectMenu>
          </UFormField>
        </template>
      </UForm>
    </template>

    <template #footer>
      <div class="flex justify-end gap-3">
        <UButton label="Cancelar" color="neutral" variant="outline" @click="handleClose" />
        <UButton
          :label="mode === 'create' ? 'Crear usuario' : 'Guardar cambios'"
          :loading="loading"
          :disabled="loading || (mode === 'edit' && (!editReady || locked))"
          type="submit"
          :form="formId"
        />
      </div>
    </template>
  </USlideover>
</template>
