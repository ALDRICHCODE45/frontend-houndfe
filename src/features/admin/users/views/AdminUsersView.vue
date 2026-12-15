<script setup lang="ts">
import { computed, ref, unref, watch, onScopeDispose } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { AppDataTable, SortableHeader } from '@/core/shared/components/DataTable'
import ConfirmModal from '@/core/shared/components/ConfirmModal.vue'
import EntityAvatar from '@/core/shared/components/EntityAvatar.vue'
import RowActionsMenu, { type RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useServerTable } from '@/core/shared/composables/useServerTable'
import { adminUserQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { usersApi } from '../api/users.api'
import { useUserColumns } from '../composables/useUserColumns'
import type { CreateUserRequest, UserTableRow, UpdateUserRequest } from '../interfaces/user.types'
import type { UserWithRolesResponse } from '../../shared/interfaces/rbac.types'
import { editUserSchema, sameRoleIds } from '../composables/useUserForm'
import UserUpsertSlideover from '../components/UserUpsertSlideover.vue'
import UserPasswordModal from '../components/UserPasswordModal.vue'
import AdminMobileCard from '../../shared/components/AdminMobileCard.vue'
import { noMatchTitleFor } from '../../shared/utils/list-state.utils'
import SellerSalesReportDrawer from '../seller-report/components/SellerSalesReportDrawer.vue'
import StaffMovePanel, { type StaffMoveDone } from '../move/components/StaffMovePanel.vue'
import StaffMoveTrail from '../move/components/StaffMoveTrail.vue'
import MovedUsersList from '../move/components/MovedUsersList.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { shortBranch } from '../move/utils/staffMove.utils'
import { branchCreateError, branchShort } from '../utils/userCreateBranches.utils'
import { CREATE_EMAIL_TAKEN, isEmailTaken, userSaveError } from '../utils/user-feedback.utils'
import { useAdminRolesQuery } from '../composables/useAdminRolesQuery'
import {
  RANK_LOCKED,
  canManageAccount,
  readActorPermissions,
} from '../../shared/utils/rank.utils'
import '../styles/users-visual.css'

// Nuxt UI auto-imports `useToast`.
declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}
const toast = useToast()

const queryClient = useQueryClient()
const authStore = useAuthStore()
const tenantId = computed(() => authStore.currentTenantId)
const { columns } = useUserColumns()

const {
  pagination,
  sorting,
  globalFilter,
  columnPinning,
  columnVisibility,
  columnOrder,
  columnSizing,
  density,
  resetLayout,
  data,
  totalCount,
  pageCount,
  isLoading,
  isFetching,
  isError,
  refresh,
  pageSizeOptions,
  showingFrom,
  showingTo,
} = useServerTable<UserTableRow>({
  queryKey: () => adminUserQueryKeys.paginated(tenantId.value),
  queryFn: (params) => usersApi.getPaginated(params),
  defaultPageSize: 10,
  persistKey: 'admin-users',
  defaultSorting: [{ id: 'name', desc: false }],
})

const usersErrorMessage = 'No se pudieron cargar los usuarios'

const isCreateOpen = ref(false)
const isEditOpen = ref(false)
const selectedUser = ref<UserTableRow | null>(null)
const editSession = ref(0)
/** Seller sales report drawer: the selected row and its mount fence. */
const isReportOpen = ref(false)
const reportSeller = ref<UserTableRow | null>(null)
/** Tenant the open report belongs to: a tenant switch must not keep it on screen. */
const reportTenantId = ref<string | null>(null)
const reportSession = ref(0)
const editDetail = ref<UserWithRolesResponse | null>(null)
const detailLoading = ref(false)
const editError = ref('')
/** A failed create keeps the panel open and says why (ADMIN-SISTEMA-01). */
const createError = ref('')
/** 409 EMAIL_ALREADY_EXISTS: shown on the email field, the typed values stay. */
const createEmailError = ref('')
/** S8 (doc 80 §5.2): a refusal of one branch, shown on its row; nothing was created anywhere. */
const createBranchErrors = ref<Record<string, string>>({})
/** «Cambiar contraseña…» (ADMIN-SISTEMA-03): the user it is for and its error. */
const passwordTarget = ref<UserTableRow | null>(null)
const isPasswordOpen = ref(false)
const passwordError = ref('')
const saveNotice = ref('')
let disposed = false
onScopeDispose(() => {
  disposed = true
  editSession.value++
})

