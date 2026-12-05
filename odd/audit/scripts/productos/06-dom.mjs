import { withAdmin, go, shot, text, sleep } from './lib.mjs'

await withAdmin(async ({ page }) => {
  await go(page, '/pos/products/new')
  const info = await page.evaluate(() => {
    const out = []
    document.querySelectorAll('button, input, select, textarea, [role=combobox], [role=switch]').forEach((e) => {
      const r = e.getBoundingClientRect()
      if (!r.width) return
      out.push(`${e.tagName} role=${e.getAttribute('role')} type=${e.getAttribute('type')} name=${e.getAttribute('name')} id=${e.id} aria=${e.getAttribute('aria-label')} ph=${e.getAttribute('placeholder')} txt=${(e.innerText || '').slice(0, 30).replace(/\n/g, ' ')}`)
    })
    return out
  })
  console.log(info.join('\n'))
})
