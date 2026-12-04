import type { InjectionKey, Ref } from 'vue'

/**
 * T4a (pos-sale-ux-redesign S1): the dashboard navbar lends its left side to the
 * POS sale screen, which teleports its open-sale tabs there (board 01 · A,
 * «pestañas en la barra superior»). The layout renders the target only on that
 * screen and provides the element; a view rendered without the layout (unit
 * tests, other layouts) gets `null` and keeps its content in place.
 */
export const SHELL_NAVBAR_SLOT_KEY: InjectionKey<Readonly<Ref<HTMLElement | null>>> =
  Symbol('hf-shell-navbar-slot')
