import { readFileSync } from 'node:fs'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import UModal from '@nuxt/ui/runtime/components/Modal.vue'
import UButton from '@nuxt/ui/runtime/components/Button.vue'

// UX audit 2026-12-09 X.1 (system «Pie de diálogo»): POS and product dialogs used Nuxt's 32px footer
// buttons and a 28px ✕. Shared opt-in `hf-dialog` on the UModal content: 44px footer buttons and ✕
// at every width, stacked full width below sm. Slideovers (`[data-side]`) are excluded.
const ui = readFileSync('src/core/shared/design-system/houndfe-ui.css', 'utf8')

function rule(selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return ui.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'm'))?.[1] ?? ''
}

const wrappers: VueWrapper[] = []
afterEach(() => {
  while (wrappers.length) wrappers.pop()!.unmount()
  document.body.innerHTML = ''
})

describe('hf-dialog footer sizing', () => {
  it('footer buttons and the header ✕ are as tall as a control', () => {
    expect(rule(".hf-ui.hf-dialog:not([data-side]) > [data-slot='footer'] button")).toContain('min-height: var(--hf-control-height)')
    const close = rule(".hf-ui.hf-dialog:not([data-side]) > [data-slot='header'] > button")
    expect(close).toContain('min-width: var(--hf-control-height)')
    expect(close).toContain('min-height: var(--hf-control-height)')
  })

  it('the selectors match the UModal structure (content > header > ✕, content > footer)', async () => {
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(UApp, null, {
            default: () =>
              h(
                UModal,
                { open: true, title: 'Diálogo', ui: { content: 'hf-dialog' } },
                { body: () => h('p', 'Cuerpo'), footer: () => h('div', [h(UButton, { label: 'Cancelar' }), h(UButton, { label: 'Confirmar' })]) },
              ),
          }),
      }),
      { attachTo: document.body },
    )
    wrappers.push(wrapper)
    await flushPromises()

    expect(document.querySelector(".hf-dialog:not([data-side]) > [data-slot='header'] > button")).not.toBeNull()
    expect(document.querySelectorAll(".hf-dialog:not([data-side]) > [data-slot='footer'] button")).toHaveLength(2)
  })
})
