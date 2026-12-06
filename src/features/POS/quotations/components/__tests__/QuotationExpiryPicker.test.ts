import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import QuotationExpiryPicker from '../QuotationExpiryPicker.vue'

// DateFieldPopover wraps UPopover + UCalendar — in jsdom there's no
// layout engine, so we stub it and test the contract:
//   - The modelValue prop is forwarded correctly (date-only slice).
//   - The update:modelValue event is mapped to update:expiresAt with
//     the full midnight-UTC ISO.
//   - Read-only mode hides the picker and clear button.
//   - The clear button emits null.

const DateFieldPopoverStub = {
  name: 'DateFieldPopover',
  props: {
    modelValue: { type: [String, Object], default: null },
    placeholder: { type: String, default: '' },
    disabled: { type: Boolean, default: false },
    minIso: { type: [String, Object], default: null },
    testid: { type: String, default: 'date-field-popover' },
    portalClass: { type: String, default: undefined },
  },
  emits: ['update:modelValue'],
  template: `
    <button
      :data-testid="testid"
      :data-portal-class="portalClass"
      @click="$emit('update:modelValue', '2026-12-25')"
    >{{ modelValue || placeholder }}</button>
  `,
}

beforeEach(() => {
  vi.clearAllMocks()
})

function mountPicker(props: { expiresAt: string | null; readonly: boolean; portalClass?: string }) {
  return mount(QuotationExpiryPicker, {
    props,
    global: {
      stubs: { DateFieldPopover: DateFieldPopoverStub },
    },
  })
}

describe('QuotationExpiryPicker — display', () => {
  it('renders "Sin expiración" when expiresAt is null', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: false })
    expect(wrapper.text()).toMatch(/sin expiraci[oó]n/i)
  })

  it('says "Sin expiración" once in the editable picker besides its chip', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: false })
    const outside = wrapper
      .findAll('span, p')
      .filter((node) => node.text() === 'Sin expiración' && !node.element.closest('[data-testid="expiry-chips"]'))
    expect(outside).toHaveLength(0)
    // The date field and the chip never both say it: one "Sin expiración" in the whole picker.
    expect(wrapper.text().match(/Sin expiración/g)).toHaveLength(1)
    expect(wrapper.html()).not.toMatch(/uppercase|tracking-wide/)
    expect(wrapper.get('[data-testid="quotation-expiry-picker"] p').text()).toBe('Expira')
  })

  it('lets the date field alone show the date while editing (no echo beside «Quitar expiración»)', () => {
    const wrapper = mountPicker({
      expiresAt: '2026-09-15T12:00:00.000Z',
      readonly: false,
    })
    expect(wrapper.text()).not.toMatch(/septiembre/i)
    expect(wrapper.find('[data-testid="expiry-clear-button"]').exists()).toBe(true)
  })

  it('forwards the date-only slice to DateFieldPopover', () => {
    const wrapper = mountPicker({
      expiresAt: '2026-09-15T12:00:00.000Z',
      readonly: false,
    })
    const popover = wrapper.findComponent(DateFieldPopoverStub)
    expect(popover.props('modelValue')).toBe('2026-09-15')
  })
})

