import { describe, expect, it } from 'vitest'
import { focusDetailTitle } from '../detail-focus'

// N10: opening a detail with the mouse never paints a focus ring on its primary or its back arrow: focus lands on the
// title (tabindex=-1), which screen readers announce first.
describe('focus on opening a detail', () => {
  it('moves the opening focus to the header title instead of the first button', () => {
    const content = document.createElement('div')
    content.innerHTML = '<header><button id="back">Atrás</button><h2 class="order-header-title" tabindex="-1">Recepción C1</h2><button id="primary">Registrar pago…</button></header>'
    document.body.append(content)
    const event = new Event('focus.autoFocusOnMount', { cancelable: true })
    Object.defineProperty(event, 'target', { value: content })
    focusDetailTitle(event)
    expect(event.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(content.querySelector('h2'))
    content.remove()
  })
  it('leaves the default focus when there is no title', () => {
    const content = document.createElement('div')
    const event = new Event('focus.autoFocusOnMount', { cancelable: true })
    Object.defineProperty(event, 'target', { value: content })
    focusDetailTitle(event)
    expect(event.defaultPrevented).toBe(false)
  })
})
