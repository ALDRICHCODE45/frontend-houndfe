// Read-only GET helper: opens a side tab in the same context, captures the bearer from its first API request
// (kept in driver memory only), runs the GET and closes the tab. The audited tab is never reloaded.
pages.apiGet = async (page, p) => {
  const side = await page.context().newPage()
  try {
    const tok = await new Promise(res => {
      const h = r => { const a = r.headers().authorization; if (r.url().includes(':3003') && a) { side.off('request', h); res(a) } }
      side.on('request', h); side.goto('http://127.0.0.1:4175/inventory/transfers').catch(() => {}); setTimeout(() => res(null), 10000)
    })
    return await side.evaluate(async ([p, tok]) => { const x = await fetch('http://localhost:3003' + p, { headers: { authorization: tok } }); return x.status + ' ' + await x.text() }, [p, tok])
  } finally { await side.close().catch(() => {}) }
}
return 'ok'
