/**
 * The open tab of the chatbot settings screen, kept in `?tab=` (horario · fechas · plazos · ventana · agendadas)
 * so a reload or coming back keeps it; an unknown or missing value is «horario». The local ref is the source
 * of truth (a switch is visible before the router settles, so the view can focus a field on the next tick);
 * the URL follows with `replace` (tabs are not navigation steps) and the rest of the query is kept.
 */
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { ErrorSection } from '../utils/settingsValidation'

export const TAB_SLUGS: Record<ErrorSection, string> = {
  hours: 'horario',
  dates: 'fechas',
  sla: 'plazos',
  extras: 'ventana',
  sched: 'agendadas',
}

function fromQuery(raw: unknown): ErrorSection {
  const value = Array.isArray(raw) ? raw[0] : raw
  const found = (Object.keys(TAB_SLUGS) as ErrorSection[]).find((section) => TAB_SLUGS[section] === value)
  return found ?? 'hours'
}

export function useSettingsTab() {
  const route = useRoute()
  const router = useRouter()
  const active = ref<ErrorSection>(fromQuery(route.query.tab))

  watch(
    () => route.query.tab,
    (tab) => {
      active.value = fromQuery(tab)
    },
  )

  function select(section: ErrorSection) {
    active.value = section
    if (route.query.tab === TAB_SLUGS[section]) return
    void router.replace({ query: { ...route.query, tab: TAB_SLUGS[section] } })
  }

  return { active, select }
}
