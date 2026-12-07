// helper: defines globalThis.api(page, method, url, body) using the app's stored token (never logged)
globalThis.api = (page, method, url, body) => page.evaluate(async ([method, url, body]) => {
  const raw = localStorage.getItem('hound.auth.accessToken') || ''
  let tok = raw; try { tok = JSON.parse(raw) } catch {}
  const ten = localStorage.getItem('hound.auth.currentTenant')
  let tid = ''; try { const t = JSON.parse(ten); tid = t?.id || t?.tenantId || t } catch { tid = ten }
  const r = await fetch('http://localhost:3003' + url, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok, 'x-tenant-id': tid }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, body: (await r.text()).slice(0, 8000) }
}, [method, url, body])
