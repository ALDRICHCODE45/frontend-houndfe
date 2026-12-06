import { computed, ref } from 'vue'
import type { GroupedPermissions } from '../interfaces/role.types'
import {
  getPermissionDescription,
  getPermissionLabel,
  getSubjectArea,
  getSubjectLabel,
  isSubjectHidden,
  PERMISSION_AREAS,
} from '../i18n/permissions'

type SubjectEntry = readonly [string, GroupedPermissions[string]]

export interface PermissionAreaGroup {
  id: string
  label: string
  subjects: SubjectEntry[]
}

/** Lowercase without accents, so «categorias» finds «Categorías» (ROLES-03). */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

const AREA_ORDER = new Map(PERMISSION_AREAS.map((area, index) => [area.id, index]))

/** Area order of the menu, then the visible Spanish name (ROLES-04). */
function compareSubjects(a: string, b: string): number {
  const byArea =
    (AREA_ORDER.get(getSubjectArea(a).id) ?? 0) - (AREA_ORDER.get(getSubjectArea(b).id) ?? 0)
  return byArea !== 0 ? byArea : getSubjectLabel(a).localeCompare(getSubjectLabel(b), 'es')
}

export function useRolePermissions(groupedPermissions: () => GroupedPermissions) {
  const search = ref('')
  const expandedSubjects = ref<Set<string>>(new Set())
  const selectedPermissionIds = ref<Set<string>>(new Set())

  /**
   * Visible source = backend payload minus subjects we never want users
   * to interact with from this slideover (super-admin wildcards,
   * deprecated modules). See src/features/admin/roles/i18n/permissions.ts.
   */
  const visibleGrouped = computed<GroupedPermissions>(() => {
    const source = groupedPermissions()
    const visible: GroupedPermissions = {}
    for (const [subject, permissions] of Object.entries(source)) {
      if (isSubjectHidden(subject)) continue
      visible[subject] = permissions
    }
    return visible
  })

  const subjects = computed(() => Object.keys(visibleGrouped.value))

  const filteredSubjects = computed<SubjectEntry[]>(() => {
    const searchTerm = fold(search.value.trim())
    const entries = Object.entries(visibleGrouped.value).sort(([a], [b]) => compareSubjects(a, b))

    if (!searchTerm) {
      return entries
    }

    return entries
      .map(([subject, permissions]) => {
        const subjectMatches =
          fold(getSubjectLabel(subject)).includes(searchTerm) ||
          fold(getSubjectArea(subject).label).includes(searchTerm)

        const filteredPermissions = permissions.filter((permission) => {
          const code = `${subject}:${permission.action}`.toLowerCase()
          const backendDescription = fold(permission.description ?? '')
          const humanLabel = fold(getPermissionLabel(subject, permission.action))
          const humanDescription = fold(getPermissionDescription(subject, permission.action))

          return (
            subjectMatches ||
            code.includes(searchTerm) ||
            backendDescription.includes(searchTerm) ||
            humanLabel.includes(searchTerm) ||
            humanDescription.includes(searchTerm)
          )
        })

        return [subject, filteredPermissions] as const
      })
      .filter(([, permissions]) => permissions.length > 0)
  })

  /** The filtered subjects under their area heading, in menu order. */
  const filteredAreas = computed<PermissionAreaGroup[]>(() => {
    const groups: PermissionAreaGroup[] = []
    for (const entry of filteredSubjects.value) {
      const area = getSubjectArea(entry[0])
      const last = groups[groups.length - 1]
      if (last?.id === area.id) last.subjects.push(entry)
      else groups.push({ id: area.id, label: area.label, subjects: [entry] })
    }
    return groups
  })

  const totalPermissions = computed(() =>
    Object.values(visibleGrouped.value).reduce((acc, permissions) => acc + permissions.length, 0),
  )

  // Only what the editor shows: grants of hidden subjects are kept on save but
  // never counted, so the footer matches the visible «x de y» (ROLES-19).
  const selectedCount = computed(() =>
    Object.values(visibleGrouped.value).reduce(
      (acc, permissions) =>
        acc + permissions.filter((permission) => selectedPermissionIds.value.has(permission.id)).length,
      0,
    ),
  )

  function isSubjectExpanded(subject: string) {
    return expandedSubjects.value.has(subject)
  }

  function toggleSubjectExpanded(subject: string) {
    const next = new Set(expandedSubjects.value)
    if (next.has(subject)) next.delete(subject)
    else next.add(subject)
    expandedSubjects.value = next
  }

  function isPermissionSelected(permissionId: string) {
    return selectedPermissionIds.value.has(permissionId)
  }

  function togglePermission(permissionId: string) {
    const next = new Set(selectedPermissionIds.value)
    if (next.has(permissionId)) next.delete(permissionId)
    else next.add(permissionId)
    selectedPermissionIds.value = next
  }

  function isSubjectChecked(subject: string) {
    const permissions = visibleGrouped.value[subject] ?? []
    if (permissions.length === 0) return false
    return permissions.every((permission) => selectedPermissionIds.value.has(permission.id))
  }

  function toggleSubject(subject: string) {
    const next = new Set(selectedPermissionIds.value)
    const permissions = visibleGrouped.value[subject] ?? []
    const allChecked = permissions.every((permission) => next.has(permission.id))

    permissions.forEach((permission) => {
      if (allChecked) next.delete(permission.id)
      else next.add(permission.id)
    })

    selectedPermissionIds.value = next
  }

  function setSelectedPermissions(permissionIds: string[]) {
    selectedPermissionIds.value = new Set(permissionIds)
  }

  function selectAll() {
    const next = new Set<string>()
    Object.values(visibleGrouped.value).forEach((permissions) => {
      permissions.forEach((permission) => next.add(permission.id))
    })
    selectedPermissionIds.value = next
  }

  function clearAll() {
    selectedPermissionIds.value = new Set()
  }

  function expandAll() {
    expandedSubjects.value = new Set(subjects.value)
  }

  return {
    search,
    filteredSubjects,
    filteredAreas,
    selectedPermissionIds,
    selectedCount,
    totalPermissions,
    isSubjectExpanded,
    toggleSubjectExpanded,
    isPermissionSelected,
    togglePermission,
    isSubjectChecked,
    toggleSubject,
    setSelectedPermissions,
    selectAll,
    clearAll,
    expandAll,
  }
}
