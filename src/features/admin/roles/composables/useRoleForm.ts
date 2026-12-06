import { reactive, computed } from 'vue'
import { z } from 'zod'

const roleSchema = z.object({
  name: z
    .string({ required_error: 'Escribe el nombre del rol' })
    .trim()
    .min(1, 'Escribe el nombre del rol')
    .min(2, 'El nombre debe tener al menos 2 caracteres'),
  description: z.string().optional(),
})

export type RoleFormValues = z.infer<typeof roleSchema>

function getInitialState(): RoleFormValues {
  return {
    name: '',
    description: '',
  }
}

export function useRoleForm() {
  const state = reactive<RoleFormValues>(getInitialState())
  const schema = computed(() => roleSchema)

  function resetForm() {
    Object.assign(state, getInitialState())
  }

  function setValues(values: Partial<RoleFormValues>) {
    Object.assign(state, getInitialState(), values)
  }

  return {
    schema,
    state,
    resetForm,
    setValues,
  }
}
