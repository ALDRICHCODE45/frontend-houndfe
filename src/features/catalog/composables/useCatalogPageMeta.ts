import { onBeforeUnmount, toValue, watchEffect, type MaybeRefOrGetter } from 'vue'
import type { CatalogPageMeta } from '../utils/page-meta'

type MetaTag = { attribute: 'name' | 'property'; key: string }

const TAGS: Array<MetaTag & { field: keyof CatalogPageMeta }> = [
  { attribute: 'name', key: 'description', field: 'description' },
  { attribute: 'property', key: 'og:title', field: 'title' },
  { attribute: 'property', key: 'og:description', field: 'description' },
]

/**
 * Keeps the document title, `meta description` and the Open Graph title/description of a store
 * page (CHATBOT-CATALOGO-03). Leaving the page restores what was there, so the store's title never
 * sticks to the system screens of the same app.
 */
export function useCatalogPageMeta(meta: MaybeRefOrGetter<CatalogPageMeta>) {
  if (typeof document === 'undefined') return
  const previousTitle = document.title
  const restore: Array<() => void> = []

  function tagFor({ attribute, key }: MetaTag): HTMLMetaElement {
    const found = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
    if (found) {
      const before = found.getAttribute('content')
      restore.push(() =>
        before === null ? found.removeAttribute('content') : found.setAttribute('content', before),
      )
      return found
    }
    const created = document.createElement('meta')
    created.setAttribute(attribute, key)
    document.head.append(created)
    restore.push(() => created.remove())
    return created
  }

  const tags = TAGS.map((tag) => ({ field: tag.field, element: tagFor(tag) }))

  watchEffect(() => {
    const current = toValue(meta)
    document.title = current.title
    for (const { field, element } of tags) element.setAttribute('content', current[field])
  })

  onBeforeUnmount(() => {
    document.title = previousTitle
    for (const undo of restore) undo()
  })
}
