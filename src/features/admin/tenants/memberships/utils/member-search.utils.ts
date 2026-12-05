const FULL_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** A complete email address (what a non-super-admin must type, handoff 51 §4e L9). */
export function looksLikeFullEmail(value: string): boolean {
  return FULL_EMAIL.test(value.trim())
}
