/**
 * linked-products T5 (S5; artboard 06 «Desvincular»; handoff 75 §6.4): «Desvincular de las demás
 * sucursales». The confirmation says nothing is deleted or changed in either product and that the
 * others stay linked; 204 → refresh; 404 PRODUCT_NOT_LINKED → refresh quietly.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductLinkedUnlinkDialog from '../ProductLinkedUnlinkDialog.vue'
import { productLinksApi } from '../../api/product-links.api'

vi.mock('../../api/product-links.api', () => ({ productLinksApi: { unlink: vi.fn() } }))

function mountDialog(others: string[]) {
  return mountWithUApp(ProductLinkedUnlinkDialog, {
    props: { open: true, productId: 'p1', productName: 'Croqueta Hill’s 1.8 kg', currentBranchName: 'Sucursal Centro', others },
    attachTo: document.body,
  })
}

const text = () => document.body.textContent ?? ''
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === label)
const httpError = (status: number, data: Record<string, unknown> = {}) => Object.assign(new Error('http'), { response: { status, data } })

beforeEach(() => vi.mocked(productLinksApi.unlink).mockReset())
afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductLinkedUnlinkDialog', () => {

  it('the header never shrinks and leaves room for ✕ (390px live audit)', async () => {
    mountDialog(['Sucursal Norte'])
    await flushPromises()
    const header = document.querySelector<HTMLElement>('[role="dialog"] [data-slot="header"]')!
    expect(header.className).toContain('shrink-0')
    expect(header.className).toContain('pe-14')
  })
  it('says nothing is deleted or changed in either product and that the others stay linked', async () => {
    mountDialog(['Sucursal Norte', 'Sucursal Sur'])
    await flushPromises()
    expect(text()).toContain('¿Desvincular este producto?')
    expect(text()).toContain('No se borra ni cambia nada.')
    expect(text()).toContain('Precio, stock e historial se quedan como están en cada sucursal')
    expect(text()).toContain('Sucursal Norte y Sucursal Sur siguen vinculadas entre sí.')
    expect(text()).toContain('Al editarlo en Sucursal Centro ya no te preguntaremos si aplicar el cambio en Sucursal Norte y Sucursal Sur.')
    expect(productLinksApi.unlink).not.toHaveBeenCalled()
  })

  it('with one other branch: that product stays as it is, without the link', async () => {
    mountDialog(['Sucursal Norte'])
    await flushPromises()
    expect(text()).toContain('El producto de Sucursal Norte se queda como está, solo deja de estar vinculado.')
  })

  it('204: unlinks this product only and asks to refresh', async () => {
    vi.mocked(productLinksApi.unlink).mockResolvedValue()
    const wrapper = mountDialog(['Sucursal Norte'])
    await flushPromises()
    button('Desvincular de las demás')!.click()
    await flushPromises()
    expect(productLinksApi.unlink).toHaveBeenCalledWith('p1')
    expect(wrapper.emitted('unlinked')).toEqual([[{ alreadyUnlinked: false }]])
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('404 PRODUCT_NOT_LINKED: refreshes quietly, no error', async () => {
    vi.mocked(productLinksApi.unlink).mockRejectedValueOnce(httpError(404, { error: 'PRODUCT_NOT_LINKED', code: 'PRODUCT_NOT_LINKED' }))
    const wrapper = mountDialog(['Sucursal Norte'])
    await flushPromises()
    button('Desvincular de las demás')!.click()
    await flushPromises()
    expect(wrapper.emitted('unlinked')).toEqual([[{ alreadyUnlinked: true }]])
    expect(document.querySelector('[role="alert"]')).toBeNull()
  })

  it('403: names the permission and keeps the dialog open', async () => {
    vi.mocked(productLinksApi.unlink).mockRejectedValueOnce(httpError(403, {}))
    const wrapper = mountDialog(['Sucursal Norte'])
    await flushPromises()
    button('Desvincular de las demás')!.click()
    await flushPromises()
    expect(text()).toContain('Te falta el permiso «Editar productos» en Sucursal Centro. No se desvinculó.')
    expect(wrapper.emitted('unlinked')).toBeUndefined()
  })
})
