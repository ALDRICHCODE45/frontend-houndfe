/**
 * AUTH-RRHH-01/02 — HR dates record facts that already happened: hire date,
 * sick leave, retroactive raises and position changes, terminations and
 * expired documents. None of those calendars may block the past.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import EmployeeDateField from '../components/EmployeeDateField.vue'
import type { Employee } from '../interfaces/employee.types'

vi.mock('../composables/useCreateEmployee', () => ({
  useCreateEmployee: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
}))
vi.mock('../composables/useTerminateEmployee', () => ({
  useTerminateEmployee: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
}))
vi.mock('../composables/useManagerPicker', () => ({
  useManagerPicker: () => ({ search: ref(''), isOpen: ref(false), managers: ref([]), isLoading: ref(false) }),
}))
vi.mock('../composables/useCompensacion', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEmployeeSalaryHistory: () => ({ data: ref([]), isLoading: ref(false), isError: ref(false), refetch: vi.fn() }),
  useEmployeePositionHistory: () => ({ data: ref([]), isLoading: ref(false), isError: ref(false), refetch: vi.fn() }),
  useAddSalaryChange: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
  useAddPositionChange: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
}))
vi.mock('../composables/useAusencias', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEmployeeTimeOff: () => ({ data: ref({ data: [] }), isLoading: ref(false), isError: ref(false), refetch: vi.fn() }),
  useVacationBalance: () => ({ data: ref(null), isLoading: ref(false) }),
  useCreateTimeOff: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
  useCancelTimeOff: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
}))
// Handoff 62: no branch calendar loaded → the Monday–Friday default applies.
vi.mock('../composables/useWorkCalendar', async () => {
  const { ref: vueRef } = await import('vue')
  return { useWorkCalendar: () => ({ data: vueRef(undefined) }) }
})
vi.mock('../composables/useReviewTimeOff', () => ({
  useReviewTimeOff: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
}))
vi.mock('../composables/useDocumentos', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEmployeeDocuments: () => ({ data: ref({ data: [] }), isLoading: ref(false), isError: ref(false), refetch: vi.fn() }),
  useUploadDocument: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
  useDeleteDocument: () => ({ mutateAsync: vi.fn(), isPending: ref(false) }),
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan: () => true }),
}))

import CreateEmployeeSlideover from '../components/CreateEmployeeSlideover.vue'
import TerminateEmployeeDialog from '../components/TerminateEmployeeDialog.vue'
import AusenciasPanel from '../components/AusenciasPanel.vue'
import CompensacionPanel from '../components/CompensacionPanel.vue'
import DocumentosPanel from '../components/DocumentosPanel.vue'

const employee: Employee = {
  id: 'emp-1', employeeNumber: 'EMP-1', fullName: 'Luis Andrade', email: null,
  status: 'ACTIVE', contractType: 'PERMANENT', workModality: 'ONSITE',
  currentPosition: null, currentDepartment: null, managerId: null,
  hireDate: '2020-03-15', terminationDate: null, photoFileId: null, cvFileId: null,
}

const settle = async () => {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 20))
  await flushPromises()
}

function disabledDays(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-slot="cellTrigger"][data-disabled]'))
}

async function openTrigger(testid = 'date-field-popover') {
  const trigger = document.querySelector<HTMLButtonElement>(`[data-testid="${testid}"]`)
  expect(trigger, `missing ${testid}`).not.toBeNull()
  trigger!.click()
  await settle()
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('EmployeeDateField', () => {
  it('lets the user pick a day before today when the screen sets no limit', async () => {
    mountWithUApp(EmployeeDateField, { props: { modelValue: '2026-12-05' }, attachTo: document.body })
    await openTrigger()
    expect(document.querySelectorAll('[data-slot="cellTrigger"]').length).toBeGreaterThan(27)
    expect(disabledDays()).toHaveLength(0)
    expect(document.querySelector('[data-testid="date-field-range-hint"]')).toBeNull()
  })

  it('applies and explains an explicit minimum only when one is passed', async () => {
    mountWithUApp(EmployeeDateField, {
      props: { modelValue: '2026-12-10', minIso: '2026-12-07' },
      attachTo: document.body,
    })
    await openTrigger()
    const disabled = disabledDays().map((cell) => cell.textContent?.trim())
    expect(disabled).toEqual(expect.arrayContaining(['1', '6']))
    expect(disabled).not.toContain('7')
    expect(document.querySelector('[data-testid="date-field-range-hint"]')?.textContent)
      .toContain('Desde el 7 de diciembre de 2026')
  })

  // T7 (L11): «Días laborales» rest day — the picker stayed open after a day was chosen. Like the
  // other date fields (SettleRefundSlideover), picking a day sets it and closes the popover.
  it('closes the calendar once a day is picked', async () => {
    const wrapper = mountWithUApp(EmployeeDateField, { props: { modelValue: '2026-12-05' }, attachTo: document.body })
    await openTrigger()
    const day12 = Array.from(document.querySelectorAll<HTMLElement>('[data-slot="cellTrigger"]'))
      .find((cell) => cell.textContent?.trim() === '12' && !cell.hasAttribute('data-outside-view'))
    expect(day12).toBeTruthy()
    day12!.click()
    await settle()
    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted?.slice(-1)[0]).toEqual(['2026-12-12'])
    expect(document.querySelectorAll('[data-slot="cellTrigger"]')).toHaveLength(0)
  })

  it('keeps the calendar open when «Limpiar» empties the date', async () => {
    const wrapper = mountWithUApp(EmployeeDateField, { props: { modelValue: '2026-12-05' }, attachTo: document.body })
    await openTrigger()
    document.querySelector<HTMLButtonElement>('[data-testid="date-field-popover-clear"]')!.click()
    await settle()
    expect(wrapper.emitted('update:modelValue')?.slice(-1)[0]).toEqual([null])
    expect(document.querySelectorAll('[data-slot="cellTrigger"]').length).toBeGreaterThan(27)
  })
})

describe('HR screens keep the past open', () => {
  it('«Nuevo colaborador» accepts a past hire date', async () => {
    mount(defineComponent({
      setup: () => () => h(UApp, null, { default: () => h(CreateEmployeeSlideover, { open: true }) }),
    }), { attachTo: document.body })
    await settle()
    await openTrigger()
    expect(document.querySelectorAll('[data-slot="cellTrigger"]').length).toBeGreaterThan(27)
    expect(disabledDays()).toHaveLength(0)
  })

  it('«Dar de baja» accepts a termination that already happened', async () => {
    mount(defineComponent({
      setup: () => () => h(UApp, null, { default: () => h(TerminateEmployeeDialog, { open: true, employee }) }),
    }), { attachTo: document.body })
    await settle()
    await openTrigger()
    expect(document.querySelectorAll('[data-slot="cellTrigger"]').length).toBeGreaterThan(27)
    expect(disabledDays()).toHaveLength(0)
  })

  it.each([
    ['Ausencias (fecha inicio)', AusenciasPanel, { employee, canCreate: true, canUpdate: true }, 'Solicitar ausencia'],
    ['Compensación (sueldo)', CompensacionPanel, { employee, canReadSalary: true, canCreateSalary: true, canUpdate: true }, 'Nuevo ajuste'],
    ['Compensación (puesto)', CompensacionPanel, { employee, canReadSalary: true, canCreateSalary: true, canUpdate: true }, 'Nuevo'],
    ['Documentos (vencimiento)', DocumentosPanel, { employee, canCreate: true, canDelete: true }, 'Subir'],
  ])('%s accepts past dates', async (_label, component, props, openLabel) => {
    const wrapper = mountWithUApp(component, { props, attachTo: document.body })
    await settle()
    const opener = wrapper.findAll('button').find((button) => button.text().trim() === openLabel)
    expect(opener, `missing «${openLabel}»`).toBeTruthy()
    await opener!.trigger('click')
    await settle()
    await openTrigger()
    expect(document.querySelectorAll('[data-slot="cellTrigger"]').length).toBeGreaterThan(27)
    expect(disabledDays()).toHaveLength(0)
  })
})
