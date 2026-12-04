// S6 / audit finding #7: reproduce the phantom «Descuentos −$1.00» (discountCents 100, no customer)
// against the dev API with fetch only. Same endpoints the POS uses:
//   POST /sales/drafts · POST /sales/drafts/:id/items · PUT|DELETE /sales/drafts/:id/customer
//   GET /sales/drafts (list; there is no GET by id) · DELETE /sales/drafts/:id (discard)
// Never charges, never edits prices/discounts/promotions/settings.
// Run: set -a; source /tmp/houndfe-ux-audit.cred; set +a; node odd/evidence/pos-sale-ux/scripts/40-minus-one-discount.mjs
import fs from 'node:fs'
import path from 'node:path'
import { api, loginApi } from './40-api-lib.mjs'

const OUT_JSON = path.resolve('odd/evidence/pos-sale-ux/minus-one-draft.json')

const { tenant } = await loginApi()
console.log('tenant', tenant?.name)

// ---------- helpers ----------
async function getDraft(id) {
  const list = await api('GET', '/sales/drafts')
  const d = list.find((x) => x.id === id)
  if (!d) throw new Error('draft not found in GET /sales/drafts: ' + id)
  return d
}

function compact(d) {
  return {
    discountCents: d.discountCents,
    subtotalCents: d.subtotalCents,
    totalCents: d.totalCents,
    unattributedDiscountCents: d.unattributedDiscountCents,
    appliedOrderPromotion: d.appliedOrderPromotion,
    priceListId: d.globalPriceListId ?? null,
    hasCustomer: !!d.customerId,
    items: (d.items || []).map((it) => ({
      productId: it.productId,
      name: it.productName ?? it.name,
      quantity: it.quantity,
      unitPriceCents: it.unitPriceCents,
      priceSource: it.priceSource,
      appliedPromotion: it.appliedPromotion ?? null,
      priceFallback: it.priceFallback ?? null,
      rewardKind: it.rewardKind ?? null,
    })),
  }
}

function attributedCents(d) {
  const order = d.appliedOrderPromotion?.discountAmountCents ?? 0
  const lines = (d.items || []).reduce((s, it) => s + (it.appliedPromotion?.discountCents ?? 0), 0)
  return order + lines
}

// Anomaly = the audit symptom (discountCents 100) or any discount the payload does not explain.
function anomaly(d) {
  const disc = d.discountCents ?? 0
  if (disc === 0) return null
  const reasons = []
  if (disc === 100) reasons.push('discountCents === 100 (−$1.00)')
  if ((d.unattributedDiscountCents ?? 0) > 0) reasons.push(`unattributedDiscountCents ${d.unattributedDiscountCents}`)
  if (attributedCents(d) < disc) reasons.push(`attributed ${attributedCents(d)} < discountCents ${disc}`)
  return reasons.length ? reasons.join('; ') : null
}

function redact(o) {
  if (Array.isArray(o)) return o.map(redact)
  if (!o || typeof o !== 'object') return o
  return Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k, /phone|email|whatsapp|mobile/i.test(k) && v ? '[redacted]' : redact(v)]),
  )
}

const report = { tenant: tenant?.name, scenarios: [] }

// Runs steps on a fresh draft; stops mutating at the first anomaly and keeps that draft.
async function scenario(name, steps) {
  const draft = await api('POST', '/sales/drafts')
  const sc = { name, draftId: draft.id, steps: [], anomaly: null, kept: false }
  report.scenarios.push(sc)
  console.log(`\n=== ${name} — draft ${draft.id}`)
  let last = await getDraft(draft.id)
  sc.steps.push({ step: 'create draft', ...compact(last) })
  for (const [label, fn] of steps) {
    let error = null
    try { await fn(draft.id) } catch (e) { error = e.message }
    last = await getDraft(draft.id)
    const c = compact(last)
    const an = anomaly(last)
    sc.steps.push({ step: label, ...(error ? { error } : {}), ...c, anomaly: an })
    console.log(
      `- ${label}${error ? ' [ERROR ' + error.slice(0, 160) + ']' : ''} → sub ${c.subtotalCents} disc ${c.discountCents} total ${c.totalCents} unattr ${c.unattributedDiscountCents} orderPromo ${JSON.stringify(c.appliedOrderPromotion)}`,
    )
    for (const it of c.items) if (it.appliedPromotion || it.rewardKind || it.priceFallback || it.priceSource !== 'price_list')
      console.log(`    · ${it.name} x${it.quantity} ${it.unitPriceCents} ${it.priceSource} promo=${JSON.stringify(it.appliedPromotion)} reward=${it.rewardKind} fallback=${JSON.stringify(it.priceFallback)}`)
    if (an) {
      sc.anomaly = an
      sc.kept = true
      sc.finalDraft = redact(last)
      console.log(`  !!! ANOMALY: ${an} — draft kept untouched`)
      return sc
    }
  }
  sc.finalDraft = redact(last)
  return sc
}

