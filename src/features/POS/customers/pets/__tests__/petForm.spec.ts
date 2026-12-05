/** Form → payload rules (handoff 27 §2–§3.3) and the Spanish labels. */
import { describe, expect, it } from 'vitest'
import {
  petAgeLabel,
  emptyPetForm,
  petSizeLabel,
  petSpeciesLabel,
  petToForm,
  toCreatePetPayload,
  toUpdatePetPayload,
  validatePetForm,
} from '../petForm'
import { makePet } from './pet.fixture'

describe('Spanish labels', () => {
  it('names DOG and CAT, and OTHER by its speciesOther', () => {
    expect(petSpeciesLabel(makePet({ species: 'DOG' }))).toBe('Perro')
    expect(petSpeciesLabel(makePet({ species: 'CAT' }))).toBe('Gato')
    expect(petSpeciesLabel(makePet({ species: 'OTHER', speciesOther: 'Hurón' }))).toBe('Hurón')
    expect(petSizeLabel('SMALL')).toBe('Chico')
    expect(petSizeLabel(null)).toBeNull()
  })
})

describe('toCreatePetPayload', () => {
  it('sends approxAge only with the numbers typed, no date, and omits blanks', () => {
    const payload = toCreatePetPayload({
      ...emptyPetForm(),
      name: '  Bruno ',
      species: 'DOG',
      ageMode: 'approx',
      approxYears: null,
      approxMonths: 10,
      allergies: 'Pollo',
      breed: '   ',
    })
    expect(payload).toEqual({
      name: 'Bruno',
      species: 'DOG',
      approxAge: { months: 10 },
      allergies: 'Pollo',
    })
  })

  it('sends an exact date with EXACT precision and no approxAge', () => {
    const payload = toCreatePetPayload({
      ...emptyPetForm(),
      name: 'Mishi',
      species: 'CAT',
      ageMode: 'date',
      birthDate: '2024-03-15',
      approxYears: 3,
    })
    expect(payload).toEqual({
      name: 'Mishi',
      species: 'CAT',
      birthDate: '2024-03-15',
      birthDatePrecision: 'EXACT',
    })
  })

  it('keeps speciesOther only for OTHER', () => {
    const base = { ...emptyPetForm(), name: 'Pepe', speciesOther: 'Hurón' }
    expect(toCreatePetPayload({ ...base, species: 'OTHER' }).speciesOther).toBe('Hurón')
    expect(toCreatePetPayload({ ...base, species: 'DOG' })).not.toHaveProperty('speciesOther')
  })
})

describe('toUpdatePetPayload', () => {
  const pet = makePet()

  it('sends only the version when nothing changed (approximate age kept as is)', () => {
    expect(toUpdatePetPayload(pet, petToForm(pet))).toEqual({ version: 3 })
  })

  it('sends only the changed fields and null to clear', () => {
    const form = { ...petToForm(pet), allergies: '', notes: 'Nervioso con el ruido', size: null }
    expect(toUpdatePetPayload(pet, form)).toEqual({
      version: 3,
      allergies: null,
      notes: 'Nervioso con el ruido',
      size: null,
    })
  })

  it('edits an approximate age with a new approxAge, never rebuilding it from birthDate', () => {
    const form = petToForm(pet)
    expect(form.ageMode).toBe('approx')
    expect(form.approxYears).toBeNull()
    expect(form.approxMonths).toBeNull()
    expect(toUpdatePetPayload(pet, { ...form, approxYears: 2 })).toEqual({
      version: 3,
      approxAge: { years: 2 },
    })
  })

  it('clears the age with birthDate null and switches to an exact date without approxAge', () => {
    expect(toUpdatePetPayload(pet, { ...petToForm(pet), ageMode: 'none' })).toEqual({
      version: 3,
      birthDate: null,
    })
    const exact = makePet({ birthDate: '2024-03-15', birthDatePrecision: 'EXACT' })
    expect(petToForm(exact)).toMatchObject({ ageMode: 'date', birthDate: '2024-03-15' })
    expect(toUpdatePetPayload(exact, { ...petToForm(exact), birthDate: '2024-04-01' })).toEqual({
      version: 3,
      birthDate: '2024-04-01',
      birthDatePrecision: 'EXACT',
    })
  })

  it('changing species to OTHER sends speciesOther; away from OTHER lets the server clear it', () => {
    expect(
      toUpdatePetPayload(pet, { ...petToForm(pet), species: 'OTHER', speciesOther: 'Hurón' }),
    ).toEqual({ version: 3, species: 'OTHER', speciesOther: 'Hurón' })
    const other = makePet({ species: 'OTHER', speciesOther: 'Hurón' })
    expect(toUpdatePetPayload(other, { ...petToForm(other), species: 'CAT' })).toEqual({
      version: 3,
      species: 'CAT',
    })
  })
})

