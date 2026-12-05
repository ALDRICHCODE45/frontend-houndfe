// Creates «Audit Rol Compras Total» and «Audit Rol Comprador» via /admin/roles and assigns procurement permissions.
const PLAN = {
  'Audit Rol Compras Total': { desc: 'Compras completo (auditoría compras)', perms: null /* all procurement + product:read */ },
  'Audit Rol Comprador': { desc: 'Compras sin confirmar ni cancelar (auditoría compras)', perms: ['procurementsupplier:read', 'procurementpurchaseorder:read', 'procurementpurchaseorder:create', 'procurementpurchaseorder:update', 'product:read'] },
}
export default async ({ page, BASE, settle, shot }) => {
  await page.goto(BASE + '/admin/roles'); await settle(page, 2000)
  for (const [name, p] of Object.entries(PLAN)) {
    if (!(await page.locator('tbody tr', { hasText: name }).count())) {
      await page.getByRole('button', { name: 'Crear rol' }).click(); await settle(page, 800)
      const dlg = page.locator('[role=dialog]').last()
      await dlg.locator('input[name=name]').fill(name)
      const desc = dlg.locator('textarea, input[name=description]').first()
      if (await desc.count()) await desc.fill(p.desc)
      await dlg.locator('button[type=submit]').click(); await settle(page, 1500)
      if (await page.locator('[role=dialog]').count()) { await page.keyboard.press('Escape'); await settle(page, 500) }
    }
    const row = page.locator('tbody tr', { hasText: name })
    await row.locator('td').last().locator('button').click()
    await page.getByRole('menuitem', { name: /Permisos/ }).click(); await settle(page, 1200)
    const dlg = page.locator('[role=dialog]').last()
    const search = dlg.getByPlaceholder('Buscar permisos…')
    await search.fill('procurement'); await page.waitForTimeout(700)
    // expand all subjects
    for (const h of await dlg.locator('.roles-perm-subject__head').all()) if ((await h.getAttribute('aria-expanded')) !== 'true') await h.click()
    await page.waitForTimeout(400)
    const opts = await dlg.locator('[role=option]').evaluateAll(els => els.map(e => ({ code: e.querySelector('code')?.textContent?.trim(), sel: e.getAttribute('aria-selected'), text: e.innerText.replace(/\s+/g, ' ') })))
    console.log(name, 'procurement options:', JSON.stringify(opts, null, 0))
    await shot(page, `06-perm-${name.replace(/\s+/g, '-')}`)
    const wanted = p.perms ?? opts.map(o => o.code)
    for (const o of opts) {
      const want = wanted.includes(o.code)
      if ((o.sel === 'true') !== want) await dlg.locator('[role=option]', { has: page.locator('code', { hasText: new RegExp(`^${o.code}$`) }) }).click()
    }
    // product:read
    await search.fill('product:read'); await page.waitForTimeout(700)
    for (const h of await dlg.locator('.roles-perm-subject__head').all()) if ((await h.getAttribute('aria-expanded')) !== 'true') await h.click()
    const pr = dlg.locator('[role=option]', { has: page.locator('code', { hasText: /^product:read$/ }) })
    if (await pr.count() && (await pr.getAttribute('aria-selected')) !== 'true') await pr.click()
    await page.waitForTimeout(300)
    await shot(page, `06-perm-${name.replace(/\s+/g, '-')}-selected`)
    await dlg.getByRole('button', { name: 'Guardar permisos' }).click(); await settle(page, 1500)
    console.log((await page.locator('tbody tr', { hasText: name }).innerText()).replace(/\s+/g, ' '))
  }
}
