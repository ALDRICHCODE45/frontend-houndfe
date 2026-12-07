/**
 * RR.HH. record rules from the audit (dates resolved in America/Mexico_City):
 * AUTH-RRHH-04 CV upload error (route live since handoff 55), -07 full-name search in the tray, -08 future
 * position change, -09/D21 vacations in business days within the balance,
 * -25 no salary is not $0.00, -26 tray dates carry the year, -28 malformed link.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { Employee, PositionChange, TimeOffRequest, VacationBalance } from '../interfaces/employee.types'
import {
  countVacationBusinessDays,
  mexicanRestDays,
  mexicoCityTodayIso,
  resolveEffectivePosition,
  vacationRequestError,
} from '../utils/employeeDates'
import { filterPendingBySearch } from '../composables/useAusencias'
import { isEmployeeNotFoundError } from '../composables/useEmployeeDetail'
import { computeSeniority, formatTimeOffDate } from '../composables/useEmployeeColumns'
import { computeExpiringDocumentRow } from '../composables/useExpiringDocuments'

const { uploadMultipart, balance, createTimeOff } = vi.hoisted(() => ({
  uploadMultipart: vi.fn(),
  balance: { value: null as unknown },
  createTimeOff: vi.fn(),
}))
vi.mock('@/core/shared/api/multipart', () => ({ uploadMultipart, downloadFile: vi.fn() }))
vi.mock('../api/employees.api', () => ({ employeesApi: { update: vi.fn() } }))
vi.mock('../composables/useAusencias', async (importOriginal) => {
  const { ref: vueRef } = await import('vue')
  return {
    ...(await importOriginal<object>()),
    useEmployeeTimeOff: () => ({ data: vueRef({ data: [] }), isLoading: vueRef(false), isError: vueRef(false), refetch: vi.fn() }),
    useVacationBalance: () => ({ data: vueRef(balance.value), isLoading: vueRef(false) }),
    useCreateTimeOff: () => ({ mutateAsync: createTimeOff, isPending: vueRef(false) }),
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
vi.mock('../composables/useCompensacion', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEmployeeSalaryHistory: () => ({ data: ref([]), isLoading: ref(false), isError: ref(false), refetch: vi.fn() }),
  useEmployeePositionHistory: () => ({ data: ref([]), isLoading: ref(false), isError: ref(false), refetch: vi.fn() }),
  useAddSalaryChange: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
  useAddPositionChange: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan: () => true }),
}))

import CvPanel from '../components/CvPanel.vue'
import AusenciasPanel from '../components/AusenciasPanel.vue'
import CompensacionPanel from '../components/CompensacionPanel.vue'
import ResumenPanel from '../components/ResumenPanel.vue'
import LaboralPanel from '../components/LaboralPanel.vue'

const employee: Employee = {
  id: 'emp-1', employeeNumber: 'EMP-1', fullName: 'Luis Andrade', email: null,
  status: 'ACTIVE', contractType: 'PERMANENT', workModality: 'ONSITE',
  currentPosition: 'Cajero', currentDepartment: 'Tienda Centro', managerId: null,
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
})

// 2026-12-06 03:00 UTC is still 5 Dec in Mexico City (UTC−6).
const LATE_EVENING_DEC_5_MX = Date.parse('2026-12-06T03:00:00Z')

describe('Mexico City «today»', () => {
  it('resolves the calendar day in Mexico City, not in UTC', () => {
    expect(mexicoCityTodayIso(LATE_EVENING_DEC_5_MX)).toBe('2026-12-05')
  })

  it('counts seniority on the Mexico City day of the anniversary', () => {
    // UTC already says 6 Dec, Mexico City still 5 Dec: the 6th anniversary is tomorrow.
    expect(computeSeniority('2020-12-06', new Date(LATE_EVENING_DEC_5_MX))).toBe('5 años')
    expect(computeSeniority('2020-12-05', new Date(LATE_EVENING_DEC_5_MX))).toBe('6 años')
  })
})

describe('AUTH-RRHH-08 — a future position change does not apply yet', () => {
  const history: PositionChange[] = [
    { id: 'p2', employeeId: 'emp-1', position: 'Cajero', department: 'Tienda Centro', effectiveFrom: '2026-12-06', reason: 'Promoción', createdAt: '2026-12-05T18:00:00Z' },
    { id: 'p1', employeeId: 'emp-1', position: 'Vendedor', department: 'Tienda Centro', effectiveFrom: '2025-01-10T00:00:00.000Z', reason: 'Alta', createdAt: '2025-01-10T00:00:00Z' },
  ]

  it('keeps the record the server resolved and reports the scheduled change by date', () => {
    // Handoff 55: the server already returns the position in effect today.
    const result = resolveEffectivePosition({ ...employee, currentPosition: 'Vendedor' }, history, mexicoCityTodayIso(LATE_EVENING_DEC_5_MX))
    expect(result.position).toBe('Vendedor')
    expect(result.upcoming).toEqual({ position: 'Cajero', department: 'Tienda Centro', effectiveFrom: '2026-12-06' })
  })

  it('applies the change on its effective day', () => {
    const result = resolveEffectivePosition(employee, history, '2026-12-06')
    expect(result.position).toBe('Cajero')
    expect(result.upcoming).toBeNull()
  })

  it('without history keeps the record as it is', () => {
    expect(resolveEffectivePosition(employee, [], '2026-12-05').position).toBe('Cajero')
  })

  it('the Laboral tab names the scheduled change and its date', () => {
    const wrapper = mountWithUApp(LaboralPanel, {
      props: {
        employee: { ...employee, currentPosition: 'Vendedor' },
        managerDisplay: '—',
        upcomingPosition: { position: 'Cajero', department: 'Tienda Centro', effectiveFrom: '2026-12-06' },
      },
      global: { stubs: { RouterLink: true } },
    })
    expect(wrapper.text()).toContain('Vendedor')
    expect(wrapper.text()).toContain('Cajero · Tienda Centro — Programado para el 6 de diciembre de 2026')
  })
})

describe('AUTH-RRHH-09 / D21 — vacations in business days, within the balance', () => {
  it('lists the federal rest days of 2026', () => {
    expect(mexicanRestDays(2026)).toEqual([
      '2026-01-01', '2026-02-02', '2026-03-16', '2026-05-01', '2026-09-16', '2026-11-16', '2026-12-25',
    ])
  })

  it('counts Monday to Friday without weekends or rest days', () => {
    // 14–25 Dec 2026: 10 weekdays, minus 25 Dec (rest day) = 9.
    expect(countVacationBusinessDays('2026-12-14', '2026-12-25')).toBe(9)
    expect(countVacationBusinessDays('2026-12-07', '2026-12-09')).toBe(3)
    expect(countVacationBusinessDays('2026-12-12', '2026-12-13')).toBe(0)
  })

  const BALANCE: VacationBalance = { year: 2026, entitlement: 12, used: 3, pending: 0, remaining: 9 }

  it('blocks a request over the days still available, counting pending requests', () => {
    expect(vacationRequestError({ type: 'VACATION', startDate: '2026-12-14', endDate: '2026-12-25' }, BALANCE)).toBeNull()
    expect(vacationRequestError({ type: 'VACATION', startDate: '2026-12-14', endDate: '2026-12-25' }, { ...BALANCE, pending: 3 }))
      .toBe('La solicitud usa 9 días hábiles y solo quedan 6 días hábiles disponibles en 2026.')
  })

  it('does not count sick leave against the vacation balance', () => {
    expect(vacationRequestError({ type: 'SICK', startDate: '2026-12-14', endDate: '2026-12-25' }, { ...BALANCE, remaining: 0 })).toBeNull()
  })

  it('refuses vacations that fall only on a weekend', () => {
    expect(vacationRequestError({ type: 'VACATION', startDate: '2026-12-12', endDate: '2026-12-13' }, BALANCE))
      .toBe('Las fechas elegidas no tienen días hábiles. Elige al menos un día laborable.')
  })

  it('the request form shows the business days and does not send a request over the balance', async () => {
    balance.value = { ...BALANCE, remaining: 2 }
    const wrapper = mountWithUApp(AusenciasPanel, {
      props: { employee, canCreate: true, canUpdate: true },
      attachTo: document.body,
      global: {
        stubs: {
          EmployeeDateField: {
            props: ['modelValue', 'placeholder'],
            emits: ['update:modelValue'],
            template: '<input :data-testid="placeholder" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
          },
        },
      },
    })
    await settle()
    await wrapper.findAll('button').find((button) => button.text().includes('Solicitar ausencia'))!.trigger('click')
    await settle()
    const start = document.querySelector<HTMLInputElement>('[data-testid="Elegir fecha inicio"]')!
    const end = document.querySelector<HTMLInputElement>('[data-testid="Elegir fecha fin"]')!
    start.value = '2026-12-07'
    start.dispatchEvent(new Event('input'))
    end.value = '2026-12-11'
    end.dispatchEvent(new Event('input'))
    await settle()
    expect(document.querySelector('[data-testid="time-off-request-days"]')?.textContent)
      .toContain('5 días hábiles · quedan 2 disponibles')
    Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Solicitar')!.click()
    await settle()
    expect(createTimeOff).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('La solicitud usa 5 días hábiles y solo quedan 2 días hábiles disponibles en 2026.')
  })
})

describe('AUTH-RRHH-25 — no salary on record is not $0.00', () => {
  const noSalary = { ...employee, currentSalaryCents: 0, currentSalaryCurrency: 'MXN' }

  it('Compensación says «Sin sueldo registrado»', async () => {
    const wrapper = mountWithUApp(CompensacionPanel, {
      props: { employee: noSalary, canReadSalary: true, canCreateSalary: true, canUpdate: true },
    })
    await settle()
    expect(wrapper.text()).toContain('Sin sueldo registrado')
    expect(wrapper.text()).not.toContain('$0.00')
  })

  it('Resumen says «Sin sueldo registrado»', () => {
    const wrapper = mountWithUApp(ResumenPanel, {
      props: { employee: { ...noSalary, currentSalaryCents: null }, managerDisplay: '—', canReadSalary: true },
    })
    expect(wrapper.text()).toContain('Sin sueldo registrado')
    expect(wrapper.text()).not.toContain('$0.00')
  })
})

describe('AUTH-RRHH-04 — «Subir CV» no longer points elsewhere', () => {
  it('a failed upload gives a retry message, not the «Documentos» workaround', async () => {
    uploadMultipart.mockRejectedValue({ response: { status: 404 } })
    const wrapper = mountWithUApp(CvPanel, { props: { employee, canUpdate: true }, attachTo: document.body })
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' })] })
    await input.trigger('change')
    await settle()
    expect(wrapper.text()).toContain('No se pudo subir el CV. Verifica el archivo e inténtalo de nuevo.')
    expect(wrapper.text()).not.toContain('todavía no está disponible')
  })
})

describe('AUTH-RRHH-07 — the tray finds a person by full name', () => {
  const requests = [{ employeeId: 'emp-1' }, { employeeId: 'emp-2' }] as TimeOffRequest[]
  const names = new Map([
    ['emp-1', { fullName: 'Luis Andrade' }],
    ['emp-2', { fullName: 'José Martínez' }],
  ]) as Map<string, never>

  it('matches every word in any order, without accents or case', () => {
    expect(filterPendingBySearch(requests, names, 'luis andrade').map((r) => r.employeeId)).toEqual(['emp-1'])
    expect(filterPendingBySearch(requests, names, 'Andrade Luis').map((r) => r.employeeId)).toEqual(['emp-1'])
    expect(filterPendingBySearch(requests, names, 'jose martinez').map((r) => r.employeeId)).toEqual(['emp-2'])
    expect(filterPendingBySearch(requests, names, 'luis martinez')).toEqual([])
  })
})

describe('AUTH-RRHH-26 — tray dates carry the year', () => {
  it('formats with the year when asked, even in the current year', () => {
    expect(formatTimeOffDate('2026-06-05', new Date('2026-12-05T12:00:00Z'), { year: 'always' })).toBe('5 jun 2026')
  })

  it('«Documentos por vencer» shows the year of the expiry date', () => {
    const row = computeExpiringDocumentRow(
      { id: 'd1', employeeId: 'emp-1', fileId: 'f1', category: 'CONTRACT', notes: null, expiresAt: '2026-06-15', createdAt: '2026-01-01' },
      new Date('2026-12-05T12:00:00Z'),
    )
    expect(row.expiresAtLabel).toBe('15 jun 2026')
    expect(row.categoryLabel).toBe('Contrato')
  })
})

describe('AUTH-RRHH-28 — a malformed link is «not found»', () => {
  it('treats the 400 for a malformed id like the 404 for a missing one', () => {
    expect(isEmployeeNotFoundError({ response: { status: 400 } })).toBe(true)
    expect(isEmployeeNotFoundError({ response: { status: 404 } })).toBe(true)
    expect(isEmployeeNotFoundError({ response: { status: 500 } })).toBe(false)
    expect(isEmployeeNotFoundError(new Error('network'))).toBe(false)
  })
})