describe('QuotationExpiryPicker — DRAFT (editable)', () => {
  it('renders the DateFieldPopover when readonly is false', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: false })
    expect(wrapper.find('[data-testid="expiry-date-field"]').exists()).toBe(true)
  })

  it('renders the "Quitar expiración" button when expiresAt is set', () => {
    const wrapper = mountPicker({
      expiresAt: '2026-09-15T12:00:00.000Z',
      readonly: false,
    })
    expect(wrapper.find('[data-testid="expiry-clear-button"]').exists()).toBe(true)
  })

  it('hides the "Quitar expiración" button when expiresAt is null', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: false })
    expect(wrapper.find('[data-testid="expiry-clear-button"]').exists()).toBe(false)
  })

  it('emits full ISO timestamp when DateFieldPopover updates', async () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: false })
    const popover = wrapper.find('[data-testid="expiry-date-field"]')
    await popover.trigger('click')

    const emitted = wrapper.emitted('update:expiresAt')
    expect(emitted).toBeDefined()
    // COT-04: the end of 25 dic in America/Mexico_City (23:59:59.999 local).
    expect(emitted![0]![0]).toBe('2026-12-26T05:59:59.999Z')
  })

  it('emits null when DateFieldPopover emits null', async () => {
    // Override the stub to emit null on click
    const wrapper = mount(QuotationExpiryPicker, {
      props: { expiresAt: '2026-09-15T12:00:00.000Z', readonly: false },
      global: {
        stubs: {
          DateFieldPopover: {
            ...DateFieldPopoverStub,
            template: `<button data-testid="expiry-date-field" @click="$emit('update:modelValue', null)">clear</button>`,
          },
        },
      },
    })
    const popover = wrapper.find('[data-testid="expiry-date-field"]')
    await popover.trigger('click')

    expect(wrapper.emitted('update:expiresAt')![0]![0]).toBeNull()
  })

  it('emits null when "Quitar expiración" is clicked', async () => {
    const wrapper = mountPicker({
      expiresAt: '2026-09-15T12:00:00.000Z',
      readonly: false,
    })
    await wrapper.get('[data-testid="expiry-clear-button"]').trigger('click')
    expect(wrapper.emitted('update:expiresAt')![0]![0]).toBeNull()
  })
})

describe('QuotationExpiryPicker — readonly', () => {
  it('hides the DateFieldPopover when readonly is true', () => {
    const wrapper = mountPicker({
      expiresAt: '2026-09-15T12:00:00.000Z',
      readonly: true,
    })
    expect(wrapper.find('[data-testid="expiry-date-field"]').exists()).toBe(false)
  })

  it('hides the "Quitar expiración" button when readonly is true', () => {
    const wrapper = mountPicker({
      expiresAt: '2026-09-15T12:00:00.000Z',
      readonly: true,
    })
    expect(wrapper.find('[data-testid="expiry-clear-button"]').exists()).toBe(false)
  })

  it('still displays the formatted date when readonly and expiresAt is set', () => {
    const wrapper = mountPicker({
      expiresAt: '2026-09-15T12:00:00.000Z',
      readonly: true,
    })
    expect(wrapper.text()).toContain('2026')
  })

  it('still displays "Sin expiración" when readonly and expiresAt is null', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: true })
    expect(wrapper.text()).toMatch(/sin expiraci[oó]n/i)
  })
})