function editErrorMessage(error: unknown) {
  // Server codes and English texts become Spanish (ADMIN-SISTEMA-05); local
  // guard errors (thrown before the request) keep their own Spanish text.
  const local = error instanceof Error && !('response' in error) ? error.message : ''
  return local || userSaveError(error, 'No se pudo guardar el usuario.')
}

function isCurrentEdit(session: number) {
  return !disposed && isEditOpen.value && editSession.value === session
}

async function loadEditDetail() {
  const userId = selectedUser.value?.id
  const tenant = tenantId.value
  const session = editSession.value
  if (!userId || !tenant || !isEditOpen.value || !canUpdateUser.value || detailLoading.value) return
  detailLoading.value = true
  editError.value = ''
  try {
    const detail = await usersApi.getById(userId)
    if (!isCurrentEdit(session)) return
    if (detail.user.id !== userId) throw new Error('El usuario recibido no coincide.')
    editDetail.value = detail
    queryClient.setQueryData(adminUserQueryKeys.detail(tenant, userId), detail)
  } catch (error) {
    if (isCurrentEdit(session)) editError.value = editErrorMessage(error)
  } finally {
    if (isCurrentEdit(session)) detailLoading.value = false
  }
}
type ConfirmColor = 'primary' | 'error'
const confirmState = ref({
  open: false,
  title: '',
  description: '',
  confirmLabel: '',
  confirmColor: 'error' as ConfirmColor,
  onConfirm: () => {},
})

function openConfirm(
  options: { title: string; description: string; confirmLabel: string; confirmColor: ConfirmColor },
  onConfirm: () => void,
) {
  confirmState.value = { open: true, ...options, onConfirm }
}

function handleConfirm() {
  confirmState.value.onConfirm()
  confirmState.value.open = false
}

// The server is authoritative (handoff 51 §4): a known email answers 409 and writes
// nothing, so a 201 is always a new user.
// A plain awaited call, not useMutation: the initial password would otherwise stay in
// TanStack's cache (variables and an AxiosError's config.data) — security re-verification.
const createPending = ref(false)

