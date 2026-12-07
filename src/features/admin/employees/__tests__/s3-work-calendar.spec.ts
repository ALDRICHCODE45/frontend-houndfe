/**
 * S3 (owner decisions 2026-12-06) — work calendar per branch (handoff 62) and
 * the cancel gate of 59 §1 row 2.
 *
 * Public interfaces only: the API module against a spied `http`, the pure
 * day-counting helpers, the «Días laborales» entry/panel through the real Nuxt
 * UI components and a real QueryClient, and AusenciasPanel's ⋮ menu and request
 * preview.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import { http } from '@/core/shared/api/http'
import { employeesApi } from '../api/employees.api'
import {
  countVacationBusinessDays,
  timeOffDaysLabel,
  vacationRequestError,
} from '../utils/employeeDates'
import {
  buildWorkCalendarPayload,
  validateWorkCalendarDraft,
} from '../utils/workCalendar'
import { resolveCancelErrorMessage } from '../composables/useAusencias'
import type { Employee, TimeOffRequest } from '../interfaces/employee.types'
import type { WorkCalendar } from '../interfaces/workCalendar.types'

// ─── Mocks ────────────────────────────────────────────────────────────────────

const grants = new Set<string>()
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-1',
    userCan: (action: string, subject: string) => grants.has(`${action}:${subject}`),
  }),
}))

const { timeOffRows } = vi.hoisted(() => ({ timeOffRows: { value: [] as unknown[] } }))
vi.mock('../composables/useAusencias', async (importOriginal) => {
  const { ref: vueRef } = await import('vue')
  return {
    ...(await importOriginal<object>()),
    useEmployeeTimeOff: () => ({
      data: vueRef({ data: timeOffRows.value }),
      isLoading: vueRef(false),
      isError: vueRef(false),
      refetch: vi.fn(),
    }),
    useVacationBalance: () => ({ data: vueRef(undefined), isLoading: vueRef(false) }),
    useCreateTimeOff: () => ({ mutateAsync: vi.fn(), isPending: vueRef(false) }),
    useCancelTimeOff: () => ({ mutateAsync: vi.fn(), isPending: vueRef(false) }),
  }
})
vi.mock('../composables/useReviewTimeOff', () => ({
  useReviewTimeOff: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
}))

const toastAdd = vi.fn()
Object.assign(globalThis, { useToast: () => ({ add: toastAdd }) })

import WorkCalendarButton from '../components/WorkCalendarButton.vue'
import WorkCalendarPanel from '../components/WorkCalendarPanel.vue'
import AusenciasPanel from '../components/AusenciasPanel.vue'

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const HOLIDAYS_2027 = [
  { date: '2027-01-01', name: 'Año Nuevo' },
  { date: '2027-02-01', name: 'Día de la Constitución' },
  { date: '2027-03-15', name: 'Natalicio de Benito Juárez' },
  { date: '2027-05-01', name: 'Día del Trabajo' },
  { date: '2027-09-16', name: 'Día de la Independencia' },
  { date: '2027-11-15', name: 'Día de la Revolución' },
  { date: '2027-12-25', name: 'Navidad' },
]

function calendar(overrides: Partial<WorkCalendar> = {}): WorkCalendar {
  return {
    isDefault: true,
    workingDays: [1, 2, 3, 4, 5],
    companyRestDays: [],
    year: 2027,
    statutoryHolidays: HOLIDAYS_2027,
    companyRestDaysInYear: [],
    updatedAt: null,
    ...overrides,
  }
}

function holidaysFor(year: number) {
  const list = HOLIDAYS_2027.map((h) => ({ ...h, date: `${year}${h.date.slice(4)}` }))
  if (year === 2030) list.push({ date: '2030-10-01', name: 'Transmisión del Poder Ejecutivo Federal' })
  return list
}

const MON_SAT_NOCHEBUENA = {
  workingDays: [1, 2, 3, 4, 5, 6],
  companyRestDays: [{ date: '2026-12-24', name: 'Nochebuena', recurring: false }],
}

const employee = {
  id: 'emp-1',
  employeeNumber: 'EMP-001',
  fullName: 'Ana García',
  email: null,
  status: 'ACTIVE',
  contractType: 'PERMANENT',
  workModality: 'ONSITE',
  currentPosition: null,
  currentDepartment: null,
  managerId: null,
  hireDate: '2020-01-15',
  terminationDate: null,
  photoFileId: null,
  cvFileId: null,
} as unknown as Employee

function request(overrides: Partial<TimeOffRequest> = {}): TimeOffRequest {
  return {
    id: 't1',
    employeeId: 'emp-1',
    type: 'VACATION',
    startDate: '2099-05-27',
    endDate: '2099-05-29',
    reason: 'Descanso',
    status: 'PENDING',
    createdAt: '2026-05-01T00:00:00.000Z',
    requestedByUserId: null,
    reviewerUserId: null,
    reviewedAt: null,
    reviewerNotes: null,
    tenantId: 't',
    updatedAt: '2026-05-01T00:00:00.000Z',
    ...overrides,
  }
}

const dateFieldStub = {
  props: ['modelValue', 'placeholder', 'testid'],
  emits: ['update:modelValue'],
  template:
    '<input :data-testid="testid || placeholder" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
}

enableAutoUnmount(afterEach)

function mountWithQuery(component: object, props: Record<string, unknown> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mountWithUApp(component, {
    props,
    attachTo: document.body,
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: { EmployeeDateField: dateFieldStub },
    },
  })
  return wrapper
}

async function settle() {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await flushPromises()
}

const allow = (...permissions: string[]) => {
  grants.clear()
  permissions.forEach((p) => grants.add(p))
}

let getSpy: ReturnType<typeof vi.spyOn>
let putSpy: ReturnType<typeof vi.spyOn>
let served: WorkCalendar

beforeEach(() => {
  document.body.innerHTML = ''
  toastAdd.mockReset()
  timeOffRows.value = []
  served = calendar()
  getSpy = vi.spyOn(http, 'get').mockImplementation(async (url: string, config?: { params?: { year?: number } }) => {
    if (url === '/admin/employees-work-calendar') {
      const year = config?.params?.year ?? 2027
      return { data: { ...served, year, statutoryHolidays: holidaysFor(year) } }
    }
    throw new Error(`unexpected GET ${url}`)
  })
  putSpy = vi.spyOn(http, 'put').mockImplementation(async (_url: string, body: unknown, config?: { params?: { year?: number } }) => ({
    data: { ...served, ...(body as object), isDefault: false, year: config?.params?.year ?? 2027, updatedAt: '2026-12-06T12:00:00.000Z' },
  }))
  allow('read:EmployeeTimeOff', 'update:EmployeeTimeOff')
})

afterEach(() => {
  vi.restoreAllMocks()
})

// ─── API ──────────────────────────────────────────────────────────────────────

describe('employeesApi work calendar (handoff 62 §3–4)', () => {
  it('GET /admin/employees-work-calendar with the year', async () => {
    const result = await employeesApi.getWorkCalendar(2027)
    expect(getSpy).toHaveBeenCalledWith('/admin/employees-work-calendar', { params: { year: 2027 } })
    expect(result.statutoryHolidays).toHaveLength(7)
  })

  it('PUT replaces both lists, with the year as query', async () => {
    const payload = {
      workingDays: [1, 2, 3, 4, 5, 6],
      companyRestDays: [{ date: '2026-12-12', name: 'Día de la Virgen de Guadalupe', recurring: true }],
    }
    const result = await employeesApi.saveWorkCalendar(payload, 2027)
    expect(putSpy).toHaveBeenCalledWith('/admin/employees-work-calendar', payload, { params: { year: 2027 } })
    expect(result.isDefault).toBe(false)
  })
})

// ─── Pure helpers ─────────────────────────────────────────────────────────────

describe('work calendar draft → PUT payload', () => {
  it('sends the working days sorted and unique, trimmed names and a boolean recurring', () => {
    expect(
      buildWorkCalendarPayload({
        workingDays: [6, 1, 3, 1],
        restDays: [
          { key: 'a', date: '2026-12-12', name: '  Día de la Virgen de Guadalupe ', recurring: true },
          { key: 'b', date: '2027-04-02', name: 'Viernes Santo', recurring: false },
        ],
      }),
    ).toEqual({
      workingDays: [1, 3, 6],
      companyRestDays: [
        { date: '2026-12-12', name: 'Día de la Virgen de Guadalupe', recurring: true },
        { date: '2027-04-02', name: 'Viernes Santo', recurring: false },
      ],
    })
  })

  it('needs at least one working day', () => {
    expect(validateWorkCalendarDraft({ workingDays: [], restDays: [] })?.workingDays).toBe(
      'Elige al menos un día laboral.',
    )
  })

  it('needs the name and a real date of each rest day', () => {
    const errors = validateWorkCalendarDraft({
      workingDays: [1],
      restDays: [
        { key: 'a', date: '', name: '   ', recurring: false },
        { key: 'b', date: '2027-02-30', name: 'Inventario', recurring: false },
      ],
    })
    expect(errors?.restDays.a).toEqual({ date: 'Elige la fecha.', name: 'Escribe el nombre del día de descanso.' })
    expect(errors?.restDays.b).toEqual({ date: 'Elige la fecha.' })
  })

  it('refuses a name over 80 characters and accepts a valid draft', () => {
    const long = validateWorkCalendarDraft({
      workingDays: [1],
      restDays: [{ key: 'a', date: '2027-01-02', name: 'x'.repeat(81), recurring: false }],
    })
    expect(long?.restDays.a?.name).toBe('El nombre puede tener hasta 80 caracteres.')
    expect(
      validateWorkCalendarDraft({
        workingDays: [7],
        restDays: [{ key: 'a', date: '2027-01-02', name: 'Inventario', recurring: false }],
      }),
    ).toBeNull()
  })
})

describe('vacation day counting with the branch calendar (handoff 62 §5)', () => {
  it('Mon–Sat with Nochebuena: 21–27 Dec 2026 count 4 days', () => {
    expect(countVacationBusinessDays('2026-12-21', '2026-12-27', MON_SAT_NOCHEBUENA)).toBe(4)
  })

  it('a Saturday counts only when the branch works Saturdays', () => {
    expect(countVacationBusinessDays('2026-12-26', '2026-12-26', MON_SAT_NOCHEBUENA)).toBe(1)
    expect(countVacationBusinessDays('2026-12-26', '2026-12-26')).toBe(0)
  })

  it('a recurring rest day repeats from its year on, never before', () => {
    const rules = { workingDays: [1, 2, 3, 4, 5], companyRestDays: [{ date: '2026-12-14', name: 'Aniversario', recurring: true }] }
    expect(countVacationBusinessDays('2027-12-14', '2027-12-14', rules)).toBe(0) // Tuesday, repeats
    expect(countVacationBusinessDays('2025-12-15', '2025-12-15', { ...rules, companyRestDays: [{ date: '2026-12-15', name: 'X', recurring: true }] })).toBe(1)
  })

  it('a one-off rest day applies only that year', () => {
    expect(countVacationBusinessDays('2027-12-24', '2027-12-24', MON_SAT_NOCHEBUENA)).toBe(1) // Friday 2027
  })

  it('without a calendar keeps the previous Monday–Friday rule (D21)', () => {
    expect(countVacationBusinessDays('2026-12-21', '2026-12-27')).toBe(4)
    expect(countVacationBusinessDays('2026-12-21', '2026-12-27', null)).toBe(4)
  })

  it('the request check and the day label use the calendar too', () => {
    expect(vacationRequestError({ type: 'VACATION', startDate: '2026-12-26', endDate: '2026-12-27' }, null, MON_SAT_NOCHEBUENA)).toBeNull()
    expect(vacationRequestError({ type: 'VACATION', startDate: '2026-12-26', endDate: '2026-12-27' }, null)).toBe(
      'Las fechas elegidas no tienen días hábiles. Elige al menos un día laborable.',
    )
    expect(timeOffDaysLabel('VACATION', '2026-12-21', '2026-12-27', undefined, MON_SAT_NOCHEBUENA)).toBe('4 días hábiles')
    // The server count still wins when sent.
    expect(timeOffDaysLabel('VACATION', '2026-12-21', '2026-12-27', 9, MON_SAT_NOCHEBUENA)).toBe('9 días hábiles')
  })
})

// ─── «Días laborales» entry (permission gates) ───────────────────────────────

describe('«Días laborales» entry gate', () => {
  it('is hidden without read:EmployeeTimeOff', async () => {
    allow('update:EmployeeTimeOff')
    const wrapper = mountWithQuery(WorkCalendarButton)
    await settle()
    expect(wrapper.find('[data-testid="work-calendar-open"]').exists()).toBe(false)
    expect(getSpy).not.toHaveBeenCalled()
  })

  it('opens the panel with read:EmployeeTimeOff', async () => {
    allow('read:EmployeeTimeOff')
    const wrapper = mountWithQuery(WorkCalendarButton)
    await wrapper.get('[data-testid="work-calendar-open"]').trigger('click')
    await settle()
    expect(document.querySelector('[data-testid="work-calendar-panel"]')).not.toBeNull()
    expect(document.body.textContent).toContain('Días laborales')
  })
})

// ─── Panel ────────────────────────────────────────────────────────────────────

/** A working-day toggle chip (aria-pressed button, docs/design-system.md §Selección sin checkboxes). */
function dayChip(day: number): HTMLButtonElement {
  return document.querySelector<HTMLButtonElement>(
    `[role="group"][aria-label="Días laborales"] button[aria-pressed][data-value="${day}"]`,
  )!
}

