<script setup lang="ts">
/**
 * EmployeeEditSlideover — WU-05B
 *
 * Slideover form for editing an existing employee (Colaborador).
 * Uses Nuxt UI USlideover + UForm with Zod validation.
 *
 * Key differences from CreateEmployeeSlideover:
 *   - hireDate is READ-ONLY (not editable) — shown as plain text, not a field.
 *   - employeeNumber is editable but may trigger EMPLOYEE_NUMBER_CONFLICT on PATCH.
 *   - Form is pre-filled from the existing employee data.
 *   - Uses UpdateEmployeeDtoSchema (no hireDate, all fields optional).
 *   - Manager field uses USelectMenu with async search (same pattern as memberships).
 *
 * Contract:
 *   - Props: open (v-model:open), employee (the Employee to edit)
 *   - Emits: success (Employee updated and slideover should close)
 *   - On success: composable handles toast + query invalidation
 *   - On error: composable shows Spanish error toast; slideover stays open
 */

import type { FormErrorEvent, FormSubmitEvent } from '@nuxt/ui'
import { computed, ref, watch } from 'vue'
import { CONTRACT_TYPE_LABELS, WORK_MODALITY_LABELS } from '../interfaces/employee.types'
import type {
  ContractType,
  Employee,
  IdentityDocumentType,
  WorkModality,
} from '../interfaces/employee.types'
import {
  useEditEmployeeForm,
  editFormStateToDto,
  EDIT_EMPLOYEE_FIELD_LABELS,
} from '../composables/useEditEmployeeForm'
import { mexicoCityTodayIso } from '../utils/employeeDates'
import { useUpdateEmployee } from '../composables/useUpdateEmployee'
import { formatHireDate } from '../composables/useEmployeeColumns'
import { useManagerPicker, type ManagerPickerOption } from '../composables/useManagerPicker'
import { useManagerResolution } from '../composables/useManagerResolution'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import EmployeeDateField from './EmployeeDateField.vue'
import '../styles/employees-visual.css'

// ─── Props & emits ─────────────────────────────────────────────────────────────

const props = defineProps<{
  employee: Employee | null
}>()

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  success: []
}>()

// ─── Form composable ───────────────────────────────────────────────────────────

const { state, schema, resetForm, fillFromEmployee } = useEditEmployeeForm(() => props.employee)

watch(open, (isOpen) => {
  if (isOpen && props.employee) fillFromEmployee(props.employee)
  if (isOpen) invalidFields.value = []
})

// A birthdate cannot be in the future (Mexico City calendar).
const todayIso = mexicoCityTodayIso()

// AUTH-RRHH-03: the fields that block saving, repeated next to the button so the
// error is never only far above, out of view.
const invalidFields = ref<string[]>([])

function onFormError(event: FormErrorEvent): void {
  const names = event.errors.map((error) => error.name).filter((name): name is string => !!name)
  invalidFields.value = [...new Set(names)].map((name) => EDIT_EMPLOYEE_FIELD_LABELS[name] ?? name)
  const first = event.errors.find((error) => error.id)
  if (first?.id) document.getElementById(first.id)?.focus()
}
const { mutateAsync, isPending } = useUpdateEmployee()

// ─── Manager picker (exclude self, preload current manager) ───────────────────
const authStore = useAuthStore()
const tenantId = computed(() => authStore.currentTenantId)

// Resolve the current manager (if any) so the picker can render the real label
// instead of the UUID stored in `state.managerId`.
const employeesForManager = computed(() =>
  props.employee?.managerId ? [props.employee] : [],
)
const { managerMap } = useManagerResolution(
  () => employeesForManager.value,
  () => tenantId.value,
)

const currentManagerOption = computed<ManagerPickerOption | null>(() => {
  const id = props.employee?.managerId
  if (!id) return null
  const info = managerMap.value.get(id)
  if (!info) {
    // Manager still loading — render the id as fallback label so the trigger is
    // never blank, but flag it so the description hints at the loading state.
    return { id, label: id, position: '—', department: '—' }
  }
  return {
    id,
    label: info.fullName,
    position: info.currentPosition ?? '—',
    department: info.currentDepartment ?? '—',
  }
})

const {
  search: managerSearch,
  isOpen: isManagerPickerOpen,
  managers,
  isLoading: isLoadingManagers,
} = useManagerPicker({
  excludeId: () => props.employee?.id ?? null,
  currentManager: () => currentManagerOption.value,
})
const managerSearchTerm = ref('')