describe('validatePetForm', () => {
  const today = '2026-11-23'

  it('requires a name, speciesOther for OTHER, a past date and whole approx numbers', () => {
    expect(validatePetForm({ ...emptyPetForm(), name: ' ' }, today)).toHaveProperty('name')
    expect(
      validatePetForm({ ...emptyPetForm(), name: 'P', species: 'OTHER' }, today),
    ).toHaveProperty('speciesOther')
    expect(
      validatePetForm(
        { ...emptyPetForm(), name: 'P', ageMode: 'date', birthDate: '2027-01-01' },
        today,
      ),
    ).toHaveProperty('birthDate')
    expect(
      validatePetForm({ ...emptyPetForm(), name: 'P', ageMode: 'approx', approxYears: 51 }, today),
    ).toHaveProperty('approxAge')
    expect(
      validatePetForm(
        { ...emptyPetForm(), name: 'Bruno', ageMode: 'approx', approxMonths: 10 },
        today,
      ),
    ).toEqual({})
  })

  it('approximate age with both numbers blank is an error, unless a stored one is kept', () => {
    const blank = { ...emptyPetForm(), name: 'Bruno', ageMode: 'approx' as const }
    expect(validatePetForm(blank, today)).toHaveProperty('approxAge')
    expect(validatePetForm(blank, today, null)).toHaveProperty('approxAge')
    const exact = makePet({ birthDate: '2024-03-15', birthDatePrecision: 'EXACT' })
    expect(validatePetForm(blank, today, exact)).toHaveProperty('approxAge')
    expect(validatePetForm(blank, today, makePet({ birthDate: null }))).toHaveProperty('approxAge')
    // makePet() carries an approximate age (MONTH precision): blank keeps «~10 meses».
    expect(validatePetForm(blank, today, makePet())).toEqual({})
  })
})

// Audit CLIENTES-08: «Edad aproximada: 3 años» is stored as January 1 with YEAR precision, so in
// December the server label reads «~3 años 11 meses». The list keeps it in years.
describe('petAgeLabel (CLIENTES-08)', () => {
  it('keeps a YEAR-precision label in years', () => {
    expect(petAgeLabel(makePet({ birthDatePrecision: 'YEAR', ageLabel: '~3 años 11 meses' }))).toBe('~3 años')
    expect(petAgeLabel(makePet({ birthDatePrecision: 'YEAR', ageLabel: '~1 año 1 mes' }))).toBe('~1 año')
  })

  it('shows every other label as the server sends it', () => {
    expect(petAgeLabel(makePet({ birthDatePrecision: 'MONTH', ageLabel: '~1 año 4 meses' }))).toBe('~1 año 4 meses')
    expect(petAgeLabel(makePet({ birthDatePrecision: 'YEAR', ageLabel: '~11 meses' }))).toBe('~11 meses')
    expect(petAgeLabel(makePet({ birthDatePrecision: 'EXACT', ageLabel: '3 años 2 meses' }))).toBe('3 años 2 meses')
    expect(petAgeLabel(makePet({ birthDate: null, birthDatePrecision: null, ageLabel: null }))).toBeNull()
  })
})