function recurringSwitch(index: number): HTMLButtonElement {
  return document.querySelector<HTMLButtonElement>(`[role="switch"][data-testid="rest-day-recurring-${index}"]`)!
}

describe('WorkCalendarPanel', () => {
  it('without a saved calendar explains Monday–Friday, warns about recalculation and names the election day', async () => {
    mountWithQuery(WorkCalendarPanel, { canUpdate: true })
    await settle()
    const text = document.body.textContent ?? ''
    expect(text).toContain('se cuentan de lunes a viernes')
    expect(text).toContain('se recalculan los días y el saldo')
    expect(text).toContain('jornada electoral')
    expect(dayChip(1).getAttribute('aria-pressed')).toBe('true')
    expect(dayChip(6).getAttribute('aria-pressed')).toBe('false')
  })

  it('renders no classic checkbox (design system §Selección sin checkboxes)', async () => {
    served = calendar({ isDefault: false, ...MON_SAT_NOCHEBUENA })
    mountWithQuery(WorkCalendarPanel, { canUpdate: true })
    await settle()
    document.querySelector<HTMLButtonElement>('[data-testid="rest-day-add"]')!.click()
    await settle()
    const panel = document.querySelector('[data-testid="work-calendar-panel"]')!
    expect(panel.querySelectorAll('[role="switch"]').length).toBe(2)
    expect(panel.querySelectorAll('[role="checkbox"], input[type="checkbox"]')).toHaveLength(0)
  })

  it('shows the legal holidays of the chosen year, read-only, and refetches on year change', async () => {
    mountWithQuery(WorkCalendarPanel, { canUpdate: true })
    await settle()
    const firstYear = (getSpy.mock.calls[0]![1] as { params: { year: number } }).params.year
    const list = () => Array.from(document.querySelectorAll('[data-testid="statutory-holiday"]')).map((li) => li.textContent ?? '')
    expect(list()).toHaveLength(7)
    expect(list()[0]).toContain('Año Nuevo')

    for (let year = firstYear; year < 2030; year++) {
      document.querySelector<HTMLButtonElement>('[aria-label="Año siguiente"]')!.click()
      await settle()
    }
    expect(getSpy).toHaveBeenLastCalledWith('/admin/employees-work-calendar', { params: { year: 2030 } })
    expect(document.querySelector('[data-testid="work-calendar-year"]')?.textContent).toContain('2030')
    expect(list().some((item) => item.includes('Transmisión del Poder Ejecutivo Federal'))).toBe(true)
    expect(document.querySelector('[data-testid="statutory-holiday"] button, [data-testid="statutory-holiday"] input')).toBeNull()
  })

  it('saves the working days and the rest days exactly as the contract says', async () => {
    mountWithQuery(WorkCalendarPanel, { canUpdate: true })
    await settle()
    dayChip(6).click()
    await settle()
    expect(dayChip(6).getAttribute('aria-pressed')).toBe('true')
    document.querySelector<HTMLButtonElement>('[data-testid="rest-day-add"]')!.click()
    await settle()
    const date = document.querySelector<HTMLInputElement>('[data-testid="rest-day-date-0"]')!
    date.value = '2026-12-12'
    date.dispatchEvent(new Event('input'))
    const name = document.querySelector<HTMLInputElement>('[data-testid="rest-day-name-0"] input, input[data-testid="rest-day-name-0"]')!
    name.value = ' Día de la Virgen de Guadalupe '
    name.dispatchEvent(new Event('input'))
    await settle()
    expect(recurringSwitch(0).getAttribute('aria-checked')).toBe('false')
    expect(recurringSwitch(0).textContent).toContain('Desde 2026 en adelante')
    recurringSwitch(0).click()
    await settle()
    expect(recurringSwitch(0).getAttribute('aria-checked')).toBe('true')
    document.querySelector<HTMLButtonElement>('[data-testid="work-calendar-save"]')!.click()
    await settle()

    expect(putSpy).toHaveBeenCalledTimes(1)
    const [url, body, config] = putSpy.mock.calls[0]!
    expect(url).toBe('/admin/employees-work-calendar')
    expect(body).toEqual({
      workingDays: [1, 2, 3, 4, 5, 6],
      companyRestDays: [{ date: '2026-12-12', name: 'Día de la Virgen de Guadalupe', recurring: true }],
    })
    expect(config).toEqual({ params: { year: expect.any(Number) } })
    expect(document.body.textContent).toContain('Calendario guardado')
  })

  it('loads a saved calendar: its days and rest days, and no default notice', async () => {
    served = calendar({ isDefault: false, ...MON_SAT_NOCHEBUENA, updatedAt: '2026-12-01T00:00:00.000Z' })
    mountWithQuery(WorkCalendarPanel, { canUpdate: true })
    await settle()
    expect(dayChip(6).getAttribute('aria-pressed')).toBe('true')
    expect(dayChip(7).getAttribute('aria-pressed')).toBe('false')
    const name = document.querySelector<HTMLInputElement>('[data-testid="rest-day-name-0"] input, input[data-testid="rest-day-name-0"]')!
    expect(name.value).toBe('Nochebuena')
    expect(document.body.textContent).not.toContain('se cuentan de lunes a viernes')
  })

  it('does not save without a working day', async () => {
    served = calendar({ workingDays: [1] })
    mountWithQuery(WorkCalendarPanel, { canUpdate: true })
    await settle()
    dayChip(1).click()
    await settle()
    document.querySelector<HTMLButtonElement>('[data-testid="work-calendar-save"]')!.click()
    await settle()
    expect(putSpy).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Elige al menos un día laboral.')
  })

  it('does not save a rest day without name or date', async () => {
    mountWithQuery(WorkCalendarPanel, { canUpdate: true })
    await settle()
    document.querySelector<HTMLButtonElement>('[data-testid="rest-day-add"]')!.click()
    await settle()
    document.querySelector<HTMLButtonElement>('[data-testid="work-calendar-save"]')!.click()
    await settle()
    expect(putSpy).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Elige la fecha.')
    expect(document.body.textContent).toContain('Escribe el nombre del día de descanso.')
  })

  it('shows the server message when the PUT is refused', async () => {
    putSpy.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { statusCode: 400, error: 'WORK_CALENDAR_DUPLICATE_REST_DAY', message: 'Días de descanso repetidos: «A» (2027-01-02) y «B» (2027-01-02).' },
      },
    })
    mountWithQuery(WorkCalendarPanel, { canUpdate: true })
    await settle()
    document.querySelector<HTMLButtonElement>('[data-testid="work-calendar-save"]')!.click()
    await settle()
    expect(document.querySelector('[data-testid="work-calendar-save-error"]')?.textContent).toContain('Días de descanso repetidos')
  })

  it('is read-only without update:EmployeeTimeOff', async () => {
    served = calendar({ isDefault: false, ...MON_SAT_NOCHEBUENA })
    mountWithQuery(WorkCalendarPanel, { canUpdate: false })
    await settle()
    expect(document.querySelector('[data-testid="work-calendar-save"]')).toBeNull()
    expect(document.querySelector('[data-testid="rest-day-add"]')).toBeNull()
    expect(dayChip(1).disabled).toBe(true)
    expect(document.querySelectorAll('[data-testid="work-calendar-panel"] :is([role="checkbox"], input[type="checkbox"])')).toHaveLength(0)
    expect(document.querySelector('[data-testid="rest-day-name-0"]')).toBeNull()
    expect(document.body.textContent).toContain('Nochebuena')
  })

  it('shows an error with Reintentar when the GET fails', async () => {
    getSpy.mockRejectedValue(new Error('boom'))
    mountWithQuery(WorkCalendarPanel, { canUpdate: true })
    await settle()
    expect(document.body.textContent).toContain('No se pudo cargar el calendario')
    expect(document.querySelector('[data-testid="work-calendar-retry"]')).not.toBeNull()
  })
})

