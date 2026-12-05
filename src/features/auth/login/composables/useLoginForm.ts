import { reactive } from 'vue'
import { z } from 'zod'

const loginSchema = z.object({
  email: z
    .string({ required_error: 'Escribe tu correo' })
    .trim()
    .min(1, 'Escribe tu correo')
    .email('Escribe un correo válido, por ejemplo tu@correo.com'),
  password: z
    .string({ required_error: 'Escribe tu contraseña' })
    .min(1, 'Escribe tu contraseña')
    .min(8, 'La contraseña tiene al menos 8 caracteres'),
})

export type LoginFormValues = z.infer<typeof loginSchema>

function getInitialState(): LoginFormValues {
  return {
    email: '',
    password: '',
  }
}

export function useLoginForm() {
  const state = reactive<LoginFormValues>(getInitialState())

  function resetForm() {
    Object.assign(state, getInitialState())
  }

  return {
    schema: loginSchema,
    state,
    resetForm,
  }
}
