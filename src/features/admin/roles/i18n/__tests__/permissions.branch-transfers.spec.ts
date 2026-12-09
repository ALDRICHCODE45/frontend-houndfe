import { describe, expect, it } from 'vitest'
import { comparePermissionActions, getPermissionDescription, getPermissionLabel, getPermissionModule, getSubjectArea, getSubjectLabel } from '../permissions'

// Handoff 71 §7: the role editor shows the new verbs with their own Spanish labels.
describe('branch transfer permissions in the role editor', () => {
  it.each([
    ['BranchTransfer', 'Traspasos entre sucursales'],
    ['BranchTransferSettings', 'Configuración de traspasos'],
  ])('names %s «%s» in «Productos e inventario», in the transfers module', (subject, label) => {
    expect(getSubjectLabel(subject)).toBe(label)
    // Audit B1: same place as the «Inventario» menu.
    expect(getSubjectArea(subject).id).toBe('catalog')
    expect(getPermissionModule(subject).id).toBe('branch-transfers')
  })
  it.each([
    ['BranchTransfer', 'read', 'Ver traspasos'],
    ['BranchTransfer', 'create', 'Armar borradores de traspaso'],
    ['BranchTransfer', 'send', 'Enviar traspasos'],
    ['BranchTransfer', 'receive', 'Recibir traspasos'],
    ['BranchTransfer', 'cancel', 'Cancelar traspasos o recuperar envíos'],
    ['BranchTransfer', 'resolve', 'Resolver faltantes de traspasos'],
    ['BranchTransferSettings', 'read', 'Ver la configuración de traspasos'],
    ['BranchTransferSettings', 'update', 'Cambiar la configuración de traspasos'],
  ])('labels %s:%s «%s» with a description', (subject, action, label) => {
    expect(getPermissionLabel(subject, action)).toBe(label)
    expect(getPermissionDescription(subject, action)).not.toBe('')
  })
  it('says that sending takes stock out of the branch and receiving adds it', () => {
    expect(getPermissionDescription('BranchTransfer', 'send')).toMatch(/descuenta/)
    expect(getPermissionDescription('BranchTransfer', 'receive')).toMatch(/suma/)
  })
  it('orders the verbs in workflow order: read, create, send, receive, resolve, cancel, update', () => {
    expect(['update', 'cancel', 'resolve', 'receive', 'send', 'create', 'read'].sort(comparePermissionActions)).toEqual(['read', 'create', 'send', 'receive', 'resolve', 'cancel', 'update'])
  })
  it('never shows a technical verb for an unknown subject', () => {
    expect(getPermissionLabel('Mystery', 'send')).toBe('Enviar: Mystery')
    expect(getPermissionLabel('Mystery', 'receive')).toBe('Recibir: Mystery')
    expect(getPermissionLabel('Mystery', 'resolve')).toBe('Resolver: Mystery')
    expect(getPermissionLabel('Mystery', 'cancel')).toBe('Cancelar: Mystery')
  })
})
