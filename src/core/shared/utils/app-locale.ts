import { es } from '@nuxt/ui/locale'

/**
 * The UApp locale: Nuxt UI's Spanish copy with the Mexican number code. Reka's
 * NumberField (UInputNumber) formats and parses with this code, so a dot is the
 * decimal separator (`1.5` is 1.5). Plain `es` reads a dot as thousands.
 */
export const appLocale = {
  ...es,
  code: 'es-MX',
  messages: {
    ...es.messages,
    // Nuxt UI's `es` has no title/description for the global search dialog, so its accessible
    // name read as the raw key «dashboardSearch.title».
    dashboardSearch: {
      ...es.messages.dashboardSearch,
      title: 'Buscar en el sistema',
      description: 'Busca páginas y acciones.',
    },
  },
}
