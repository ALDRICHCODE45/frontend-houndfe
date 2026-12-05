import { navigationGroups } from '@/app/navigation/navigation.registry'
import { DASHBOARD_NAV_ITEM } from '@/app/navigation/navigation.landing'
import { filterAccessibleGroups, type CanAccess } from '@/app/navigation/navigation.access'
import type { SearchEntry } from '../types'
import { PAGE_COPY } from './pageCopy'

/**
 * Pages from the shared nav registry, with the SAME gate as the sidebar
 * (`filterAccessibleGroups` + the permissioned Resumen entry). Title = the page
 * name; context line = its module and what it is for.
 */
export function buildPageEntries(canAccess: CanAccess, navigate: (to: string) => void): SearchEntry[] {
  const entries: SearchEntry[] = []

  if (canAccess(DASHBOARD_NAV_ITEM.permission, DASHBOARD_NAV_ITEM.requiresSuperAdmin)) {
    const copy = PAGE_COPY[DASHBOARD_NAV_ITEM.id]
    entries.push({
      id: `page:${DASHBOARD_NAV_ITEM.id}`,
      group: 'pages',
      title: DASHBOARD_NAV_ITEM.label,
      context: copy?.description ?? '',
      keywords: copy?.keywords,
      icon: DASHBOARD_NAV_ITEM.icon,
      recent: { kind: 'page', refId: DASHBOARD_NAV_ITEM.to, label: DASHBOARD_NAV_ITEM.label },
      run: () => navigate(DASHBOARD_NAV_ITEM.to),
    })
  }

  for (const group of filterAccessibleGroups(navigationGroups, canAccess)) {
    for (const child of group.children) {
      const copy = PAGE_COPY[child.id]
      entries.push({
        id: `page:${child.id}`,
        group: 'pages',
        title: child.label,
        context: copy ? `${group.label} · ${copy.description}` : group.label,
        keywords: copy?.keywords,
        icon: child.icon,
        // T3c: a page recent is its route (≤ 200 chars) and title.
        recent: { kind: 'page', refId: child.to, label: child.label },
        run: () => navigate(child.to),
      })
    }
  }

  return entries
}