const managerOptions = computed(() =>
  managers.value.map((m) => ({
    label: m.label,
    value: m.id,
    description: [m.position, m.department].filter((s) => s !== '—').join(' · ') || undefined,
  })),
)

watch(managerSearchTerm, (v) => {
  managerSearch.value = v
})

// ─── Select options ────────────────────────────────────────────────────────────

const CONTRACT_TYPE_OPTIONS = computed(() =>
  Object.entries(CONTRACT_TYPE_LABELS).map(([value, label]) => ({
    label,
    value: value as ContractType,
  })),
)

const WORK_MODALITY_OPTIONS = computed(() =>
  Object.entries(WORK_MODALITY_LABELS).map(([value, label]) => ({
    label,
    value: value as WorkModality,
  })),
)

const IDENTITY_DOCUMENT_TYPE_LABELS: Record<IdentityDocumentType, string> = {
  INE: 'INE',
  PASSPORT: 'Pasaporte',
  DRIVER_LICENSE: 'Licencia de conducir',
  MILITARY_ID: 'Cartilla militar',
  OTHER: 'Otro',
}

const IDENTITY_DOCUMENT_TYPE_OPTIONS = computed(() =>
  Object.entries(IDENTITY_DOCUMENT_TYPE_LABELS).map(([value, label]) => ({
    label,
    value: value as IdentityDocumentType,
  })),
)

// ─── Display helpers ───────────────────────────────────────────────────────────

const hireDateDisplay = computed(() =>
  props.employee ? formatHireDate(props.employee.hireDate) : '—',
)

// ─── Handlers ─────────────────────────────────────────────────────────────────

async function onSubmit(_event: FormSubmitEvent<typeof state>): Promise<void> {
  if (!props.employee) return

  invalidFields.value = []
  // The form schema validates only the fields it checks (it strips the rest),
  // so the DTO is built from the whole validated state.
  const dto = editFormStateToDto(state)
  try {
    await mutateAsync({ id: props.employee.id, dto })
    // useUpdateEmployee handles success toast + query invalidation
    resetForm()
    open.value = false
    emit('success')
  } catch {
    // useUpdateEmployee.onError handles error toasts
    // Slideover stays open for the user to correct the input
  }
}
</script>

