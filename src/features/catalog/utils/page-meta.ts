/**
 * Tab title and description of each public store page (CHATBOT-CATALOGO-03): the browser tab,
 * the history and a search engine tell the pages apart. Plain text only; the page sets them.
 */
export interface CatalogPageMeta {
  title: string
  description: string
}

const BRAND = 'HoundFe'
const DESCRIPTION_MAX = 160

/** Collapses the spaces of a typed text, so «croqueta   perro» reads as typed once. */
const squash = (text: string) => text.replace(/\s+/g, ' ').trim()

function plainText(text: string | null | undefined): string {
  return squash((text ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+([.,;:!?])/g, '$1')
}

function clip(text: string): string {
  return text.length <= DESCRIPTION_MAX ? text : `${text.slice(0, DESCRIPTION_MAX - 1).trimEnd()}…`
}

const listingDescription = (branchName: string) =>
  `Productos, precios y disponibilidad de ${branchName}. Precios en pesos mexicanos (MXN).`

export function listingPageMeta(input: {
  branchName: string | null
  /** The slug names no published branch. */
  branchMissing?: boolean
  categoryName?: string | null
  search?: string | null
}): CatalogPageMeta {
  const { branchName } = input
  if (!branchName) {
    return input.branchMissing
      ? {
          title: `Catálogo no encontrado · ${BRAND}`,
          description: 'Elige una de las sucursales con catálogo publicado.',
        }
      : {
          title: `Catálogo en línea · ${BRAND}`,
          description: 'Elige una sucursal para ver sus productos, precios y disponibilidad.',
        }
  }
  const search = squash(input.search ?? '')
  const category = squash(input.categoryName ?? '')
  const title = search
    ? `Buscar «${search}» · ${branchName}`
    : category
      ? `${category} · ${branchName}`
      : `Catálogo de ${branchName} · ${BRAND}`
  return { title, description: listingDescription(branchName) }
}

export function productPageMeta(input: {
  productName: string | null
  branchName: string | null
  description?: string | null
  notFound?: boolean
}): CatalogPageMeta {
  const { productName, branchName } = input
  if (!productName) {
    if (input.notFound) {
      return {
        title: `Producto no disponible · ${BRAND}`,
        description: 'Este producto ya no está en el catálogo. Mira lo que hay disponible hoy.',
      }
    }
    return listingPageMeta({ branchName })
  }
  const text = plainText(input.description)
  return {
    title: branchName ? `${productName} · ${branchName}` : `${productName} · ${BRAND}`,
    description: clip(
      text ||
        (branchName
          ? `${productName} en ${branchName}: precio y disponibilidad.`
          : `${productName}: precio y disponibilidad.`),
    ),
  }
}
