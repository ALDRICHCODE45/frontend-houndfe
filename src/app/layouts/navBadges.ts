import type { BadgeProps, NavigationMenuItem } from '@nuxt/ui'

/** A quiet count chip on a nav entry (`4`, `99+`), in the warning tone of «pendiente». */
export function navCountBadge(count: number): BadgeProps {
  return {
    label: count > 99 ? '99+' : String(count),
    color: 'warning',
    variant: 'soft',
    size: 'sm',
    class: 'hf-shell-nav-count tabular-nums',
  }
}

/** The count could not be loaded: a quiet «!» chip with a Spanish accessible name (F2). */
export function navErrorBadge(): BadgeProps & { 'aria-label': string; title: string } {
  return {
    label: '!',
    color: 'error',
    variant: 'soft',
    size: 'sm',
    class: 'hf-shell-nav-count',
    'aria-label': 'No se pudo cargar el conteo',
    title: 'No se pudo cargar el conteo',
  }
}

/**
 * Decorates nav children whose `to` has a count (`{ '/pos/reembolsos': 4 }`), and their group
 * with the sum, so a closed group still shows that something is pending. A count of 0 shows
 * nothing; `null` means the count failed and shows the error chip (on the group only when no
 * sibling counts). `useSidebar` keeps only the permission-filtered tree.
 */
export function withNavBadges(
  items: NavigationMenuItem[],
  counts: Record<string, number | null>,
): NavigationMenuItem[] {
  const countFor = (to: unknown) => (typeof to === 'string' ? (counts[to] ?? 0) : 0)
  const failed = (to: unknown) => typeof to === 'string' && to in counts && counts[to] === null
  return items.map((item) => {
    if (!item.children) return item
    const total = item.children.reduce((sum, child) => sum + countFor(child.to), 0)
    const anyFailed = item.children.some((child) => failed(child.to))
    const groupBadge = total > 0 ? { badge: navCountBadge(total) } : anyFailed ? { badge: navErrorBadge() } : {}
    return {
      ...item,
      ...groupBadge,
      children: item.children.map((child) => {
        if (failed(child.to)) return { ...child, badge: navErrorBadge() }
        const count = countFor(child.to)
        return count > 0 ? { ...child, badge: navCountBadge(count) } : child
      }),
    }
  })
}