// T-UI-17/18/19 — REQ-UI-006 expiry shortcut chips. The picker renders
// four shortcut chips below the date input — "7 días", "15 días", "30 días",
// "Sin expiración". Selecting a chip computes `expiresAt = now + N days`
// and emits `update:expiresAt`. The chip whose value matches the current
// `expiresAt` is highlighted as active; "Sin expiración" matches when
// `expiresAt` is null. The chips are HIDDEN in readonly mode.
describe('QuotationExpiryPicker — shortcut chips (T-UI-17/18/19 / REQ-UI-006)', () => {
  it('renders the chip container with testid "expiry-chips"', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: false })
    expect(wrapper.find('[data-testid="expiry-chips"]').exists()).toBe(true)
  })

  it('renders the four shortcut chips (7 días, 15 días, 30 días, Sin expiración)', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: false })
    expect(wrapper.find('[data-testid="expiry-chip-7"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="expiry-chip-15"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="expiry-chip-30"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="expiry-chip-none"]').exists()).toBe(true)
  })

  it('hides the chips when readonly is true (SENT/EXPIRED/CANCELLED)', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: true })
    expect(wrapper.find('[data-testid="expiry-chips"]').exists()).toBe(false)
  })

  it('emits ISO timestamp at +7 days when the "7 días" chip is clicked', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-01T12:00:00.000Z'))
    try {
      const wrapper = mountPicker({ expiresAt: null, readonly: false })
      await wrapper.get('[data-testid="expiry-chip-7"]').trigger('click')
      const emitted = wrapper.emitted('update:expiresAt')
      expect(emitted).toBeDefined()
      // Anchor at midnight UTC of the same day so the result matches
      // exactly (the chips normalize to T00:00:00.000Z like the picker).
      const value = emitted![0]![0] as string
      expect(new Date(value).toISOString()).toBe('2026-08-09T05:59:59.999Z')
    } finally {
      vi.useRealTimers()
    }
  })

  it('emits ISO timestamp at +15 days when the "15 días" chip is clicked', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-01T12:00:00.000Z'))
    try {
      const wrapper = mountPicker({ expiresAt: null, readonly: false })
      await wrapper.get('[data-testid="expiry-chip-15"]').trigger('click')
      const value = wrapper.emitted('update:expiresAt')![0]![0] as string
      expect(new Date(value).toISOString()).toBe('2026-08-17T05:59:59.999Z')
    } finally {
      vi.useRealTimers()
    }
  })

  it('emits ISO timestamp at +30 days when the "30 días" chip is clicked', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-01T12:00:00.000Z'))
    try {
      const wrapper = mountPicker({ expiresAt: null, readonly: false })
      await wrapper.get('[data-testid="expiry-chip-30"]').trigger('click')
      const value = wrapper.emitted('update:expiresAt')![0]![0] as string
      expect(new Date(value).toISOString()).toBe('2026-09-01T05:59:59.999Z')
    } finally {
      vi.useRealTimers()
    }
  })

  it('emits null when the "Sin expiración" chip is clicked', async () => {
    const wrapper = mountPicker({
      expiresAt: '2026-09-15T00:00:00.000Z',
      readonly: false,
    })
    await wrapper.get('[data-testid="expiry-chip-none"]').trigger('click')
    expect(wrapper.emitted('update:expiresAt')![0]![0]).toBeNull()
  })

  it('marks the active chip based on the current expiresAt value', () => {
    // expiresAt is +15 days from anchor → the 15 chip is active.
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-01T12:00:00.000Z'))
    try {
      const wrapper = mountPicker({
        expiresAt: '2026-08-17T05:59:59.999Z',
        readonly: false,
      })
      expect(wrapper.get('[data-testid="expiry-chip-15"]').attributes('data-active')).toBe('true')
      expect(wrapper.get('[data-testid="expiry-chip-7"]').attributes('data-active')).toBe('false')
      expect(wrapper.get('[data-testid="expiry-chip-30"]').attributes('data-active')).toBe('false')
      expect(wrapper.get('[data-testid="expiry-chip-none"]').attributes('data-active')).toBe(
        'false',
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('marks the "Sin expiración" chip as active when expiresAt is null', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: false })
    expect(wrapper.get('[data-testid="expiry-chip-none"]').attributes('data-active')).toBe('true')
    expect(wrapper.get('[data-testid="expiry-chip-7"]').attributes('data-active')).toBe('false')
  })

  it('paints the selected shortcut chip with the action role only', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: false })

    expect(wrapper.get('[data-testid="expiry-chip-none"]').classes()).toContain(
      'text-[var(--hf-action)]',
    )
    expect(wrapper.get('[data-testid="expiry-chip-7"]').classes()).not.toContain(
      'text-[var(--hf-action)]',
    )
  })

  it('falls back to no active chip when expiresAt does not match any shortcut', () => {
    // Pin "now" so the date never lands on day 7, 15 or 30 from today
    // (with a real clock it matched the 30-day chip on 2026-11-24).
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-01T12:00:00.000Z'))
    try {
      const wrapper = mountPicker({
        expiresAt: '2026-12-25T00:00:00.000Z',
        readonly: false,
      })
      expect(wrapper.get('[data-testid="expiry-chip-7"]').attributes('data-active')).toBe('false')
      expect(wrapper.get('[data-testid="expiry-chip-15"]').attributes('data-active')).toBe('false')
      expect(wrapper.get('[data-testid="expiry-chip-30"]').attributes('data-active')).toBe('false')
      expect(wrapper.get('[data-testid="expiry-chip-none"]').attributes('data-active')).toBe('false')
    } finally {
      vi.useRealTimers()
    }
  })
})

