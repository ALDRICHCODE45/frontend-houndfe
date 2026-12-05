/**
 * AUTH-RRHH-03 — «Editar perfil» saves when an optional select is empty and
 * shows Spanish errors next to the field and by the button.
 * AUTH-RRHH-05 — Spanish validation messages in the HR forms.
 * AUTH-RRHH-06 — contract type and modality are chosen, never defaulted.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import type { Employee } from '../interfaces/employee.types'
import {
  CreateEmployeeFormSchema,
  buildCreateEmployeeFormState,
} from '../composables/useCreateEmployeeForm'
import { EditEmployeeFormSchema, buildEditEmployeeFormState } from '../composables/useEditEmployeeForm'
import {
  AddPositionChangeDtoSchema,
  CreateEmergencyContactDtoSchema,
  CreateTimeOffDtoSchema,
  TerminateEmployeeDtoSchema,
} from '../interfaces/employee.types'
import { EMPLOYEE_ERROR_MAP } from '../interfaces/errors'
import { extractDomainErrorCode } from '../composables/useCreateEmployee'

const update = vi.hoisted(() => vi.fn())
vi.mock('../composables/useUpdateEmployee', () => ({ useUpdateEmployee: () => ({ mutateAsync: update, isPending: ref(false) }) }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => ({ currentTenantId: 'test-tenant' }) }))
vi.mock('../composables/useManagerResolution', () => ({ useManagerResolution: () => ({ managerMap: ref(new Map()) }) }))
vi.mock('../composables/useManagerPicker', () => ({ useManagerPicker: () => ({ search: ref(''), isOpen: ref(false), managers: ref([]), isLoading: ref(false) }) }))

import EmployeeEditSlideover from '../components/EmployeeEditSlideover.vue'

const employee: Employee = {
  id: 'employee-new', employeeNumber: 'EMP-010', fullName: 'Audit Colaborador',
  email: null, status: 'ACTIVE', contractType: 'PERMANENT', workModality: 'ONSITE',
  currentPosition: null, currentDepartment: null, managerId: null,
  hireDate: '2026-12-05', terminationDate: null, photoFileId: null, cvFileId: null,
  nationalIdType: null, nationalId: null,
}

function messages(result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } }) {
  return Object.fromEntries((result.error?.issues ?? []).map((issue) => [String(issue.path[0]), issue.message]))
}

const settle = async () => {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 20))
  await flushPromises()
}

async function mountEdit(subject: Employee) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { template: '<div />' } }] })
  await router.push('/')
  await router.isReady()
  const wrapper = mount(defineComponent({
    setup() {
      const open = ref(true)
      return () => h(UApp, null, { default: () => h(EmployeeEditSlideover, {
        employee: subject, open: open.value, 'onUpdate:open': (value: boolean) => { open.value = value },
      }) })
    },
  }), { attachTo: document.body, global: { plugins: [router] } })
  await settle()
  return wrapper
}

function submitEdit() {
  document.querySelector<HTMLFormElement>('#edit-employee-form')!.dispatchEvent(new Event('submit'))
}

afterEach(() => {
  document.body.innerHTML = ''
  update.mockReset()
})

describe('«Editar perfil» (AUTH-RRHH-03)', () => {
  it('saves a record without identity document and does not send an empty document type', async () => {
    update.mockResolvedValue(undefined)
    await mountEdit(employee)
    submitEdit()
    await settle()
    expect(update).toHaveBeenCalledTimes(1)
    const dto = update.mock.calls[0]![0].dto
    expect(dto).not.toHaveProperty('nationalIdType')
    expect(dto).not.toHaveProperty('email')
    expect(dto).not.toHaveProperty('managerId')
  })

  it('shows a Spanish error under the field and a summary by the button, without saving', async () => {
    await mountEdit({ ...employee, email: 'correo-malo' })
    submitEdit()
    await settle()
    expect(update).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Correo no válido')
    expect(document.body.textContent).not.toMatch(/Invalid|String must/)
    const summary = document.querySelector('[data-testid="edit-employee-error-summary"]')
    expect(summary?.textContent).toContain('Correo electrónico')
  })

  it('«Fecha de ingreso» is an editable field and its value is sent (AUTH-RRHH-01)', async () => {
    update.mockResolvedValue(undefined)
    await mountEdit({ ...employee, hireDate: '2019-01-07' })
    expect(document.body.textContent).not.toContain('(no editable)')
    expect(document.querySelector('[data-testid="edit-employee-hire-date"]')).not.toBeNull()
    submitEdit()
    await settle()
    expect(update.mock.calls[0]![0].dto.hireDate).toBe('2019-01-07')
  })

  it('the edit form schema accepts every optional select left empty', () => {
    const state = buildEditEmployeeFormState(employee)
    expect(EditEmployeeFormSchema.safeParse(state).success).toBe(true)
  })
})

describe('«Nuevo colaborador» validation (AUTH-RRHH-05/06)', () => {
  it('names each missing field in Spanish', () => {
    const errors = messages(CreateEmployeeFormSchema.safeParse(buildCreateEmployeeFormState()))
    expect(errors.employeeNumber).toBe('Escribe el número de empleado')
    expect(errors.firstName).toBe('Escribe el nombre')
    expect(errors.lastName).toBe('Escribe el apellido')
    expect(errors.hireDate).toBe('Elige la fecha de ingreso')
  })

  it('requires choosing contract type and modality instead of saving a default', () => {
    const errors = messages(CreateEmployeeFormSchema.safeParse(buildCreateEmployeeFormState()))
    expect(errors.contractType).toBe('Elige el tipo de contrato')
    expect(errors.workModality).toBe('Elige la modalidad')
  })

  it('rejects a malformed email and phone with Spanish messages', () => {
    const errors = messages(CreateEmployeeFormSchema.safeParse({
      ...buildCreateEmployeeFormState(), email: 'correo-malo', phone: 'abc',
    }))
    expect(errors.email).toBe('Correo no válido')
    expect(errors.phone).toBe('Teléfono no válido: usa solo números, espacios, +, - y paréntesis')
  })

  it('accepts a phone written as shown in the placeholder', () => {
    const errors = messages(CreateEmployeeFormSchema.safeParse({
      ...buildCreateEmployeeFormState(), phone: '+52 55 1234 5678',
    }))
    expect(errors.phone).toBeUndefined()
  })

  it('translates the duplicated employee number code the backend sends', () => {
    const error = { response: { status: 409, data: { error: 'DUPLICATE_EMPLOYEE_NUMBER' } } }
    const code = extractDomainErrorCode(error)
    expect(code).toBe('DUPLICATE_EMPLOYEE_NUMBER')
    expect(EMPLOYEE_ERROR_MAP[code!]).toBe('Ya existe un colaborador con ese número de empleado.')
  })
})

describe('other HR forms speak Spanish (AUTH-RRHH-05)', () => {
  it('termination', () => {
    const errors = messages(TerminateEmployeeDtoSchema.safeParse({ terminationDate: '', terminationReason: '' }))
    expect(errors.terminationDate).toBe('Elige la fecha de baja')
    expect(errors.terminationReason).toBe('Escribe el motivo de la baja')
  })

  it('position change', () => {
    const errors = messages(AddPositionChangeDtoSchema.safeParse({ position: '', effectiveFrom: '', reason: '' }))
    expect(errors.position).toBe('Escribe el puesto')
    expect(errors.effectiveFrom).toBe('Elige la fecha de vigencia')
    expect(errors.reason).toBe('Escribe el motivo del cambio')
  })

  it('time off', () => {
    const errors = messages(CreateTimeOffDtoSchema.safeParse({ type: 'SICK', startDate: '', endDate: '' }))
    expect(errors.startDate).toBe('Elige la fecha de inicio')
  })

  it('emergency contact names the missing field', () => {
    const errors = messages(CreateEmergencyContactDtoSchema.safeParse({ name: '', relationship: '', phone: '' }))
    expect(errors.name).toBe('Escribe el nombre del contacto')
    expect(errors.relationship).toBe('Escribe el parentesco')
    expect(errors.phone).toBe('Escribe el teléfono')
  })
})