// ─── AusenciasPanel: cancel gate (59 §1 row 2) and calendar preview ──────────

async function openMenu(wrapper: ReturnType<typeof mountWithQuery>) {
  await wrapper.get('[data-testid="time-off-row"] [aria-label^="Acciones de la ausencia"]').trigger('click')
  await settle()
  await new Promise((resolve) => setTimeout(resolve, 50))
  return Array.from(document.querySelectorAll('[role="menuitem"]')).map((item) => item.textContent?.trim())
}

describe('AusenciasPanel — «Cancelar solicitud» needs delete:EmployeeTimeOff', () => {
  it('update without delete: Revisar… only', async () => {
    timeOffRows.value = [request()]
    const wrapper = mountWithQuery(AusenciasPanel, { employee, canCreate: false, canUpdate: true, canCancel: false })
    await settle()
    expect(await openMenu(wrapper)).toEqual(['Revisar…'])
  })

  it('delete without update: Cancelar solicitud only', async () => {
    timeOffRows.value = [request()]
    const wrapper = mountWithQuery(AusenciasPanel, { employee, canCreate: false, canUpdate: false, canCancel: true })
    await settle()
    expect(await openMenu(wrapper)).toEqual(['Cancelar solicitud'])
  })

  it('both: Revisar… then Cancelar solicitud (unchanged order)', async () => {
    timeOffRows.value = [request()]
    const wrapper = mountWithQuery(AusenciasPanel, { employee, canCreate: false, canUpdate: true, canCancel: true })
    await settle()
    expect(await openMenu(wrapper)).toEqual(['Revisar…', 'Cancelar solicitud'])
  })

  it('a 403 on cancel reads as a missing permission', () => {
    const message = resolveCancelErrorMessage({
      response: { status: 403, data: { statusCode: 403, message: 'Forbidden resource', error: 'Forbidden' } },
    })
    expect(message).toBe('No tienes permiso para cancelar solicitudes de ausencia. Pide a un administrador que te lo asigne.')
  })
})

