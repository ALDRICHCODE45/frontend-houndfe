/**
 * `onOpenAutoFocus` of a detail slideover (report N10): instead of the first button (the primary, or the phone's back
 * arrow), which would show a focus ring after a mouse click, the opening focus goes to the header title, made focusable
 * with tabindex="-1". Keyboard users start from the title, which is also what a screen reader reads first.
 */
export function focusDetailTitle(event: Event): void {
  const root = event.target instanceof HTMLElement ? event.target : null
  const title = root?.querySelector<HTMLElement>('.order-header-title[tabindex="-1"]')
  if (!title) return
  event.preventDefault()
  title.focus({ preventScroll: true })
}
