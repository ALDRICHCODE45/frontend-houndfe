// RolePermissionsSlideover: permissions per business module (S5b: one or more
// backend subjects) are selectable rows with a round mark (listbox / option
// aria-selected) under a header that toggles the whole module with a mixed state (docs/design-system.md §Selección sin
// checkboxes). The save payload keeps the permission-id model.
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const grouped = vi.hoisted(() => ({
  // Out of order on purpose: the editor shows read, create, update (S5c).
  Product: [
    { id: 'p-update', action: 'update', description: null },
    { id: 'p-read', action: 'read', description: null },
    { id: 'p-create', action: 'create', description: null },
  ],
  // Same «Productos» module as Product (S5b).
  ProductCost: [{ id: 'pc-read', action: 'read', description: null }],
  Customer: [
    { id: 'c-read', action: 'read', description: null },
    { id: 'c-create', action: 'create', description: null },
  ],
}))

vi.mock('@tanstack/vue-query', async () => {
  const { ref } = await vi.importActual<typeof import('vue')>('vue')
  return {
    useQuery: () => ({
      data: ref(grouped),
      refetch: async () => ({ data: grouped }),
    }),
  }
})

vi.mock('../../api/roles.api', () => ({
  rolesApi: {
    getPermissionsGrouped: vi.fn(async () => grouped),
    getById: vi.fn(async () => ({
      id: 'role-1',
      permissions: [{ subject: 'Product', action: 'read' }],
    })),
  },
}))

import RolePermissionsSlideover from '../RolePermissionsSlideover.vue'

const USlideover = {
  name: 'USlideover',
  props: ['open'],
  template: '<div v-if="open"><slot name="body" /><slot name="footer" /></div>',
}

const role = {
  id: 'role-1',
  name: 'Cajero',
  description: null,
  isSystem: false,
  permissionCount: 1,
  userCount: 0,
  createdAt: '',
  updatedAt: '',
}

async function mountOpen(extra: Record<string, unknown> = {}) {
  const wrapper = mount(RolePermissionsSlideover, {
    props: { open: false, role, ...extra },
    global: { stubs: { USlideover, Slideover: USlideover } },
  })
  await wrapper.setProps({ open: true })
  await flushPromises()
  return wrapper
}

const subjectHead = (w: Awaited<ReturnType<typeof mountOpen>>, label: string) =>
  w.findAll('button[aria-expanded]').find((b) => b.text().includes(label))!

