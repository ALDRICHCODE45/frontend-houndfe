// navigation.s5Labels.spec.ts — T7 (L11) / S5: the sidebar uses the same words as the role editor
// («Personal», «Configuración», «Tienda en línea»), never «RR.HH.», «Sistema» or «Catálogo online».
// Routes, ids and permissions stay the same.
import { describe, expect, it } from 'vitest'
import { navigationGroups } from '../navigation.registry'

const group = (id: string) => navigationGroups.find((g) => g.id === id)!

describe('sidebar labels match the role editor (S5)', () => {
  it('names the HR group «Personal» and the settings group «Configuración»', () => {
    expect(group('rrhh').label).toBe('Personal')
    expect(group('sistema').label).toBe('Configuración')
  })

  it('names the online store settings entry «Tienda en línea», same route and permission', () => {
    const entry = group('sistema').children.find((c) => c.id === 'sistema-catalog-settings')!
    expect(entry.label).toBe('Tienda en línea')
    expect(entry.to).toBe('/system/catalog-settings')
    expect(entry.permission).toEqual(['read', 'TenantCatalogSettings'])
  })

  it('no longer shows the old names anywhere in the sidebar', () => {
    const labels = navigationGroups.flatMap((g) => [g.label, ...g.children.map((c) => c.label)])
    for (const old of ['RR.HH.', 'Sistema', 'Catálogo online']) expect(labels).not.toContain(old)
  })
})
