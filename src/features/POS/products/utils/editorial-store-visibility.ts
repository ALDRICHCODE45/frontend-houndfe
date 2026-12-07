/**
 * D34 (owner, PRODUCTOS-03): «Dejar la opción como está y que el editor avise cuándo la ficha se
 * ve y cuándo no». Whether the online store shows the published sheet depends on the branch
 * switch `catalogRequiresPublishedEditorial` («Mostrar solo productos con ficha publicada»,
 * GET /tenants/:tenantId/catalog-settings, handoff 07). With it off, the store shows the
 * operational name and description, whatever is published. The backend decides; this only says it.
 */

export interface EditorialStoreSettings {
  catalogRequiresPublishedEditorial: boolean
  catalogPublished: boolean
}

export interface EditorialStoreVisibility {
  /** null while the setting is unknown (no read:TenantCatalogSettings, or a failed read). */
  visible: boolean | null
  tone: 'success' | 'warning' | 'neutral'
  /** The notice of the editor. */
  text: string
  /** What publishing will change, for the «Publicar» confirmation. */
  onPublish: string
}

const SWITCH = '«Mostrar solo productos con ficha publicada»'
const PLACE = 'Configuración › Tienda en línea'

export function editorialStoreVisibility(
  settings: EditorialStoreSettings | null,
  state: { published: boolean },
): EditorialStoreVisibility {
  if (!settings) {
    return {
      visible: null,
      tone: 'neutral',
      text: `La ficha publicada se ve en la tienda en línea solo si la sucursal tiene encendido ${SWITCH} (${PLACE}). Si no puedes verlo, pide a un administrador que lo revise.`,
      onPublish: `La ficha se verá en la tienda en línea solo si la sucursal tiene encendido ${SWITCH}.`,
    }
  }
  if (!settings.catalogPublished) {
    return {
      visible: false,
      tone: 'warning',
      text: `La tienda en línea está apagada: nadie ve esta ficha hasta que se publique el catálogo en ${PLACE}.`,
      onPublish: 'La tienda en línea está apagada: nadie verá esta ficha hasta que se publique el catálogo.',
    }
  }
  if (!settings.catalogRequiresPublishedEditorial) {
    return {
      visible: false,
      tone: 'warning',
      text: `La tienda en línea no muestra esta ficha: sigue mostrando el nombre y la descripción del producto. Para que se vea, enciende ${SWITCH} en ${PLACE} (al encenderlo, los productos sin ficha publicada salen de la tienda).`,
      onPublish: `La tienda en línea seguirá mostrando el nombre y la descripción del producto: esta ficha se verá cuando se encienda ${SWITCH} en ${PLACE}.`,
    }
  }
  return state.published
    ? {
        visible: true,
        tone: 'success',
        text: 'La tienda en línea muestra la versión publicada de esta ficha. Los cambios del borrador se ven hasta que los publiques.',
        onPublish: 'La tienda en línea mostrará este título y esta descripción.',
      }
    : {
        visible: false,
        tone: 'warning',
        text: 'Este producto no aparece en la tienda en línea hasta que publiques su ficha.',
        onPublish: 'La tienda en línea mostrará este título y esta descripción.',
      }
}
