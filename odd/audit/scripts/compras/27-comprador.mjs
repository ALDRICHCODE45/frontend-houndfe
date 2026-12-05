// Permission split: Audit Comprador (read supplier, read/create/update orders, read product; no confirm/cancel/delete)
export default async ({ page, BASE, API, settle, shot, text, controls }) => {
  const flat = async (s) => (await text(page, s)).replace(/\n/g, ' | ')
  console.log('landing', page.url())
  await shot(page, '27-comprador-landing')
  console.log('[nav]', (await flat('aside, nav')).slice(0, 400))
  // suppliers: read only
  await page.goto(BASE + '/procurement/suppliers'); await settle(page, 1500)
  await shot(page, '27-comprador-suppliers')
  console.log('[suppliers controls]', (await controls(page, 'main')).split('\n').filter(l => !/columna/.test(l)).slice(0, 12).join('\n'))
  await page.getByRole('button', { name: 'Audit Proveedor 3' }).first().click().catch(() => {}); await settle(page, 800)
  if (await page.locator('[role=dialog]').count()) { console.log('[supplier open]', await flat('[role=dialog]')); console.log(await controls(page, '[role=dialog]')); await shot(page, '27-comprador-supplier-open'); await page.keyboard.press('Escape'); await settle(page, 400) }
  // orders
  await page.goto(BASE + '/procurement/purchase-orders'); await settle(page, 1500)
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill('Audit Orden 5'); await settle(page, 1500)
  await page.getByRole('button', { name: /Acciones de la orden de Audit Proveedor 3/ }).first().click(); await settle(page, 600)
  console.log('[row menu draft]', await controls(page, '[role=menu]'))
  await shot(page, '27-comprador-row-menu')
  await page.keyboard.press('Escape'); await settle(page, 300)
  await page.locator('main').getByRole('button', { name: /Audit Proveedor 3/ }).first().click(); await settle(page, 1500)
  await shot(page, '27-comprador-draft-open', { fullPage: true })
  console.log('[draft open]', (await flat('[role=dialog]')).slice(0, 500))
  console.log(await controls(page, '[role=dialog]'))
  await page.locator('[role=dialog]').last().getByRole('button', { name: 'Más acciones de la orden' }).click().catch(() => console.log('no more menu')); await settle(page, 500)
  console.log('[more menu]', await controls(page, '[role=menu]').catch(() => ''))
  await page.keyboard.press('Escape'); await settle(page, 300)
  await page.keyboard.press('Escape'); await settle(page, 600)
  // confirmed order 1
  await page.getByPlaceholder('Buscar por proveedor o nota...').fill('Audit Orden 1'); await settle(page, 1500)
  await page.getByRole('button', { name: /Acciones de la orden de Audit Proveedor 1/ }).first().click(); await settle(page, 600)
  console.log('[row menu confirmed]', await controls(page, '[role=menu]'))
  await page.keyboard.press('Escape'); await settle(page, 300)
  // backend enforcement: try confirm / cancel order 5 directly (expect 403)
  const ids = JSON.parse(process.env.IDS || '{}')
  const res = await page.evaluate(async ({ API, ids }) => {
    const token = localStorage.getItem('hound.auth.accessToken')
    const out = {}
    const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'Idempotency-Key': crypto.randomUUID() }
    if (ids.order5) {
      const g = await fetch(`${API}/procurement/purchase-orders/${ids.order5}`, { headers: h }); const o = await g.json()
      out.get = g.status
      const c = await fetch(`${API}/procurement/purchase-orders/${ids.order5}/confirm`, { method: 'POST', headers: h, body: JSON.stringify({ expectedVersion: o.version, expectedSupplierVersion: o.supplierCurrentVersion, expectedReferenceToken: o.referenceToken }) })
      out.confirm = c.status + ' ' + (await c.text()).slice(0, 120)
      const x = await fetch(`${API}/procurement/purchase-orders/${ids.order5}/cancel`, { method: 'POST', headers: { ...h, 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ expectedVersion: o.version }) })
      out.cancel = x.status + ' ' + (await x.text()).slice(0, 120)
    }
    const s = await fetch(`${API}/procurement/suppliers`, { method: 'POST', headers: { ...h, 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ displayName: 'Audit Proveedor Prohibido' }) })
    out.createSupplier = s.status + ' ' + (await s.text()).slice(0, 120)
    return out
  }, { API, ids })
  console.log('[backend enforcement]', JSON.stringify(res))
}
