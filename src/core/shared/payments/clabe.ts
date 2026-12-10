/**
 * clabe.ts — the CLABE check of handoff 74 §5.5 (also §8.3), the same rule the backend applies
 * (422 CLABE_INVALID): 18 digits, weights 3, 7, 1 repeated over the first 17, check digit =
 * (10 − Σ(digit × weight mod 10) mod 10) mod 10.
 *
 * Shared home for the customer payout (T6). The refunds screen (T4) has the same rule in
 * `features/POS/refunds/utils/clabe.ts`; same messages, so both can converge here.
 */

const WEIGHTS = [3, 7, 1] as const

/** The typed CLABE without the spaces and dashes people paste. */
export function clabeDigits(value: string): string {
  return value.replace(/[\s-]/g, '')
}

function checkDigit(first17: string): number {
  let sum = 0
  for (let index = 0; index < 17; index += 1) {
    sum += (Number(first17[index]) * WEIGHTS[index % 3]!) % 10
  }
  return (10 - (sum % 10)) % 10
}

/** `null` when valid; otherwise the message for the field. */
export function validateClabe(value: string): string | null {
  const digits = clabeDigits(value)
  if (!digits) return 'Escribe la CLABE de 18 dígitos.'
  if (!/^\d+$/.test(digits)) return 'La CLABE solo lleva números.'
  if (digits.length !== 18) return 'La CLABE tiene 18 dígitos; revisa que esté completa.'
  if (checkDigit(digits.slice(0, 17)) !== Number(digits[17])) {
    return 'La CLABE no es válida; revisa los 18 dígitos.'
  }
  return null
}

export function isValidClabe(value: string): boolean {
  return validateClabe(value) === null
}