const add = (productId, quantity = 1) => (id) => api('POST', `/sales/drafts/${id}/items`, { productId, quantity })

// ---------- inputs ----------
// Audit carts (audit.md line 5, scripts 03/09): the first simple products of the POS catalog default
// page (GET /sales/pos-catalog?limit=50&offset=0, «Agregar» buttons in order), PUBLICO, no customer,
// up to 10 lines; and the 2-line order cart (Arena Sanitaria 10 kg + Cachorro Raza Mediana 3 kg).
const cat = await api('GET', '/sales/pos-catalog?limit=50&offset=0')
const simple = cat.items.filter((p) => !p.hasVariants && p.price)
const byName = (re) => cat.items.find((p) => re.test(p.name))

const promos = (await api('GET', '/promotions?page=1&limit=100')).data
const activeOrderPromos = promos.filter((p) => p.status === 'ACTIVE' && p.type === 'ORDER_DISCOUNT')
report.activeOrderPromotions = activeOrderPromos.map((p) => ({
  id: p.id, title: p.title, customerScope: p.customerScope, discountType: p.discountType,
  discountValue: p.discountValue, minPurchaseAmountCents: p.minPurchaseAmountCents, startDate: p.startDate, endDate: p.endDate,
}))
console.log('active ORDER_DISCOUNT promotions', JSON.stringify(report.activeOrderPromotions, null, 1))

// ---------- step 1: audit 10-line cart ----------
const tenLine = simple.slice(0, 10).map((p, i) => [`add #${i + 1} ${p.name} x1 ($${p.price.priceCents / 100})`, add(p.id, 1)])
const s1 = await scenario('audit 10-line cart, PUBLICO, no customer', tenLine)

const arena = byName(/^Arena Sanitaria Aglomerante 10 kg/)
const cachorro = byName(/^Alimento para Cachorro Raza Mediana 3 kg/)
const s2 = await scenario('audit 2-line cart, PUBLICO, no customer', [
  [`add ${arena.name} x1`, add(arena.id, 1)],
  [`add ${cachorro.name} x1`, add(cachorro.id, 1)],
])

// ---------- step 3: only when the audit carts did not reproduce ----------
if (!s1.anomaly && !s2.anomaly) {
  const custList = await api('GET', '/customers?page=1&limit=5')
  const customer = (custList.data || custList.items || custList)[0]
  await scenario('10-line cart + add/remove customer', [
    ...tenLine,
    ['assign customer', (id) => api('PUT', `/sales/drafts/${id}/customer`, { customerId: customer.id })],
    ['remove customer', (id) => api('DELETE', `/sales/drafts/${id}/customer`)],
  ])
  const humedo = promos.find((p) => /3 y paga 2 en alimento h[uú]medo/i.test(p.title))
  const humedoId = humedo?.targetItems?.[0]?.productId ?? humedo?.targetItems?.[0]?.targetId ?? byName(/H[uú]medo/).id
  await scenario('3x2 húmedo x3', [['add húmedo x3', add(humedoId, 3)]])
  const hills = byName(/Hill's/) ?? (await api('GET', "/sales/pos-catalog?limit=5&offset=0&q=Hill")).items[0]
  await scenario("Hill's croqueta (10 %)", [[`add ${hills.name} x1`, add(hills.id, 1)]])
  const premium = byName(/^Alimento Premium para Perro Adulto 15 kg/)
  await scenario('cart over $1,500', [
    [`add ${premium.name} x1`, add(premium.id, 1)],
    [`add ${arena.name} x2`, add(arena.id, 2)],
  ])
}

// ---------- cleanup: discard only the clean drafts this script created ----------
for (const sc of report.scenarios) {
  if (sc.kept) continue
  try { await api('DELETE', `/sales/drafts/${sc.draftId}`); sc.discarded = true } catch (e) { sc.discardError = e.message }
  delete sc.finalDraft
}

const kept = report.scenarios.filter((s) => s.kept)
if (kept.length) {
  fs.writeFileSync(OUT_JSON, JSON.stringify(kept[0].finalDraft, null, 2) + '\n')
  console.log('\nsaved', path.relative(process.cwd(), OUT_JSON))
}
console.log('\nSUMMARY', JSON.stringify(report.scenarios.map((s) => ({
  name: s.name, draftId: s.draftId, anomaly: s.anomaly, kept: s.kept, discarded: !!s.discarded, discardError: s.discardError,
  steps: s.steps.map((st) => `${st.step}: sub ${st.subtotalCents} disc ${st.discountCents} total ${st.totalCents} unattr ${st.unattributedDiscountCents} order ${st.appliedOrderPromotion ? st.appliedOrderPromotion.discountTitle + ' ' + st.appliedOrderPromotion.discountAmountCents : 'null'}${st.error ? ' ERR' : ''}`),
})), null, 1))
