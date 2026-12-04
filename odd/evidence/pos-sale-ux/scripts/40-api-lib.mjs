// API-only helpers for script 40 (fetch, no browser). Mirrors the login/tenant-selection
// flow of lib.mjs (login → pick tenant «Sucursal Centro» or HOUNDFE_UX_TENANT) against
// HOUNDFE_API. Credentials come only from env (source /tmp/houndfe-ux-audit.cred); never logged.
export const API = (process.env.HOUNDFE_API || 'http://localhost:3000').replace(/\/$/, '')

let token = null

export async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = text }
  if (!res.ok) {
    const err = new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json).slice(0, 300)}`)
    err.status = res.status
    err.body = json
    throw err
  }
  return json
}

export async function loginApi() {
  const { HOUNDFE_UX_EMAIL: email, HOUNDFE_UX_PASSWORD: password, HOUNDFE_UX_TENANT: wanted } = process.env
  if (!email || !password) throw new Error('credentials env missing')
  const r = await api('POST', '/auth/login', { email, password })
  if (r?.requiresOtp) throw new Error('login requires OTP; cannot continue unattended')
  if (r?.requiresTenantSelection) {
    const tenants = r.tenants || []
    const pick =
      tenants.find((t) => wanted && (t.id === wanted || t.slug === wanted || t.name === wanted)) ||
      tenants.find((t) => /Sucursal Centro/i.test(t.name)) ||
      tenants[0]
    if (!pick) throw new Error('no tenant to select')
    const s = await api('POST', '/auth/select-tenant', { tempToken: r.tempToken, tenantId: pick.id })
    token = s.accessToken
    return { tenant: { id: pick.id, name: pick.name } }
  }
  token = r.accessToken
  const t = (r.tenants || [])[0]
  return { tenant: t ? { id: t.id, name: t.name } : null }
}