describe('AusenciasPanel — request preview uses the branch calendar', () => {
  it('counts Saturdays and skips the company rest day when the branch says so', async () => {
    served = calendar({
      isDefault: false,
      workingDays: [1, 2, 3, 4, 5, 6],
      companyRestDays: [{ date: '2020-12-23', name: 'Posada', recurring: true }],
    })
    const wrapper = mountWithQuery(AusenciasPanel, { employee, canCreate: true, canUpdate: false, canCancel: false })
    await settle()
    await wrapper.findAll('button').find((b) => b.text().includes('Solicitar ausencia'))!.trigger('click')
    await settle()
    const start = document.querySelector<HTMLInputElement>('[data-testid="Elegir fecha inicio"]')!
    const end = document.querySelector<HTMLInputElement>('[data-testid="Elegir fecha fin"]')!
    start.value = '2026-12-19'
    start.dispatchEvent(new Event('input'))
    end.value = '2026-12-26'
    end.dispatchEvent(new Event('input'))
    await settle()
    // Sat 19, Mon 21, Tue 22, Thu 24, Sat 26 — Sun 20, Wed 23 (Posada) and Fri 25 (Navidad) do not count.
    expect(document.querySelector('[data-testid="time-off-request-days"]')?.textContent).toContain('5 días hábiles')
  })

  it('falls back to Monday–Friday when the calendar cannot be read', async () => {
    getSpy.mockRejectedValue({ response: { status: 403, data: { statusCode: 403, message: 'Forbidden resource' } } })
    const wrapper = mountWithQuery(AusenciasPanel, { employee, canCreate: true, canUpdate: false, canCancel: false })
    await settle()
    await wrapper.findAll('button').find((b) => b.text().includes('Solicitar ausencia'))!.trigger('click')
    await settle()
    const start = document.querySelector<HTMLInputElement>('[data-testid="Elegir fecha inicio"]')!
    const end = document.querySelector<HTMLInputElement>('[data-testid="Elegir fecha fin"]')!
    start.value = '2026-12-19'
    start.dispatchEvent(new Event('input'))
    end.value = '2026-12-26'
    end.dispatchEvent(new Event('input'))
    await settle()
    expect(document.querySelector('[data-testid="time-off-request-days"]')?.textContent).toContain('4 días hábiles')
  })
})
