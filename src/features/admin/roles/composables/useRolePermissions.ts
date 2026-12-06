import { computed, ref } from 'vue'
import type { GroupedPermissions } from '../interfaces/role.types'
import {
  comparePermissionActions,
  getPermissionDescription,
  getPermissionLabel,
  getPermissionModule,
  getPermissionModuleById,
  getPermissionModuleIndex,
  getSubjectLabel,
  isSubjectHidden,
  PERMISSION_AREAS,
} from '../i18n/permissions'

/** A backend permission plus the subject it belongs to (a module can hold several). */
export type ModulePermission = GroupedPermissions[string][number] & { subject: string }

/** `[moduleId, permissions]`, permissions in subject order then S5c action order. */
export type ModuleEntry = readonly [string, ModulePermission[]]

export interface PermissionAreaGroup {
  id: string
  label: string
  modules: ModuleEntry[]
}

/** Lowercase without accents, so «categorias» finds «Categorías» (ROLES-03). */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

const AREA_ORDER = new Map(PERMISSION_AREAS.map((area, index) => [area.id, index]))

function areaOf(moduleId: string) {
  const id = getPermissionModuleById(moduleId).area
  return PERMISSION_AREAS.find((area) => area.id === id) ?? PERMISSION_AREAS[PERMISSION_AREAS.length - 1]!
}

/**
 * Area order of the menu, then the workflow order of PERMISSION_MODULES (S5b,
 * never alphabetical). Modules without curated entry go last in their area,
 * by visible name.
 */
function compareModules(a: string, b: string): number {
  const byArea = (AREA_ORDER.get(areaOf(a).id) ?? 0) - (AREA_ORDER.get(areaOf(b).id) ?? 0)
  if (byArea !== 0) return byArea
  const byIndex = getPermissionModuleIndex(a) - getPermissionModuleIndex(b)
  if (byIndex !== 0) return byIndex
  return getPermissionModuleById(a).label.localeCompare(getPermissionModuleById(b).label, 'es')
}

export function useRolePermissions(groupedPermissions: () => GroupedPermissions) {
  const search = ref('')
  const expandedModules = ref<Set<string>>(new Set())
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

  /** Visible permissions per module: subjects in module order, then actions in S5c order. */
  const modules = computed<ModuleEntry[]>(() => {
    const byModule = new Map<string, ModulePermission[]>()
    for (const [subject, permissions] of Object.entries(visibleGrouped.value)) {
      const id = getPermissionModule(subject).id
      const list = byModule.get(id) ?? []
      for (const permission of permissions) list.push({ ...permission, subject })
      byModule.set(id, list)
    }
    return [...byModule.entries()]
      .map(([id, permissions]) => {
        const subjects = getPermissionModuleById(id).subjects
        const sorted = [...permissions].sort(
          (a, b) =>
            subjects.indexOf(a.subject) - subjects.indexOf(b.subject) ||
            comparePermissionActions(a.action, b.action),
        )
        return [id, sorted] as const
      })
      .filter(([, permissions]) => permissions.length > 0)
      .sort(([a], [b]) => compareModules(a, b))
  })

  const permissionsByModule = computed(() => new Map(modules.value))

  const filteredModules = computed<ModuleEntry[]>(() => {
    const searchTerm = fold(search.value.trim())
    if (!searchTerm) return modules.value

    return modules.value
      .map(([id, permissions]) => {
        const moduleMatches =
          fold(getPermissionModuleById(id).label).includes(searchTerm) ||
          fold(areaOf(id).label).includes(searchTerm)

        const filteredPermissions = permissions.filter((permission) => {
          const { subject, action } = permission
          const code = `${subject}:${action}`.toLowerCase()
          return (
            moduleMatches ||
            fold(getSubjectLabel(subject)).includes(searchTerm) ||
            code.includes(searchTerm) ||
            fold(permission.description ?? '').includes(searchTerm) ||
            fold(getPermissionLabel(subject, action)).includes(searchTerm) ||
            fold(getPermissionDescription(subject, action)).includes(searchTerm)
          )
        })

        return [id, filteredPermissions] as const
      })
      .filter(([, permissions]) => permissions.length > 0)
  })

  /** The filtered modules under their area heading, in menu order. */
  const filteredAreas = computed<PermissionAreaGroup[]>(() => {
    const groups: PermissionAreaGroup[] = []
    for (const entry of filteredModules.value) {
      const area = areaOf(entry[0])
      const last = groups[groups.length - 1]
      if (last?.id === area.id) last.modules.push(entry)
      else groups.push({ id: area.id, label: area.label, modules: [entry] })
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

  function isModuleExpanded(moduleId: string) {
    return expandedModules.value.has(moduleId)
  }

  function toggleModuleExpanded(moduleId: string) {
    const next = new Set(expandedModules.value)
    if (next.has(moduleId)) next.delete(moduleId)
    else next.add(moduleId)
    expandedModules.value = next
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

  function isModuleChecked(moduleId: string) {
    const permissions = permissionsByModule.value.get(moduleId) ?? []
    if (permissions.length === 0) return false
    return permissions.every((permission) => selectedPermissionIds.value.has(permission.id))
  }

  /** Select, or clear when all are selected, every permission of all the module subjects. */
  function toggleModule(moduleId: string) {
    const next = new Set(selectedPermissionIds.value)
    const permissions = permissionsByModule.value.get(moduleId) ?? []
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
    expandedModules.value = new Set(modules.value.map(([id]) => id))
  }

  return {
    search,
    filteredModules,
    filteredAreas,
    selectedPermissionIds,
    selectedCount,
    totalPermissions,
    isModuleExpanded,
    toggleModuleExpanded,
    isPermissionSelected,
    togglePermission,
    isModuleChecked,
    toggleModule,
    setSelectedPermissions,
    selectAll,
    clearAll,
    expandAll,
  }
}