describe('RolePermissionsSlideover', () => {
  it('has no classic checkbox anywhere', async () => {
    const wrapper = await mountOpen()
    for (const head of wrapper.findAll('button[aria-expanded]')) await head.trigger('click')
    expect(wrapper.findAll('[role="listbox"]')).toHaveLength(2)
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    expect(wrapper.find('[role="checkbox"]').exists()).toBe(false)
  })

  it('opens a module as a multiselect listbox with the role permissions selected', async () => {
    const wrapper = await mountOpen()
    const head = subjectHead(wrapper, 'Productos')
    expect(head.attributes('aria-expanded')).toBe('false')
    expect(head.text()).toContain('1 de 4')

    await head.trigger('click')
    expect(head.attributes('aria-expanded')).toBe('true')

    const listbox = wrapper.get('[role="listbox"]')
    expect(listbox.attributes('aria-multiselectable')).toBe('true')
    const options = listbox.findAll('[role="option"]')
    expect(options).toHaveLength(4)
    expect(options.map((o) => o.attributes('aria-selected'))).toEqual(['true', 'false', 'false', 'false'])
    // Subjects in module order, then actions in S5c order.
    expect(options.map((o) => o.find('.roles-perm-option__label').text())).toEqual([
      'Ver productos',
      'Crear productos',
      'Editar productos',
      'Ver costos de productos',
    ])
  })

  // S5a: never show the technical code in the role editor.
  it('never renders a technical permission code', async () => {
    const wrapper = await mountOpen()
    await wrapper.findAll('button').find((b) => b.text() === 'Expandir todo')!.trigger('click')
    expect(wrapper.findAll('[role="option"]')).toHaveLength(6)
    const text = wrapper.text()
    expect(text).not.toContain('product:read')
    expect(text).not.toMatch(/\b(read|create|update):\w+/i)
    expect(text).not.toMatch(/\w+:(read|create|update)\b/i)
    expect(wrapper.find('code').exists()).toBe(false)
  })

  it('still finds a permission by its technical code', async () => {
    const wrapper = await mountOpen()
    await wrapper.get('input').setValue('productcost:read')
    const heads = wrapper.findAll('button[aria-expanded]')
    expect(heads).toHaveLength(1)
    expect(heads[0]!.text()).toContain('Productos')
    expect(heads[0]!.text()).toContain('0 de 1')
  })

  it('toggles a permission from the whole row and saves the id model', async () => {
    const wrapper = await mountOpen()
    await subjectHead(wrapper, 'Productos').trigger('click')
    const options = () => wrapper.findAll('[role="option"]')

    await options()[1]!.trigger('click')
    expect(options()[1]!.attributes('aria-selected')).toBe('true')
    await options()[0]!.trigger('keydown', { key: ' ' })
    expect(options()[0]!.attributes('aria-selected')).toBe('false')

    await wrapper.findAll('button').find((b) => b.text() === 'Guardar permisos')!.trigger('click')
    expect(wrapper.emitted('save')).toEqual([[{ roleId: 'role-1', permissionIds: ['p-create'] }]])
  })

  it('has a mixed module header that selects, then clears, every permission of all its subjects', async () => {
    const wrapper = await mountOpen()
    await subjectHead(wrapper, 'Productos').trigger('click')
    const group = () => wrapper.get('button[aria-pressed]')
    expect(group().text()).toContain('Productos')
    expect(group().attributes('aria-pressed')).toBe('mixed')

    await group().trigger('click')
    expect(group().attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('[role="option"]').every((o) => o.attributes('aria-selected') === 'true')).toBe(true)
    expect(subjectHead(wrapper, 'Productos').text()).toContain('4 de 4')
    expect(wrapper.text()).toContain('4 de 6 permisos seleccionados')

    await group().trigger('click')
    expect(group().attributes('aria-pressed')).toBe('false')
    expect(wrapper.text()).toContain('0 de 6 permisos seleccionados')
  })

  it('saves the ids of every subject of a module selected from its header', async () => {
    const wrapper = await mountOpen()
    await subjectHead(wrapper, 'Productos').trigger('click')
    await wrapper.get('button[aria-pressed]').trigger('click')

    await wrapper.findAll('button').find((b) => b.text() === 'Guardar permisos')!.trigger('click')
    const [[payload]] = wrapper.emitted('save') as [[{ permissionIds: string[] }]]
    expect([...payload.permissionIds].sort()).toEqual(['p-create', 'p-read', 'p-update', 'pc-read'])
  })

  it('keeps the other subjects untouched when one subject changes', async () => {
    const wrapper = await mountOpen()
    await subjectHead(wrapper, 'Clientes').trigger('click')
    await wrapper.get('button[aria-pressed]').trigger('click')

    await wrapper.findAll('button').find((b) => b.text() === 'Guardar permisos')!.trigger('click')
    const [[payload]] = wrapper.emitted('save') as [[{ permissionIds: string[] }]]
    expect([...payload.permissionIds].sort()).toEqual(['c-create', 'c-read', 'p-read'])
  })

  // ROLES-04: the modules sit under their area heading, in menu order.
  it('shows each module under its area heading, in menu order', async () => {
    const wrapper = await mountOpen()

    const areas = wrapper.findAll('[data-testid="roles-perm-area"]')
    expect(areas.map((area) => area.get('h3').text())).toEqual(['Ventas y clientes', 'Productos e inventario'])
    expect(areas[0]!.text()).toContain('Clientes')
    expect(areas[1]!.text()).toContain('Productos')
  })

  // ROLES-10: «Ver roles» shows what each role allows, without changing it.
  it('shows the role permissions read-only: no save, no bulk buttons, rows locked', async () => {
    const wrapper = await mountOpen({ readonly: true })
    await subjectHead(wrapper, 'Productos').trigger('click')

    const labels = wrapper.findAll('button').map((b) => b.text())
    expect(labels).not.toContain('Guardar permisos')
    expect(labels).not.toContain('Seleccionar todo')
    expect(labels).not.toContain('Deseleccionar todo')
    expect(labels).toContain('Cerrar')
    const options = wrapper.findAll('[role="option"]')
    expect(options.every((o) => o.attributes('aria-disabled') === 'true')).toBe(true)

    await options[1]!.trigger('click')
    expect(wrapper.findAll('[role="option"]')[1]!.attributes('aria-selected')).toBe('false')
  })
})

