<script setup lang="ts">
/**
 * ODD move-user-customer T3 (S3, S8; doc 80 §5; boards 06 and 08 state 9): «Sucursal» in «Crear
 * usuario». Branches as toggle chips (the current one marked «Aquí»), one roles list per chosen
 * branch with nothing preselected; roles you cannot grant stay visible, disabled, with the reason.
 * With a single possible branch it reads as fixed text (still visible, never hidden).
 */
import { computed, useId } from 'vue'
import { HfSelectableRows, HfToggleChips, type HfSelectableRowItem, type HfToggleChipItem } from '@/core/shared/components/selection'
import { branchShort, type CreateBranchChoices, type CreateOptionBranch } from '../utils/userCreateBranches.utils'

const UNGRANTABLE_HINT = 'Los roles con permisos que tú no tienes aparecen desactivados: no puedes otorgar permisos que tú no tienes.'

const props = withDefaults(
  defineProps<{
    options: readonly CreateOptionBranch[]
    modelValue: CreateBranchChoices
    /** Message per branch (missing roles after an attempt, or a server refusal). */
    errors?: Record<string, string>
    /** «Elige al menos una sucursal.» after an attempt. */
    branchError?: string | null
    disabled?: boolean
  }>(),
  { errors: () => ({}), branchError: null, disabled: false },
)

const emit = defineEmits<{ 'update:modelValue': [value: CreateBranchChoices] }>()

const labelId = useId()
const single = computed(() => props.options.length === 1)

const chipItems = computed<HfToggleChipItem[]>(() =>
  props.options.map((branch) => ({ value: branch.tenantId, label: branch.isCurrent ? `${branch.name} · aquí` : branch.name })),
)

const chosen = computed(() => props.options.filter((branch) => props.modelValue.selected.includes(branch.tenantId)))

function roleItems(branch: CreateOptionBranch): HfSelectableRowItem[] {
  return branch.roles.map((role) => ({
    value: role.id,
    label: role.name,
    description: role.grantable ? undefined : `Tiene permisos que tú no tienes en ${branchShort(branch.name)}: no puedes darlo.`,
    disabled: !role.grantable,
  }))
}

const hasUngrantable = computed(() => chosen.value.some((branch) => branch.roles.some((role) => !role.grantable)))

function setBranches(next: string[]) {
  const roles: Record<string, string[]> = {}
  for (const id of next) roles[id] = props.modelValue.roles[id] ?? []
  emit('update:modelValue', { selected: next, roles })
}

function setRoles(tenantId: string, ids: string[]) {
  emit('update:modelValue', { ...props.modelValue, roles: { ...props.modelValue.roles, [tenantId]: ids } })
}

const countLabel = (selected: number) => (selected === 1 ? '1 rol elegido' : `${selected} roles elegidos`)
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="user-create-branches">
    <div class="flex flex-col gap-1.5">
      <span :id="labelId" class="text-sm font-medium text-[var(--hf-heading)]">Sucursal</span>
      <template v-if="single">
        <p class="text-sm text-[var(--hf-ink)]" data-testid="user-create-single-branch">{{ options[0]!.name }}</p>
        <p class="text-[13px] text-[var(--hf-muted)]">Es la única sucursal donde puedes agregar miembros.</p>
      </template>
      <template v-else>
        <p class="text-[13px] text-[var(--hf-muted)]">
          Dónde va a trabajar. Viene elegida la sucursal en la que estás; agrega otra si también trabajará allá.
        </p>
        <HfToggleChips
          :items="chipItems"
          :model-value="modelValue.selected"
          :labelledby="labelId"
          :disabled="disabled"
          @update:model-value="setBranches"
        />
        <p v-if="branchError" class="text-[13px] text-[var(--hf-danger)]" role="alert">{{ branchError }}</p>
        <p class="text-[13px] text-[var(--hf-muted)]">Solo aparecen las sucursales donde puedes agregar miembros.</p>
      </template>
    </div>

    <div
      v-for="branch in chosen"
      :key="branch.tenantId"
      class="flex flex-col gap-1.5"
      :data-testid="`user-create-roles-${branch.tenantId}`"
    >
      <span :id="`${labelId}-${branch.tenantId}`" class="text-sm font-medium text-[var(--hf-heading)]">Roles en {{ branch.name }}</span>
      <p v-if="branch.roles.length === 0" class="text-[13px] text-[var(--hf-muted)]">
        No hay roles en {{ branch.name }} que puedas dar. Quita esta sucursal o pide ayuda a quien administra los roles.
      </p>
      <HfSelectableRows
        v-else
        :items="roleItems(branch)"
        :model-value="modelValue.roles[branch.tenantId] ?? []"
        :labelledby="`${labelId}-${branch.tenantId}`"
        :count-label="countLabel"
        :error="errors[branch.tenantId]"
        :disabled="disabled"
        @update:model-value="setRoles(branch.tenantId, $event)"
      />
    </div>
    <p v-if="hasUngrantable" class="text-[13px] text-[var(--hf-muted)]">{{ UNGRANTABLE_HINT }}</p>
  </div>
</template>
