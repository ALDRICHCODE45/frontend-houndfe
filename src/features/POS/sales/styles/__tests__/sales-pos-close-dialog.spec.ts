import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Browser recheck N7: on phones «Cerrar y descartar» was pulled first (order: -1), the easiest spot to
// hit by mistake; on desktop it wrapped alone onto a second row. The footer now keeps its DOM order
// («Seguir con la venta», «Guardar como cotización», «Cerrar y descartar») and the dialog is wide
// enough for one row.
const css = readFileSync('src/features/POS/sales/styles/sales-pos-topbar.css', 'utf8')
const view = readFileSync('src/features/POS/sales/views/SalesView.vue', 'utf8')

describe('close-sale dialog footer', () => {
  it('never moves the destructive choice first', () => {
    expect(css).not.toMatch(/close-sale-discard'\]\s*\{[^}]*order:\s*-1/)
  })

  it('lists the choices in reading order, the destructive one last, in a dialog wide enough for one row', () => {
    const footer = view.slice(view.indexOf('class="sales-pos-close-actions"'))
    const keep = footer.indexOf('close-sale-keep')
    const quote = footer.indexOf('close-sale-quote')
    const discard = footer.indexOf('close-sale-discard')
    expect(keep).toBeGreaterThan(-1)
    expect(keep).toBeLessThan(quote)
    expect(quote).toBeLessThan(discard)
    expect(view).toMatch(/v-model:open="closeDialogOpen"\s+:content="{ class: 'sm:max-w-2xl' }"/)
  })
})
