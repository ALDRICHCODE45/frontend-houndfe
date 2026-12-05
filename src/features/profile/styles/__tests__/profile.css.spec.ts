/**
 * AUTH-RRHH-27 — «Mi perfil»: the «Cuenta» rows line up. Each separator spans the
 * label and its value (one line per row, never one per cell), and every row of
 * the notifications card uses the same inner padding as the shared switch rows.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/features/profile/styles/profile.css', 'utf8')

function rule(selector: string): string {
  const start = css.indexOf(`${selector} {`)
  if (start < 0) return ''
  return css.slice(start, css.indexOf('}', start) + 1)
}

describe('profile account card alignment', () => {
  it('does not draw a separator on each label and value cell of «Cuenta»', () => {
    expect(css).toContain('.profile-visual .pf-surface:not(.pf-kv) > * + *')
    expect(css).not.toMatch(/\.profile-visual \.pf-surface > \* \+ \*/)
  })

  it('draws one separator per account row, across label and value', () => {
    expect(rule('.profile-visual .pf-kv > :nth-child(n + 3)')).toMatch(/border-top: 1px solid var\(--hf-border\)/)
  })

  it('pads the browser row like the shared switch rows', () => {
    expect(rule('.profile-visual .pf-extra')).toMatch(/padding: 0\.75rem 1rem;/)
    expect(rule('.profile-visual .pf-kv')).toMatch(/padding: 0\.25rem 1rem;/)
  })
})