function createdWhere(values: CreateUserRequest): string {
  if (!('memberships' in values) || values.memberships.length < 2) return values.email
  const names = values.memberships.map(
    (membership) => branchShort(createOptions.value?.find((branch) => branch.tenantId === membership.tenantId)?.name),
  )
  return `${values.email} · en ${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

async function createUser(values: CreateUserRequest) {
  createPending.value = true
  try {
    await usersApi.create(values)
    createError.value = ''
    createEmailError.value = ''
    createBranchErrors.value = {}
    isCreateOpen.value = false
    toast.add({ title: 'Usuario creado', description: createdWhere(values), color: 'success' })
    await queryClient.invalidateQueries({ queryKey: adminUserQueryKeys.paginated(tenantId.value) })
  } catch (error) {
    const branchError = 'memberships' in values ? branchCreateError(error, createOptions.value ?? []) : null
    if (isEmailTaken(error)) {
      createEmailError.value = CREATE_EMAIL_TAKEN
    } else if (branchError) {
      createBranchErrors.value = { [branchError.tenantId]: branchError.text }
      const where = branchShort(createOptions.value?.find((branch) => branch.tenantId === branchError.tenantId)?.name)
      createError.value = `No se creó a ${values.name} en ninguna sucursal. Corrige ${where} y vuelve a crear.`
    } else {
      createError.value = userSaveError(error, 'No se pudo crear el usuario.')
    }
  } finally {
    createPending.value = false
  }
}

function openCreate() {
  createError.value = ''
  createEmailError.value = ''
  createBranchErrors.value = {}
  isCreateOpen.value = true
}

function submitCreate(values: CreateUserRequest) {
  if (createPending.value) return
  createError.value = ''
  createEmailError.value = ''
  createBranchErrors.value = {}
  void createUser(values)
}

type EditSubmission = {
  userId: string
  tenant: string
  session: number
  data: UpdateUserRequest
}

const editMutation = useMutation({
  mutationFn: (submission: EditSubmission) => {
    if (
      !isCurrentEdit(submission.session) ||
      tenantId.value !== submission.tenant ||
      !canUpdateUser.value ||
      (submission.data.roleIds && !authStore.userCan('update', 'TenantMembership'))
    ) {
      throw new Error('El contexto o los permisos cambiaron. Vuelve a abrir el usuario.')
    }
    return usersApi.update(submission.userId, submission.data)
  },
  onSuccess: async (_result, submission) => {
    const current = isCurrentEdit(submission.session)
    if (current) {
      isEditOpen.value = false
      selectedUser.value = null
    }
    toast.add({ title: 'Cambios guardados', color: 'success' })
    const refreshSession = editSession.value
    const sameTenant = tenantId.value === submission.tenant
    // A committed write stays successful even if one of these independent refreshes fails.
    const results = await Promise.allSettled([
      queryClient.invalidateQueries(
        {
          queryKey: adminUserQueryKeys.paginated(submission.tenant),
          refetchType: sameTenant ? 'active' : 'none',
        },
        { throwOnError: true },
      ),
      queryClient.invalidateQueries({
        queryKey: adminUserQueryKeys.detail(submission.tenant, submission.userId),
        refetchType: 'none',
      }),
      (async () => {
        if (!sameTenant || disposed || !canUpdateUser.value) return
        const detail = await usersApi.getById(submission.userId)
        if (detail.user.id !== submission.userId)
          throw new Error('El usuario recibido no coincide.')
        if (!disposed && editSession.value === refreshSession) {
          queryClient.setQueryData(
            adminUserQueryKeys.detail(submission.tenant, submission.userId),
            detail,
          )
        }
      })(),
    ])
    if (
      current &&
      !disposed &&
      editSession.value === refreshSession &&
      results.some((result) => result.status === 'rejected')
    ) {
      saveNotice.value =
        'Usuario guardado. No se pudieron actualizar todos los datos; vuelve a cargarlos.'
    }
  },
  onError: (error, submission) => {
    if (isCurrentEdit(submission.session)) editError.value = editErrorMessage(error)
  },
})

function handleEdit(payload: UpdateUserRequest, session: number) {
  const detail = editDetail.value
  if (
    !isCurrentEdit(session) ||
    !canUpdateUser.value ||
    detailLoading.value ||
    !detail ||
    detail.user.id !== selectedUser.value?.id ||
    editMutation.isPending.value ||
    isRankLocked(selectedUser.value)
  )
    return
  const parsed = editUserSchema.safeParse(payload)
  if (!parsed.success) {
    editError.value = parsed.error.issues.map((issue) => issue.message).join('. ')
    return
  }
  const data = parsed.data
  if (data.roleIds) {
    if (!authStore.userCan('update', 'TenantMembership') || !authStore.userCan('read', 'Role')) {
      editError.value = 'No tienes permisos para modificar los roles.'
      return
    }
    if (
      sameRoleIds(
        data.roleIds,
        detail.roles.map((role) => role.id),
      )
    )
      delete data.roleIds
  }
  editError.value = ''
  editMutation.mutate({ userId: detail.user.id, tenant: tenantId.value, session, data })
}

const deleteMutation = useMutation({
  mutationFn: usersApi.remove,
  onSuccess: async () => {
    toast.add({ title: 'Usuario desactivado', color: 'success' })
    await queryClient.invalidateQueries({ queryKey: adminUserQueryKeys.paginated(tenantId.value) })
  },
  onError: (error) => {
    toast.add({
      title: 'No se pudo desactivar al usuario',
      description: userSaveError(error, 'Intenta de nuevo en un momento.'),
      color: 'error',
    })
  },
})

// ADMIN-SISTEMA-03: PATCH isActive needs update:User AND delete:User (handoff 51 §4b).
const reactivateMutation = useMutation({
  mutationFn: (user: UserTableRow) => usersApi.update(user.id, { name: user.name, isActive: true }),
  onSuccess: async (_result, user) => {
    toast.add({ title: 'Usuario reactivado', description: user.name, color: 'success' })
    await queryClient.invalidateQueries({ queryKey: adminUserQueryKeys.paginated(tenantId.value) })
  },
  onError: (error) => {
    toast.add({
      title: 'No se pudo reactivar al usuario',
      description: userSaveError(error, 'Intenta de nuevo en un momento.'),
      color: 'error',
    })
  },
})

// ADMIN-SISTEMA-03: PATCH password revokes the user's sessions. A plain awaited call, not
// a TanStack mutation: the mutation cache would keep the password in its variables and in
// the AxiosError (config.data) for minutes. Only the Spanish message of a failure is kept.
const passwordPending = ref(false)
async function changePassword(user: UserTableRow, password: string) {
  passwordPending.value = true
  let failure: string | null = null
  try {
    await usersApi.update(user.id, { name: user.name, password })
  } catch (error) {
    failure = userSaveError(error, 'No se pudo cambiar la contraseña.')
  } finally {
    passwordPending.value = false
  }
  if (disposed) return
  if (failure !== null) {
    if (passwordTarget.value?.id === user.id) passwordError.value = failure
    return
  }
  if (passwordTarget.value?.id === user.id) closePassword()
  toast.add({
    title: 'Contraseña cambiada',
    description: `Se cerraron las sesiones abiertas de ${user.name}.`,
    color: 'success',
  })
}

const isSubmitting = computed(
  () =>
    createPending.value ||
    editMutation.isPending.value ||
    deleteMutation.isPending.value,
)

const canCreateUser = computed(() => authStore.userCan('create', 'User'))

// S8 (doc 80 §5.1): read each time «Crear usuario» opens. A failure (or an older backend) leaves
// the form on the single-branch `roleId` of today, still naming the branch.
const createOptionsQuery = useQuery({
  queryKey: computed(() => ['admin-users', 'create-options', tenantId.value ?? '', authStore.user?.id ?? '']),
  queryFn: () => usersApi.createOptions(),
  enabled: computed(() => isCreateOpen.value && canCreateUser.value && !!tenantId.value),
  retry: false,
  staleTime: 0,
  gcTime: 0,
  refetchOnWindowFocus: false,
})
// `unref`: some view tests stub useQuery with only `data`.
const createOptions = computed(() => (unref(createOptionsQuery.isError) ? null : (unref(createOptionsQuery.data) ?? null)))
const createOptionsLoading = computed(
  () => isCreateOpen.value && unref(createOptionsQuery.isPending) === true && !unref(createOptionsQuery.isError),
)
const canUpdateUser = computed(() => authStore.userCan('update', 'User'))
const canDeleteUser = computed(() => authStore.userCan('delete', 'User'))
const canReactivateUser = computed(() => canUpdateUser.value && canDeleteUser.value)
/**
 * ODD move-user-customer T3 (S6, doc 80 §2): «Mover empleado» here AND a membership in another
 * branch. Whether the destination allows it is said by the panel (its cards), never guessed here.
 */
const canMoveUser = computed(() => authStore.userCan('move', 'User') && (authStore.memberships?.length ?? 0) > 1)
/** S11 (doc 80 §3.5): «Activos» or «Movidos a otra sucursal». */
const listView = ref<'active' | 'moved'>('active')
const LIST_VIEWS = [
  { value: 'active', label: 'Activos' },
  { value: 'moved', label: 'Movidos a otra sucursal' },
]
const moveTarget = ref<UserTableRow | null>(null)
const isMoveOpen = ref(false)
/** Mounted on the first opening and kept, so closing still animates. */
const moveMounted = ref(false)

function openMove(user: UserTableRow) {
  if (!canMoveUser.value || isSelf(user)) return
  moveTarget.value = user
  moveMounted.value = true
  isMoveOpen.value = true
}

function movedWords(done: StaffMoveDone): string {
  const origin = shortBranch(done.originName)
  if (done.keepOrigin) return `Sigue en ${origin} y ahora también entra a ${shortBranch(done.targetName)}.`
  if (done.reassigned === null || done.kept === null) return `Salió de ${origin}.`
  const parts = [
    done.reassigned ? `${done.reassigned} ${done.reassigned === 1 ? 'pendiente se reasignó' : 'pendientes se reasignaron'}` : null,
    done.kept ? `${done.kept} ${done.kept === 1 ? 'se quedó' : 'se quedaron'} a su nombre` : null,
  ].filter((part): part is string => !!part)
  return `Salió de ${origin}.${parts.length ? ` ${parts.join(' y ')}.` : ''}`
}

async function onMoved(done: StaffMoveDone) {
  toast.add({ title: `${done.personName} quedó en ${done.targetName ?? 'la otra sucursal'}`, description: movedWords(done), color: 'success' })
  await queryClient.invalidateQueries({ queryKey: adminUserQueryKeys.paginated(tenantId.value) })
}
/** Your own account: the backend refuses self-deactivation; your password lives in «Mi perfil». */
function isSelf(user?: UserTableRow) {
  return !!user && !!authStore.user?.id && authStore.user.id === user.id
}

// Handoff 51 §4e strict rank: another person's account can only be changed when their
// permissions here are a strict subset of yours. Inferred from the role catalog; when a
// role (or your own permissions) is unknown nothing is hidden and the server decides.
const { rolePermissionCodes } = useAdminRolesQuery(() => authStore.currentTenantId)
function targetPermissionCodes(user: UserTableRow): string[] | null {
  const catalog = rolePermissionCodes.value
  const codes: string[] = []
  for (const role of user.roles) {
    const roleCodes = catalog?.get(role.id)
    if (!roleCodes) return null
    codes.push(...roleCodes)
  }
  return codes
}
/** True only when the server will surely answer 403 INSUFFICIENT_RANK. */
function isRankLocked(user?: UserTableRow | null) {
  if (!user || isSelf(user)) return false
  return canManageAccount(targetPermissionCodes(user), readActorPermissions(authStore)) === false
}
const editLockedReason = computed(() => (isRankLocked(selectedUser.value) ? RANK_LOCKED : ''))

/**
 * The seller report is a read-only cross-domain view: it needs the user's own
 * read permission PLUS both domains it reports on. It is deliberately NOT tied
 * to update/delete, so a read-only operator can consult it, and an inactive
 * seller is still reportable (their confirmed sales happened).
 */
const canReadSalesReport = computed(
  () =>
    authStore.userCan('read', 'User') &&
    authStore.userCan('read', 'Sale') &&
    authStore.userCan('read', 'Analytics'),
)

// Synchronous revision changes fence cancel/reopen and A→B→A before promises settle.
watch(
  [isEditOpen, () => selectedUser.value?.id, tenantId, canUpdateUser],
  () => {
    editSession.value++
    editDetail.value = null
    detailLoading.value = false
    editError.value = ''
    saveNotice.value = ''
    void loadEditDetail()
  },
  { flush: 'sync' },
)

// Every open/close/seller change remounts the report drawer, so its query, its
// window and its print state never leak from one seller to another.
watch(
  [isReportOpen, () => reportSeller.value?.id, reportTenantId],
  () => {
    reportSession.value++
  },
  { flush: 'sync' },
)

// The report is only readable while the identity that opened it still holds the
// read authority for the SAME tenant: a revoke or a tenant switch closes it (and
// unmounts its query) instead of leaving another tenant's numbers on screen.
watch(
  [canReadSalesReport, tenantId],
  () => {
    if (!isReportOpen.value) return
    if (
      !canReadSalesReport.value ||
      !reportSeller.value ||
      tenantId.value !== reportTenantId.value
    ) {
      closeReport()
    }
  },
  { flush: 'sync' },
)

function openEdit(user: UserTableRow) {
  if (!canUpdateUser.value) return
  selectedUser.value = user
  isEditOpen.value = true
}

function openReport(user: UserTableRow) {
  if (!canReadSalesReport.value) return
  reportTenantId.value = tenantId.value
  reportSeller.value = user
  isReportOpen.value = true
}

function closeReport() {
  isReportOpen.value = false
  reportSeller.value = null
  reportTenantId.value = null
}

async function handleDelete(user: UserTableRow) {
  if (!canDeleteUser.value || !user.isActive || isSelf(user) || isRankLocked(user)) return
  openConfirm(
    {
      title: 'Desactivar usuario',
      description: `${user.name} ya no podrá entrar al sistema y se cerrarán sus sesiones abiertas. Su historial de ventas y movimientos se conserva.`,
      confirmLabel: 'Desactivar',
      confirmColor: 'error',
    },
    () => {
      void deleteMutation.mutateAsync(user.id).catch(() => {})
    },
  )
}

function handleReactivate(user: UserTableRow) {
  if (!canReactivateUser.value || user.isActive || isRankLocked(user)) return
  openConfirm(
    {
      title: 'Reactivar usuario',
      description: `${user.name} podrá volver a entrar al sistema con su contraseña actual y sus roles en esta sucursal.`,
      confirmLabel: 'Reactivar',
      confirmColor: 'primary',
    },
    () => {
      void reactivateMutation.mutateAsync(user).catch(() => {})
    },
  )
}

function openPassword(user: UserTableRow) {
  if (!canUpdateUser.value || isSelf(user) || isRankLocked(user)) return
  passwordError.value = ''
  passwordTarget.value = user
  isPasswordOpen.value = true
}

function closePassword() {
  isPasswordOpen.value = false
  passwordTarget.value = null
  passwordError.value = ''
}

function submitPassword(password: string) {
  const user = passwordTarget.value
  if (!user || !canUpdateUser.value || passwordPending.value) return
  passwordError.value = ''
  void changePassword(user, password)
}

// Opening the row already edits, so a menu whose only item would be "Editar"
// is not shown (no ⋮). The destructive entry always goes last. The backend
// deactivates (never deletes), so the action says «Desactivar…»; an inactive
// user gets «Reactivar» instead (ADMIN-SISTEMA-03). Your own account offers
// neither deactivation nor «Cambiar contraseña…» (that one is in «Mi perfil»).
// Someone with the same or more permissions offers none of the three (handoff 51 §4e).
function actionsFor(user?: UserTableRow): RowAction[] {
  const self = isSelf(user)
  const locked = isRankLocked(user)
  const extras: RowAction[] = [
    ...(canUpdateUser.value && user && !self && !locked
      ? [{ key: 'password', label: 'Cambiar contraseña…', icon: 'i-lucide-key-round' }]
      : []),
    ...(canReadSalesReport.value
      ? [{ key: 'report', label: 'Ver reporte de ventas', icon: 'i-lucide-chart-no-axes-column' }]
      : []),
    ...(canMoveUser.value && user && !self && !locked
      ? [{ key: 'move', label: 'Mover a otra sucursal…', icon: 'i-lucide-arrow-right-left' }]
      : []),
    ...(canReactivateUser.value && user?.isActive === false && !locked
      ? [{ key: 'reactivate', label: 'Reactivar', icon: 'i-lucide-user-check' }]
      : []),
    ...(canDeleteUser.value && user?.isActive !== false && !self && !locked
      ? [{ key: 'delete', label: 'Desactivar…', icon: 'i-lucide-user-x', destructive: true }]
      : []),
  ]
  if (extras.length === 0) return []
  return [...(canUpdateUser.value ? [{ key: 'edit', label: 'Editar', icon: 'i-lucide-pencil' }] : []), ...extras]
}

function handleRowAction(key: string, user: UserTableRow) {
  if (key === 'edit') openEdit(user)
  else if (key === 'password') openPassword(user)
  else if (key === 'report') openReport(user)
  else if (key === 'move') openMove(user)
  else if (key === 'reactivate') handleReactivate(user)
  else if (key === 'delete') void handleDelete(user)
}

const rowOpen = computed(() => (canUpdateUser.value ? openEdit : undefined))

function rolesLabel(user: UserTableRow) {
  return user.roles.map((role) => role.name).join(', ')
}

const searchTerm = computed(() => globalFilter.value.trim())
const noMatchTitle = computed(() => noMatchTitleFor(searchTerm.value))
const emptyState = computed(() => ({
  title: 'Aún no hay usuarios',
  description: 'Aquí aparecerán los usuarios que crees.',
  ...(canCreateUser.value ? { actionLabel: 'Crear usuario', actionIcon: 'i-lucide-user-plus' } : {}),
}))

function clearFilters() {
  globalFilter.value = ''
}
</script>

<template>
  <div class="hf-theme hf-ui users-visual flex w-full min-w-0 flex-col gap-6 md:px-6 lg:px-10">
    <UserUpsertSlideover
      v-model:open="isCreateOpen"
      mode="create"
      :loading="isSubmitting"
      :error-message="createError"
      :email-error="createEmailError"
      :branch-options="createOptions"
      :branch-options-loading="createOptionsLoading"
      :branch-errors="createBranchErrors"
      @create="submitCreate"
    />

    <UserPasswordModal
      :open="isPasswordOpen"
      :user-name="passwordTarget?.name ?? ''"
      :loading="passwordPending"
      :error-message="passwordError"
      @update:open="(value: boolean) => (value ? (isPasswordOpen = true) : closePassword())"
      @submit="submitPassword"
    />

    <p v-if="saveNotice" role="status" class="users-notice">{{ saveNotice }}</p>

    <UserUpsertSlideover
      :key="editSession"
      v-model:open="isEditOpen"
      mode="edit"
      :user="selectedUser"
      :detail="editDetail"
      :detail-loading="detailLoading"
      :error-message="editError"
      :session="editSession"
      :loading="isSubmitting"
      :locked-reason="editLockedReason"
      @edit="handleEdit"
      @retry="loadEditDetail"
    >
      <template v-if="selectedUser && (authStore.memberships?.length ?? 0) > 1" #after>
        <StaffMoveTrail :user-id="selectedUser.id" />
      </template>
    </UserUpsertSlideover>

    <ConfirmModal
      :open="confirmState.open"
      :title="confirmState.title"
      :description="confirmState.description"
      :confirm-label="confirmState.confirmLabel"
      :confirm-color="confirmState.confirmColor"
      :loading="deleteMutation.isPending.value || reactivateMutation.isPending.value"
      :ui="{ content: 'hf-theme hf-ui hf-form-overlay users-form-portal' }"
      @update:open="confirmState.open = $event"
      @confirm="handleConfirm"
    />

    <!--
      Seller sales report. `reportSession` fences the instance: a new seller or a
      reopen gets a fresh query/print state, and the drawer is only ever mounted
      for the identity that opened it.
    -->
    <SellerSalesReportDrawer
      :key="reportSession"
      v-model:open="isReportOpen"
      :tenant-id="tenantId"
      :seller="reportSeller"
      :can-read="canReadSalesReport"
    />

    <StaffMovePanel
      v-if="moveMounted"
      v-model:open="isMoveOpen"
      :user="moveTarget"
      portal-class="users-form-portal"
      @moved="onMoved"
    />

    <header class="hf-page-header">
      <h1 class="hf-page-title">Usuarios</h1>
    </header>

    <HfSegmented
      :model-value="listView"
      :items="LIST_VIEWS"
      label="Qué usuarios ver"
      class="self-start max-sm:w-full"
      data-testid="users-list-view"
      @update:model-value="listView = $event as 'active' | 'moved'"
    />

    <UCard
      v-if="listView === 'moved'"
      :ui="{ body: 'p-0 sm:p-0' }"
      class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm"
    >
      <MovedUsersList />
    </UCard>

    <UCard
      v-else
      :ui="{ body: 'p-0 sm:p-0' }"
      class="hf-table-surface w-full min-w-0 max-w-full overflow-hidden shadow-sm"
    >
      <div class="hf-table-content w-full min-w-0 px-3 py-3 sm:px-4 sm:py-4">
        <AppDataTable
          v-model:sorting="sorting"
          v-model:pagination="pagination"
          v-model:global-filter="globalFilter"
          v-model:column-pinning="columnPinning"
          v-model:column-visibility="columnVisibility"
          v-model:column-order="columnOrder"
          v-model:column-sizing="columnSizing"
          v-model:density="density"
          :persist-layout="true"
          :columns="columns"
          :data="data"
          :loading="isLoading"
          :fetching="isFetching"
          :error="isError"
          :error-message="usersErrorMessage"
          :empty-state="emptyState"
          :filtered="searchTerm !== ''"
          :no-match-title="noMatchTitle"
          :page-count="pageCount"
          :total-count="totalCount"
          :showing-from="showingFrom"
          :showing-to="showingTo"
          :page-size-options="pageSizeOptions"
          :row-open="rowOpen"
          display-mode="auto"
          mobile-render="cards"
          search-placeholder="Buscar por nombre o correo…"
          :show-add-button="canCreateUser"
          add-button-text="Crear usuario"
          add-button-icon="i-lucide-user-plus"
          empty="No se encontraron usuarios"
          class="hf-data-table"
          portal-class="hf-theme hf-ui users-list-portal"
          pagination-portal-class="hf-theme hf-ui users-list-portal"
          @add="openCreate"
          @empty-action="openCreate"
          @clear-filters="clearFilters"
          @refresh="refresh"
          @reset-columns="resetLayout"
        >
          <template #name-header="{ column }">
            <SortableHeader :column="column" label="Usuario" />
          </template>

          <template #createdAt-header="{ column }">
            <SortableHeader :column="column" label="Creación" />
          </template>

          <template #name-cell="{ row }">
            <div class="flex min-w-0 items-center gap-3">
              <EntityAvatar
                :name="row.original.name"
                aria-hidden="true"
              />
              <div class="min-w-0">
                <button
                  v-if="canUpdateUser"
                  type="button"
                  class="hf-row-primary text-left"
                  data-testid="user-name"
                  @click="openEdit(row.original)"
                >
                  {{ row.original.name }}
                </button>
                <span v-else class="hf-row-primary" data-testid="user-name">{{
                  row.original.name
                }}</span>
                <span class="hf-row-secondary">{{ row.original.email }}</span>
              </div>
            </div>
          </template>

          <template #status-cell="{ row }">
            <StatusBadge
              :label="row.original.isActive ? 'Activo' : 'Inactivo'"
              :tone="row.original.isActive ? 'success' : 'neutral'"
            />
          </template>

          <template #roles-cell="{ row }">
            <span
              v-if="row.original.roles.length"
              class="block max-w-64 truncate text-sm"
              :title="rolesLabel(row.original)"
              >{{ rolesLabel(row.original) }}</span
            >
            <span v-else class="text-sm text-muted">Sin roles</span>
          </template>

          <template #createdAt-cell="{ row }">
            <span class="text-sm text-muted">{{ formatShortDateTime(row.original.createdAt) }}</span>
          </template>

          <template #actions-header><span class="sr-only">Acciones</span></template>

          <template #actions-cell="{ row }">
            <RowActionsMenu
              :actions="actionsFor(row.original)"
              :row-label="row.original.name"
              portal-class="users-list-portal"
              @select="handleRowAction($event, row.original)"
            />
          </template>

          <template #mobile-card="{ row }">
            <AdminMobileCard
              :item="row"
              :label="row.name"
              :actions="actionsFor(row)"
              :openable="canUpdateUser"
              portal-class="users-list-portal"
              test-id="user-card"
              @open="openEdit"
              @action="handleRowAction"
            >
              <template #leading>
                <EntityAvatar :name="row.name" aria-hidden="true" />
              </template>
              <template #secondary>{{ row.email }}</template>
              <template #badges>
                <StatusBadge
                  :label="row.isActive ? 'Activo' : 'Inactivo'"
                  :tone="row.isActive ? 'success' : 'neutral'"
                />
              </template>
              <template #footer>
                <span class="min-w-0 truncate font-medium">{{
                  row.roles.length ? rolesLabel(row) : 'Sin roles'
                }}</span>
                <span class="shrink-0">{{ formatShortDateTime(row.createdAt) }}</span>
              </template>
            </AdminMobileCard>
          </template>
        </AppDataTable>
      </div>
    </UCard>
  </div>
</template>
