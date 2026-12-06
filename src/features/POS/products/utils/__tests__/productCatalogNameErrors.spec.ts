import { describe, expect, it } from 'vitest'
import { existingCatalogNameError, findCatalogEntryByName } from '../productCatalogNameErrors'

// PRODUCTOS-20 (handoff 50 §6): 409 ENTITY_ALREADY_EXISTS names the EXISTING record.
const conflict = (message: string) => ({ response: { status: 409, data: { statusCode: 409, error: 'ENTITY_ALREADY_EXISTS', message } } })

describe('existingCatalogNameError', () => {
  it('reads the existing brand and says it in Spanish', () => {
    expect(existingCatalogNameError(conflict('Brand "Kong" already exists'), 'brand'))
      .toEqual({ name: 'Kong', message: 'Ya existe la marca «Kong».' })
  })

  it('reads the existing category', () => {
    expect(existingCatalogNameError(conflict('Category "Acuario" already exists'), 'category'))
      .toEqual({ name: 'Acuario', message: 'Ya existe la categoría «Acuario».' })
  })

  it('is null for another error or another kind', () => {
    expect(existingCatalogNameError(conflict('Category "Acuario" already exists'), 'brand')).toBeNull()
    expect(existingCatalogNameError({ response: { status: 400, data: { message: 'x' } } }, 'brand')).toBeNull()
  })
})

describe('findCatalogEntryByName', () => {
  const brands = [{ id: 'b1', name: 'Kong' }, { id: 'b2', name: 'Jabón Líquido' }]
  it('finds the entry ignoring case, accents and repeated spaces, like the server', () => {
    expect(findCatalogEntryByName(brands, 'KONG')?.id).toBe('b1')
    expect(findCatalogEntryByName(brands, 'jabon   liquido')?.id).toBe('b2')
    expect(findCatalogEntryByName(brands, 'Nupec')).toBeNull()
  })
})