<template>
  <USlideover
    v-model:open="open"
    title="Editar colaborador"
    side="right"
    inset
    :ui="{ content: 'hf-theme hf-ui hf-form-overlay employees-form-portal' }"
    @after-leave="!open && resetForm()"
  >
    <template #body>
        <UForm
          id="edit-employee-form"
          :schema="schema"
          :state="state"
          class="flex flex-col gap-5 pb-2"
          @submit="onSubmit"
          @error="onFormError"
        >
        <!-- ── Sección: Identificación ───────────────────────────────────── -->
        <div class="rounded-lg border border-default bg-elevated/30 px-4 py-4">
          <p class="mb-4 text-sm font-semibold text-highlighted">Identificación</p>
          <div class="flex flex-col gap-4">
            <UFormField label="Número de empleado" name="employeeNumber">
              <UInput
                v-model="state.employeeNumber"
                class="w-full"
                size="lg"
                placeholder="Ej: EMP-001"
                :disabled="isPending"
              />
            </UFormField>

            <div class="grid grid-cols-2 gap-3">
              <UFormField label="Nombre(s)" name="firstName">
                <UInput
                  v-model="state.firstName"
                  class="w-full"
                  size="lg"
                  placeholder="Ej: Juan"
                  :disabled="isPending"
                />
              </UFormField>

              <UFormField label="Apellido(s)" name="lastName">
                <UInput
                  v-model="state.lastName"
                  class="w-full"
                  size="lg"
                  placeholder="Ej: García"
                  :disabled="isPending"
                />
              </UFormField>
            </div>

            <!-- hireDate — read-only, displayed as plain text -->
            <div class="flex flex-col gap-1">
              <p class="text-sm font-medium text-default">Fecha de ingreso</p>
              <p class="rounded-lg border border-default bg-elevated/50 px-3 py-2.5 text-sm text-muted">
                {{ hireDateDisplay }}
                <span class="ml-2 text-xs text-muted/60">(no editable)</span>
              </p>
            </div>
          </div>
        </div>

        <!-- ── Sección: Contacto ──────────────────────────────────────────── -->
        <div class="rounded-lg border border-default bg-elevated/30 px-4 py-4">
          <p class="mb-4 text-sm font-semibold text-highlighted">Contacto</p>
          <div class="flex flex-col gap-4">
            <UFormField label="Correo electrónico" name="email">
              <UInput
                v-model="state.email"
                class="w-full"
                size="lg"
                type="email"
                placeholder="juan@empresa.com"
                :disabled="isPending"
              />
            </UFormField>

            <UFormField label="Teléfono" name="phone">
              <UInput
                v-model="state.phone"
                class="w-full"
                size="lg"
                placeholder="+52 55 1234 5678"
                inputmode="tel"
                :disabled="isPending"
              />
            </UFormField>
          </div>
        </div>

        <!-- ── Sección: Información personal ──────────────────────────────── -->
        <div class="rounded-lg border border-default bg-elevated/30 px-4 py-4">
          <p class="mb-4 text-sm font-semibold text-highlighted">Información personal</p>
          <div class="flex flex-col gap-4">
            <UFormField label="Fecha de nacimiento" name="dateOfBirth">
              <EmployeeDateField
                portal-class="hf-theme hf-ui hf-form-overlay employees-form-portal"
                v-model="state.dateOfBirth"
                placeholder="Elegir fecha de nacimiento"
                :max-iso="todayIso"
                :disabled="isPending"
              />
            </UFormField>

            <div class="grid grid-cols-2 gap-3">
              <UFormField label="Tipo de documento" name="nationalIdType">
                <USelect
                  v-model="state.nationalIdType"
                  :items="IDENTITY_DOCUMENT_TYPE_OPTIONS"
                  value-key="value"
                  label-key="label"
                  placeholder="Seleccionar"
                  class="w-full"
                  size="lg"
                  :disabled="isPending"
                  :ui="{ content: 'hf-theme hf-ui hf-form-overlay employees-form-portal' }"
                />
              </UFormField>

              <UFormField label="Documento" name="nationalId">
                <UInput
                  v-model="state.nationalId"
                  class="w-full"
                  size="lg"
                  placeholder="Ej: ABC123456"
                  :disabled="isPending"
                />
              </UFormField>
            </div>
          </div>
        </div>

        <!-- ── Sección: Domicilio ──────────────────────────────────────────── -->
        <div class="rounded-lg border border-default bg-elevated/30 px-4 py-4">
          <p class="mb-4 text-sm font-semibold text-highlighted">Domicilio</p>
          <div class="flex flex-col gap-4">
            <UFormField label="Calle" name="street">
              <UInput
                v-model="state.street"
                class="w-full"
                size="lg"
                placeholder="Ej: Av. Reforma"
                :disabled="isPending"
              />
            </UFormField>

            <div class="grid grid-cols-2 gap-3">
              <UFormField label="Número exterior" name="exteriorNumber">
                <UInput
                  v-model="state.exteriorNumber"
                  class="w-full"
                  size="lg"
                  placeholder="Ej: 123"
                  :disabled="isPending"
                />
              </UFormField>

              <UFormField label="Número interior" name="interiorNumber">
                <UInput
                  v-model="state.interiorNumber"
                  class="w-full"
                  size="lg"
                  placeholder="Ej: 4B"
                  :disabled="isPending"
                />
              </UFormField>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <UFormField label="Código postal" name="zipCode">
                <UInput
                  v-model="state.zipCode"
                  class="w-full"
                  size="lg"
                  placeholder="Ej: 06600"
                  inputmode="numeric"
                  :disabled="isPending"
                />
              </UFormField>

              <UFormField label="Colonia" name="neighborhood">
                <UInput
                  v-model="state.neighborhood"
                  class="w-full"
                  size="lg"
                  placeholder="Ej: Juárez"
                  :disabled="isPending"
                />
              </UFormField>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <UFormField label="Municipio / Alcaldía" name="municipality">
                <UInput
                  v-model="state.municipality"
                  class="w-full"
                  size="lg"
                  placeholder="Ej: Cuauhtémoc"
                  :disabled="isPending"
                />
              </UFormField>

              <UFormField label="Ciudad" name="city">
                <UInput
                  v-model="state.city"
                  class="w-full"
                  size="lg"
                  placeholder="Ej: Ciudad de México"
                  :disabled="isPending"
                />
              </UFormField>
            </div>

            <UFormField label="Estado" name="state">
              <UInput
                v-model="state.state"
                class="w-full"
                size="lg"
                placeholder="Ej: CDMX"
                :disabled="isPending"
              />
            </UFormField>
          </div>
        </div>

        <!-- ── Sección: Datos de empleo ───────────────────────────────────── -->
        <div class="rounded-lg border border-default bg-elevated/30 px-4 py-4">
          <p class="mb-4 text-sm font-semibold text-highlighted">Datos de empleo</p>
          <div class="flex flex-col gap-4">
            <div class="grid grid-cols-2 gap-3">
              <UFormField label="Tipo de contrato" name="contractType">
                <USelect
                  v-model="state.contractType"
                  :items="CONTRACT_TYPE_OPTIONS"
                  value-key="value"
                  label-key="label"
                  placeholder="Seleccionar"
                  class="w-full"
                  size="lg"
                  :disabled="isPending"
                  :ui="{ content: 'hf-theme hf-ui hf-form-overlay employees-form-portal' }"
                />
              </UFormField>

              <UFormField label="Modalidad" name="workModality">
                <USelect
                  v-model="state.workModality"
                  :items="WORK_MODALITY_OPTIONS"
                  value-key="value"
                  label-key="label"
                  placeholder="Seleccionar"
                  class="w-full"
                  size="lg"
                  :disabled="isPending"
                  :ui="{ content: 'hf-theme hf-ui hf-form-overlay employees-form-portal' }"
                />
              </UFormField>
            </div>

            <UFormField label="Cargo / Puesto" name="currentPosition">
              <UInput
                v-model="state.currentPosition"
                class="w-full"
                size="lg"
                placeholder="Ej: Analista de RR.HH."
                :disabled="isPending"
              />
            </UFormField>

            <UFormField label="Departamento" name="currentDepartment">
              <UInput
                v-model="state.currentDepartment"
                class="w-full"
                size="lg"
                placeholder="Ej: Recursos humanos"
                :disabled="isPending"
              />
            </UFormField>

            <UFormField label="Horario" name="currentSchedule">
              <UInput
                v-model="state.currentSchedule"
                class="w-full"
                size="lg"
                placeholder="Ej: Lunes a viernes 9:00–18:00"
                :disabled="isPending"
              />
            </UFormField>

            <UFormField label="Responsabilidades" name="currentResponsibilities">
              <UTextarea
                v-model="state.currentResponsibilities"
                class="w-full"
                :rows="4"
                size="lg"
                placeholder="Describe las responsabilidades principales"
                :disabled="isPending"
              />
            </UFormField>

            <UFormField label="Días de vacaciones anuales" name="annualVacationDays">
              <UInputNumber
                v-model="state.annualVacationDays"
                :min="0"
                :max="365"
                placeholder="Ej: 12"
                class="w-full"
                :disabled="isPending"
              />
            </UFormField>

            <UFormField label="Jefe directo" name="managerId">
              <USelectMenu
                aria-label="Jefe directo"
                v-model="state.managerId"
                :ui="{ content: 'hf-theme hf-ui hf-form-overlay employees-form-portal' }"
                v-model:open="isManagerPickerOpen"
                v-model:search-term="managerSearchTerm"
                :items="managerOptions"
                value-key="value"
                label-key="label"
                description-key="description"
                placeholder="Seleccionar jefe directo"
                :search-input="{ placeholder: 'Buscar colaborador…' }"
                :ignore-filter="true"
                :loading="isLoadingManagers"
                class="w-full"
                size="lg"
                :disabled="isPending"
              >
                <template #empty>
                  <span v-if="isLoadingManagers">Cargando colaboradores…</span>
                  <span v-else-if="managerSearchTerm.length > 0">
                    No se encontraron colaboradores
                  </span>
                  <span v-else>No hay colaboradores disponibles</span>
                </template>
              </USelectMenu>
            </UFormField>
          </div>
        </div>
      </UForm>
    </template>

    <template #footer>
      <div class="flex w-full flex-wrap items-center justify-end gap-3">
        <p
          v-if="invalidFields.length > 0"
          class="mr-auto text-sm text-(--hf-danger)"
          role="alert"
          data-testid="edit-employee-error-summary"
        >
          Revisa {{ invalidFields.length === 1 ? 'el campo' : 'los campos' }}: {{ invalidFields.join(', ') }}.
        </p>
        <UButton
          label="Guardar cambios"
          type="submit"
          form="edit-employee-form"
          :loading="isPending"
        />
      </div>
    </template>
  </USlideover>
</template>
