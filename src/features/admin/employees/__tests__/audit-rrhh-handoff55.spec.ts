/**
 * Backend handoff 55 (RR.HH.) wired into the screens:
 * AUTH-RRHH-04 «Subir CV» through POST /files/upload, -08 the server resolves
 * the position in effect and flags `scheduled` changes, -01 «Fecha de ingreso»
 * is editable, D21 vacations use the server business days and `available`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { Employee, PositionChange, VacationBalance } from '../interfaces/employee.types'
import {
  availableVacationDays,
  resolveEffectivePosition,
  timeOffDaysLabel,
  vacationRequestError,
} from '../utils/employeeDates'
import { resolveCreateErrorMessage } from '../composables/useAusencias'
import { positionChangeSavedToast } from '../composables/useCompensacion'
import { buildEditEmployeeFormState, editFormStateToDto } from '../composables/useEditEmployeeForm'
import { UpdateEmployeeDtoSchema } from '../interfaces/employee.types'

const { uploadMultipart, update, balance, timeOff, positionHistory } = vi.hoisted(() => ({
  uploadMultipart: vi.fn(),
  update: vi.fn(),
  balance: { value: null as unknown },
  timeOff: { value: [] as unknown[] },
  positionHistory: { value: [] as unknown[] },
}))
vi.mock('@/core/shared/api/multipart', () => ({ uploadMultipart, downloadFile: vi.fn() }))
vi.mock('../api/employees.api', () => ({ employeesApi: { update } }))
vi.mock('../composables/useAusencias', async (importOriginal) => {
  const { ref: vueRef } = await import('vue')
  return {
    ...(await importOriginal<object>()),
    useEmployeeTimeOff: () => ({ data: vueRef({ data: timeOff.value }), isLoading: vueRef(false), isError: vueRef(false), refetch: vi.fn() }),
    useVacationBalance: () => ({ data: vueRef(balance.value), isLoading: vueRef(false) }),
    useCreateTimeOff: () => ({ mutateAsync: vi.fn(), isPending: vueRef(false) }),
    useCancelTimeOff: () => ({ mutateAsync: vi.fn(), isPending: vueRef(false) }),
  }
})
// Handoff 62: no branch calendar loaded → the Monday–Friday default applies.
vi.mock('../composables/useWorkCalendar', async () => {
  const { ref: vueRef } = await import('vue')
  return { useWorkCalendar: () => ({ data: vueRef(undefined) }) }
})
vi.mock('../composables/useReviewTimeOff', () => ({
  useReviewTimeOff: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
}))
vi.mock('../composables/useCompensacion', async (importOriginal) => {
  const { ref: vueRef } = await import('vue')
  return {
    ...(await importOriginal<object>()),
    useEmployeeSalaryHistory: () => ({ data: vueRef([]), isLoading: vueRef(false), isError: vueRef(false), refetch: vi.fn() }),
    useEmployeePositionHistory: () => ({ data: vueRef(positionHistory.value), isLoading: vueRef(false), isError: vueRef(false), refetch: vi.fn() }),
    useAddSalaryChange: () => ({ mutateAsync: vi.fn(), isPending: vueRef(false) }),
    useAddPositionChange: () => ({ mutateAsync: vi.fn(), isPending: vueRef(false) }),
  }
})
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan: () => true }),
}))

import CvPanel from '../components/CvPanel.vue'
import AusenciasPanel from '../components/AusenciasPanel.vue'
import CompensacionPanel from '../components/CompensacionPanel.vue'
import LaboralPanel from '../components/LaboralPanel.vue'

const employee: Employee = {
  id: 'emp-1', employeeNumber: 'EMP-1', fullName: 'Luis Andrade', email: null,
  status: 'ACTIVE', contractType: 'PERMANENT', workModality: 'ONSITE',
  currentPosition: 'Vendedor', currentDepartment: 'Tienda Centro', managerId: null,
  hireDate: '2020-03-15', terminationDate: null, photoFileId: null, cvFileId: null,
}

const settle = async () => {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 20))
  await flushPromises()
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
  balance.value = null
  timeOff.value = []
  positionHistory.value = []
})

// ─── AUTH-RRHH-04 ────────────────────────────────────────────────────────────

async function chooseCv(file: File) {
  const wrapper = mountWithUApp(CvPanel, { props: { employee, canUpdate: true }, attachTo: document.body })
  const input = wrapper.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [file] })
  await input.trigger('change')
  await settle()
  return wrapper
}

describe('AUTH-RRHH-04 — «Subir CV» uploads the file and links it', () => {
  const pdf = new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' })

  it('sends the file as `file` to POST /files/upload and saves its id as the CV', async () => {
    uploadMultipart.mockResolvedValue({ id: 'file-9', mimeType: 'application/pdf' })
    update.mockResolvedValue({ ...employee, cvFileId: 'file-9' })
    const wrapper = await chooseCv(pdf)
    const [url, form] = uploadMultipart.mock.calls[0]!
    expect(url).toBe('/files/upload')
    expect((form as FormData).get('file')).toBe(pdf)
    expect(update).toHaveBeenCalledWith('emp-1', { cvFileId: 'file-9' })
    expect(wrapper.emitted('cv-updated')).toHaveLength(1)
  })

  it('no longer sends the user to «Documentos»; a missing file is explained in Spanish', async () => {
    uploadMultipart.mockRejectedValue({
      response: { status: 400, data: { statusCode: 400, error: 'FILE_REQUIRED', message: 'Selecciona un archivo para subir.' } },
    })
    const wrapper = await chooseCv(pdf)
    expect(wrapper.text()).toContain('Selecciona un archivo para subir.')
    expect(wrapper.text()).not.toContain('Documentos')
    expect(update).not.toHaveBeenCalled()
  })

  it('names the accepted types when the file type is refused', async () => {
    uploadMultipart.mockRejectedValue({ response: { status: 415, data: { statusCode: 415, message: 'Unsupported Media Type' } } })
    const wrapper = await chooseCv(pdf)
    expect(wrapper.text()).toContain('Ese tipo de archivo no se puede subir. Usa PDF, Word (DOC o DOCX) o una imagen (JPG, PNG, WebP o GIF).')
  })

  it('offers every type the server accepts, GIF included', () => {
    const wrapper = mountWithUApp(CvPanel, { props: { employee, canUpdate: true } })
    expect(wrapper.find('input[type="file"]').attributes('accept')).toContain('image/gif')
  })
})

// ─── AUTH-RRHH-08 ────────────────────────────────────────────────────────────

describe('AUTH-RRHH-08 — the server applies a position change on its date', () => {
  const history: PositionChange[] = [
    { id: 'p2', employeeId: 'emp-1', position: 'Cajero', department: 'Tienda Centro', effectiveFrom: '2026-12-06', reason: 'Promoción', createdAt: '2026-12-05T18:00:00Z', scheduled: true },
    { id: 'p1', employeeId: 'emp-1', position: 'Vendedor', department: 'Tienda Centro', effectiveFrom: '2025-01-10', reason: 'Alta', createdAt: '2025-01-10T00:00:00Z', scheduled: false },
  ]

  it('shows the position the server reports and the change it flags as scheduled', () => {
    // The record is already the position in effect: no client recomputation.
    const result = resolveEffectivePosition({ ...employee, currentPosition: 'Gerente' }, history, '2026-12-05')
    expect(result.position).toBe('Gerente')
    expect(result.upcoming).toEqual({ position: 'Cajero', department: 'Tienda Centro', effectiveFrom: '2026-12-06' })
  })

  it('trusts `scheduled: false` even when the local clock says the date is ahead', () => {
    const result = resolveEffectivePosition(employee, [{ ...history[0]!, scheduled: false }], '2026-12-05')
    expect(result.upcoming).toBeNull()
  })

  it('without the flag, still names a change dated after today', () => {
    const { scheduled: _ignored, ...unflagged } = history[0]!
    const result = resolveEffectivePosition(employee, [unflagged], '2026-12-05')
    expect(result.position).toBe('Vendedor')
    expect(result.upcoming?.effectiveFrom).toBe('2026-12-06')
  })

  it('the Laboral tab says «Programado para» the date', () => {
    const wrapper = mountWithUApp(LaboralPanel, {
      props: {
        employee,
        managerDisplay: '—',
        upcomingPosition: { position: 'Cajero', department: 'Tienda Centro', effectiveFrom: '2026-12-06' },
      },
      global: { stubs: { RouterLink: true } },
    })
    expect(wrapper.find('[data-testid="employee-upcoming-position"]').text())
      .toBe('Cajero · Tienda Centro — Programado para el 6 de diciembre de 2026')
  })

  it('the position history marks the scheduled change', async () => {
    positionHistory.value = history
    const wrapper = mountWithUApp(CompensacionPanel, {
      props: { employee, canReadSalary: false, canCreateSalary: false, canUpdate: false },
    })
    await settle()
    const marks = wrapper.findAll('[data-testid="position-scheduled"]')
    expect(marks).toHaveLength(1)
    expect(marks[0]!.text()).toBe('Programado para el 6 de diciembre de 2026')
  })

  it('saving a future change says it is scheduled, not applied', () => {
    expect(positionChangeSavedToast({ ...history[0]!, scheduled: true })).toEqual({
      title: 'Cambio de posición programado',
      description: 'Programado para el 6 de diciembre de 2026.',
    })
    expect(positionChangeSavedToast({ ...history[1]!, scheduled: false })).toEqual({
      title: 'Cambio de posición registrado exitosamente',
    })
  })
})

// ─── AUTH-RRHH-01 ────────────────────────────────────────────────────────────

describe('AUTH-RRHH-01 — «Fecha de ingreso» can be edited', () => {
  it('the edit form carries the hire date and sends a past one', () => {
    const state = buildEditEmployeeFormState(employee)
    expect(state.hireDate).toBe('2020-03-15')
    state.hireDate = '2019-01-07'
    expect(editFormStateToDto(state).hireDate).toBe('2019-01-07')
  })

  it('the PATCH contract accepts hireDate', () => {
    expect(UpdateEmployeeDtoSchema.parse({ hireDate: '2019-01-07' })).toEqual({ hireDate: '2019-01-07' })
  })
})

// ─── D21 ─────────────────────────────────────────────────────────────────────

describe('D21 — vacations use the server business days and balance', () => {
  const BALANCE: VacationBalance = { year: 2026, entitlement: 12, used: 3, pending: 2, remaining: 9, available: 7 }

  it('«Disponibles» is the server `available`', () => {
    expect(availableVacationDays({ ...BALANCE, available: 4 })).toBe(4)
  })

  it('falls back to remaining − pending when the server sends no `available`', () => {
    const { available: _ignored, ...legacy } = BALANCE
    expect(availableVacationDays(legacy)).toBe(7)
  })

  it('blocks a request over the server `available`', () => {
    expect(vacationRequestError({ type: 'VACATION', startDate: '2026-12-14', endDate: '2026-12-25' }, { ...BALANCE, available: 8 }))
      .toBe('La solicitud usa 9 días hábiles y solo quedan 8 días hábiles disponibles en 2026.')
  })

  it('a saved row shows the server `businessDays`', () => {
    expect(timeOffDaysLabel('VACATION', '2026-12-14', '2026-12-25', 8)).toBe('8 días hábiles')
    expect(timeOffDaysLabel('VACATION', '2026-12-14', '2026-12-25', null)).toBe('9 días hábiles')
  })

  it('the balance card and the list read the server values', async () => {
    balance.value = { ...BALANCE, available: 5 }
    timeOff.value = [{
      id: 't1', employeeId: 'emp-1', type: 'VACATION', startDate: '2026-12-14', endDate: '2026-12-25',
      reason: null, status: 'PENDING', createdAt: '2026-12-01T00:00:00Z', requestedByUserId: null,
      reviewerUserId: null, reviewedAt: null, reviewerNotes: null, tenantId: 'tenant-1',
      updatedAt: '2026-12-01T00:00:00Z', businessDays: 8,
    }]
    const wrapper = mountWithUApp(AusenciasPanel, { props: { employee, canCreate: false, canUpdate: false } })
    await settle()
    const available = wrapper.findAll('[data-testid="vacation-balance"] div')
      .find((item) => item.text().startsWith('Disponibles'))!
    expect(available.find('dd').text()).toBe('5')
    expect(wrapper.text()).toContain('8 días hábiles')
  })

  it('shows the server sentence, with its numbers, when the balance is exceeded', () => {
    const message = 'Solo quedan 8 días de vacaciones disponibles en 2026 y la solicitud pide 9 días hábiles.'
    expect(resolveCreateErrorMessage({
      response: { status: 422, data: { statusCode: 422, error: 'VACATION_BALANCE_EXCEEDED', message } },
    })).toBe(message)
  })

  it('maps both vacation codes to Spanish when no sentence comes', () => {
    expect(resolveCreateErrorMessage({ response: { status: 422, data: { statusCode: 422, error: 'VACATION_BALANCE_EXCEEDED' } } }))
      .toBe('La solicitud pide más días hábiles de los que quedan disponibles.')
    expect(resolveCreateErrorMessage({ response: { status: 422, data: { statusCode: 422, error: 'VACATION_NO_BUSINESS_DAYS' } } }))
      .toBe('Las fechas elegidas no incluyen días hábiles; no hay vacaciones que descontar.')
  })
})
