/**
 * CLABE (Clave Bancaria Estandarizada) control digit: weights 3, 7, 1 over the
 * first 17 digits, each product taken mod 10; the 18th digit is
 * (10 − sum mod 10) mod 10. Catches most single mistyped digits (ADMIN-SISTEMA-06).
 */
const WEIGHTS = [3, 7, 1] as const

export function clabeCheckDigit(first17: string): number {
  let sum = 0
  for (let index = 0; index < 17; index++) {
    sum += (Number(first17[index]) * WEIGHTS[index % 3]!) % 10
  }
  return (10 - (sum % 10)) % 10
}

export function isValidClabe(clabe: string): boolean {
  return /^\d{18}$/.test(clabe) && clabeCheckDigit(clabe.slice(0, 17)) === Number(clabe[17])
}
