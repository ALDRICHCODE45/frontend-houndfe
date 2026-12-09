// scroll the variants section into view without scrollIntoView on overflow-hidden shells
const h = page.getByRole('heading', { name: 'Variantes' }).first()
await h.evaluate(el => { let p = el.parentElement; while (p) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) { p.scrollTop += el.getBoundingClientRect().top - p.getBoundingClientRect().top - 80; break } p = p.parentElement } })
await page.waitForTimeout(400)
