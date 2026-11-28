import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const dir = 'src/features/system/notifications'
const read = (p: string) => readFileSync(`${dir}/${p}`, 'utf8')
const css = read('styles/notifications-visual.css')
const view = read('views/NotificationConfigView.vue')
const copy = read('copy.ts')
const components = [
  'components/MasterToggle.vue',
  'components/ActionRow.vue',
  'components/ActionModuleGroup.vue',
  'components/RecipientSelect.vue',
].map(read)

// Source contracts, not rendered geometry or browser fidelity evidence.
describe('Notificaciones presentation adapter (artboard 01 + 04)', () => {
  it('reuses the shared hf roles without a local palette', () => {
    expect(css).toContain("@import '../../../../core/shared/design-system/houndfe-ui.css'")
    expect(css).not.toContain(':root')
    expect(css).not.toContain('!important')
    expect(css).not.toMatch(/#[\da-f]{3,8}\b/i)
    expect(css).not.toMatch(/rgba?\(|hsla?\(/)
    expect(css).not.toContain('.dark')
  })

  it('takes switches, marks and skeleton colour from core instead of redefining them', () => {
    expect(css).not.toMatch(/\[role='switch'\]/)
    expect(css).not.toMatch(/skeleton/)
    expect(css).not.toMatch(/hf-switch-row__track|hf-sel-mark/)
  })

  it('centres an 880px column with the canonical header and subtitle', () => {
    expect(view).toContain("import '../styles/notifications-visual.css'")
    expect(view).toContain('hf-theme hf-ui notifications-visual')
    expect(css).toMatch(/max-width:\s*880px/)
    expect(view).toContain('class="hf-page-header"')
    expect(view).toContain('class="hf-page-subtitle"')
    expect(copy).toContain("pageSubtitle: 'Elige qué avisos se envían por correo y a quién. Nada cambia hasta que guardas.'")
  })

  it('stacks the module label column above its rows on narrow containers', () => {
    expect(css).toMatch(/@container[^{]*\(max-width:\s*600px\)/)
    expect(css).toContain('.notifications-visual .nc-mod')
  })

  // T8 D2/D3 (browser 390): the band never lets «Activar todas» cover the module
  // name, and the paused notice stacks text above its link (artboard 04).
  const narrow = css.slice(css.indexOf('@container nc-page (max-width: 600px)'))
  const narrowRule = (selector: string) =>
    narrow.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? ''

  it('keeps the module name at its full width so «Activar todas» wraps below it, never over it', () => {
    expect(narrowRule('.notifications-visual .nc-mod__name')).toMatch(/flex: 1 0 auto;/)
    expect(narrowRule('.notifications-visual .nc-mod__all')).toMatch(/margin-left: auto;/)
  })

  it('stacks the paused notice text above its «Activar notificaciones» link on narrow containers', () => {
    expect(narrowRule('.notifications-visual .nc-notice__text')).toMatch(/flex-basis: calc\(100% - 1\.5rem\);/)
    expect(narrowRule('.notifications-visual .nc-notice__action')).toMatch(/margin: 0 0 -0\.25rem 1\.5rem;/)
  })

  // small-pending-2 P8: a control focused by keyboard scrolls into view above the sticky save bar
  // (about 70px tall on desktop, 97px when it wraps on phones) instead of sitting under it.
  it('keeps every focusable control clear of the sticky save bar when it scrolls into view', () => {
    const rule = css.match(/\.notifications-visual \.nc-groups :where\(([^)]*)\) \{([^}]*)\}/)
    expect(rule?.[1]).toBe("button, input, select, textarea, a[href], [tabindex]")
    expect(rule?.[2]).toMatch(/scroll-margin-bottom: 7\.5rem;/)
  })

  it('uses the shared selection primitives and HfSaveBar, never UCheckbox, USwitch or USelectMenu', () => {
    const all = [view, ...components].join('\n')
    expect(all).toContain('HfSwitchRow')
    expect(all).toContain('HfSelectableRows')
    expect(view).toContain('HfSaveBar')
    expect(all).not.toMatch(/<UCheckbox|<USwitch|<USelectMenu|type="checkbox"/)
  })
})

describe('sticky save bar sits flush on the panel bottom (small-pending-2 T5)', () => {
  // The dashboard scroll panel is `p-4 sm:p-6`, and a sticky `bottom: 0` respects the scroller's
  // padding: the bar floated 16/24px above the edge with the form scrolling past underneath it.
  const SELECTOR = String.raw`\.notifications-visual \.hf-save-bar\.nc-save-bar,\s*\.notifications-visual \.nc-readonly`

  it('sticks the bar and the read-only notice into the panel padding: 1rem on phones, 1.5rem from sm', () => {
    const phone = css.match(new RegExp(`\\n${SELECTOR} \\{([^}]*)\\}`))
    expect(phone?.[1]).toMatch(/bottom: -1rem;/)
    const sm = css.match(new RegExp(`@media \\(min-width: 640px\\) \\{\\s*${SELECTOR} \\{([^}]*)\\}`))
    expect(sm?.[1]).toMatch(/bottom: -1\.5rem;/)
  })

  it('leaves no competing `bottom: 0` on the read-only notice', () => {
    const notice = css.match(/\.notifications-visual \.nc-readonly \{\s*position: sticky;([^}]*)\}/)
    expect(notice).not.toBeNull()
    expect(notice![1]).not.toMatch(/bottom:/)
  })
})