// Handoff 51 §4e: granting a permission you do not hold answers 403 INSUFFICIENT_RANK.
describe('RolePermissionsSlideover — permissions you do not hold', () => {
  const held = ['read:Product', 'create:Product', 'read:Customer', 'create:Customer']

  it('disables them with «No puedes otorgar permisos que tú no tienes»', async () => {
    const wrapper = await mountOpen({ heldPermissionCodes: held })
    await subjectHead(wrapper, 'Productos').trigger('click')

    const options = wrapper.findAll('[role="option"]')
    expect(options.map((o) => o.attributes('aria-disabled'))).toEqual([undefined, undefined, 'true', 'true'])
    expect(options[2]!.text()).toContain('No puedes otorgar permisos que tú no tienes')
    await options[2]!.trigger('click')
    expect(wrapper.findAll('[role="option"]')[2]!.attributes('aria-selected')).toBe('false')
    expect(wrapper.get('[data-testid="roles-perm-grant-hint"]').text()).toContain(
      'No puedes otorgar permisos que tú no tienes',
    )
  })

  it('«Seleccionar todo» only selects what you hold', async () => {
    const wrapper = await mountOpen({ heldPermissionCodes: held })
    await wrapper.findAll('button').find((b) => b.text() === 'Seleccionar todo')!.trigger('click')
    await wrapper.findAll('button').find((b) => b.text() === 'Guardar permisos')!.trigger('click')

    const [[payload]] = wrapper.emitted('save') as [[{ permissionIds: string[] }]]
    expect([...payload.permissionIds].sort()).toEqual(['c-create', 'c-read', 'p-create', 'p-read'])
  })

  it('limits nothing without held codes (super admin or unknown)', async () => {
    const wrapper = await mountOpen({ heldPermissionCodes: null })
    await subjectHead(wrapper, 'Productos').trigger('click')
    expect(wrapper.findAll('[role="option"]').some((o) => o.attributes('aria-disabled') === 'true')).toBe(false)
    expect(wrapper.find('[data-testid="roles-perm-grant-hint"]').exists()).toBe(false)
  })

  it('explains why a role is read-only when it has permissions you lack', async () => {
    const wrapper = await mountOpen({ readonly: true, lockedReason: 'Este rol tiene permisos que tú no tienes.' })
    expect(wrapper.get('[data-testid="roles-perm-locked"]').text()).toBe('Este rol tiene permisos que tú no tienes.')
  })
})

// Handoff 51 §4e (L9): the server checks the other holders when permissions are removed.
describe('RolePermissionsSlideover — holders note', () => {
  const note = 'Este rol lo tienen 2 personas. Para quitarle permisos a un rol, renombrarlo o eliminarlo, necesitas más permisos que cada una de las otras personas que lo tienen.'

  it('shows the holders note while editing', async () => {
    const wrapper = await mountOpen({ holdersNote: note })
    expect(wrapper.get('[data-testid="roles-perm-holders"]').text()).toBe(note)
  })

  it('hides it when read-only or without a note', async () => {
    expect((await mountOpen({ holdersNote: note, readonly: true })).find('[data-testid="roles-perm-holders"]').exists()).toBe(false)
    expect((await mountOpen()).find('[data-testid="roles-perm-holders"]').exists()).toBe(false)
  })
})
