import { z } from 'zod'

/** The backend rule (handoff 51 §1/§3): at least 8 characters, same as «Crear usuario». */
export const MIN_PASSWORD_LENGTH = 8

export const forgotPasswordSchema = z.object({
  email: z
    .string({ required_error: 'Escribe tu correo' })
    .trim()
    .min(1, 'Escribe tu correo')
    .email('Escribe un correo válido, por ejemplo tu@correo.com'),
})

export const resetPasswordSchema = z
  .object({
    newPassword: z
      .string({ required_error: 'Escribe la nueva contraseña' })
      .min(1, 'Escribe la nueva contraseña')
      .min(MIN_PASSWORD_LENGTH, 'La contraseña debe tener al menos 8 caracteres'),
    confirmPassword: z
      .string({ required_error: 'Repite la nueva contraseña' })
      .min(1, 'Repite la nueva contraseña'),
  })
  // The confirmation is frontend-only (handoff 51 §1).
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  })

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>