// T6 / S3,S4 — optional, inert portal opt-in forwarded to the installed
// DateFieldPopover (the teleport owner), preserving every existing behavior
// when the prop is absent.
describe('QuotationExpiryPicker — optional portalClass forwarding', () => {
  const LISTBOX_PORTAL = 'hf-theme hf-ui quotations-workspace-portal'

  it('forwards the workspace marker to the installed DateFieldPopover', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: false, portalClass: LISTBOX_PORTAL })

    expect(wrapper.get('[data-testid="expiry-date-field"]').attributes('data-portal-class')).toBe(
      LISTBOX_PORTAL,
    )
  })

  it('forwards no marker when the prop is absent (defaults inert)', () => {
    const wrapper = mountPicker({ expiresAt: null, readonly: false })

    expect(
      wrapper.get('[data-testid="expiry-date-field"]').attributes('data-portal-class'),
    ).toBeUndefined()
  })

  it('keeps the expiry update/clear mapping alongside the opt-in', async () => {
    const wrapper = mountPicker({
      expiresAt: '2026-09-15T12:00:00.000Z',
      readonly: false,
      portalClass: LISTBOX_PORTAL,
    })

    await wrapper.get('[data-testid="expiry-date-field"]').trigger('click')
    expect(wrapper.emitted('update:expiresAt')![0]![0]).toBe('2026-12-26T05:59:59.999Z')

    await wrapper.get('[data-testid="expiry-clear-button"]').trigger('click')
    expect(wrapper.emitted('update:expiresAt')![1]![0]).toBeNull()
  })
})

// ── COT-04: business-day end in America/Mexico_City ─────────────────────────
describe('QuotationExpiryPicker — Mexico City business day (COT-04)', () => {
  it('«15 días» counts from today in Mexico City, not from the UTC day', async () => {
    vi.useFakeTimers()
    // 5 dic 21:00 in Mexico City is already 6 dic in UTC.
    vi.setSystemTime(new Date('2026-12-06T03:00:00.000Z'))
    try {
      const wrapper = mountPicker({ expiresAt: null, readonly: false })
      await wrapper.get('[data-testid="expiry-chip-15"]').trigger('click')
      // 20 dic 23:59:59.999 local.
      expect(wrapper.emitted('update:expiresAt')![0]![0]).toBe('2026-12-21T05:59:59.999Z')
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the stored end-of-day as its Mexico City day in the date field', () => {
    const wrapper = mountPicker({ expiresAt: '2026-12-21T05:59:59.999Z', readonly: false })
    expect(wrapper.findComponent(DateFieldPopoverStub).props('modelValue')).toBe('2026-12-20')
  })

  it('reads the stored end-of-day as its Mexico City day when read-only', () => {
    const wrapper = mountPicker({ expiresAt: '2026-12-21T05:59:59.999Z', readonly: true })
    expect(wrapper.get('[data-testid="expiry-display"]').text()).toBe('20 de diciembre de 2026')
  })

  it('an old midnight-UTC expiry shows the day it really ends in Mexico City', () => {
    // 20 dic 00:00Z is 19 dic 18:00 local: the quotation ends on 19 dic.
    const wrapper = mountPicker({ expiresAt: '2026-12-20T00:00:00.000Z', readonly: true })
    expect(wrapper.get('[data-testid="expiry-display"]').text()).toBe('19 de diciembre de 2026')
  })
})
