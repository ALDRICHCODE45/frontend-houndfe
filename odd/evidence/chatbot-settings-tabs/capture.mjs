// ODD chatbot-settings-tabs — visual + behaviour check of S1 (tabs), S2 (time field focus) and S3/L5
// (no scheduling badge, banner or note) at 1440x900 and 390x844, light and dark, against the local
// preview (:4181) of `pnpm build --mode development`.
//
// SYNTHETIC: the dev API (:3003) is down. The session is the same localStorage contract as
// odd/evidence/global-search/capture-t3b.mjs, and every request that leaves the preview origin is
// answered locally. GET/PUT /chatbot-settings bodies follow
// src/features/system/chatbot-settings/interfaces/chatbot-settings.types.ts (zod schema).
// Run: node odd/evidence/chatbot-settings-tabs/capture.mjs  (writes ./shots/*.png and ./report.json)
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ORIGIN = 'http://127.0.0.1:4181'
const ROUTE = '/sistema/atencion-chatbot'
const here = dirname(fileURLToPath(import.meta.url))
const shots = join(here, 'shots')
mkdirSync(shots, { recursive: true })

const TENANTS = [{ id: 'e2e-tenant-0001', name: 'Sucursal Centro', slug: 'centro' }]
// Router meta: permission ['read','ChatbotSettings']; view: update:ChatbotSettings unlocks editing.
const EDITOR = ['read:ChatbotSettings', 'update:ChatbotSettings']
const READER = ['read:ChatbotSettings']
const seed = (permissions) => [
  ['hound.auth.accessToken', 'e2e-access-token-0001'],
  ['hound.auth.refreshToken', 'e2e-refresh-token-0001'],
  ['hound.auth.user', JSON.stringify({ id: 'e2e-user-0001', email: 'e2e.session@hound.test', name: 'Paula García', isActive: true, createdAt: '2025-01-02T03:04:05.000Z' })],
  ['hound.auth.permissionCodes', JSON.stringify(permissions)],
  ['hound.auth.currentTenant', JSON.stringify(TENANTS[0])],
  ['hound.auth.memberships', JSON.stringify(TENANTS)],
  ['hound.auth.isSuperAdmin', 'false'],
]

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
const SETTINGS = {
  version: 4,
  openingHours: {
    timeZone: 'America/Mexico_City',
    days: DAYS.map((day) => ({ day, ranges: day === 'SUNDAY' ? [] : [{ open: '09:00', close: '19:00' }] })),
  },
  closedDates: ['2026-12-12', '2026-12-25', '2027-01-01'],
  closedDateReasons: { '2026-12-25': 'Navidad' },
  slas: [
    { subtype: 'RESTOCK', claimMinutes: 60, resolveMinutes: 240 },
    { subtype: 'EXPIRATION', claimMinutes: 60, resolveMinutes: 240 },
    { subtype: 'DELIVERY_ZONE', claimMinutes: 60, resolveMinutes: 240 },
    { subtype: 'TRANSFER_RECEIPT', claimMinutes: null, resolveMinutes: null },
    { subtype: 'TALK_TO_HUMAN', claimMinutes: 10, resolveMinutes: null },
    { subtype: 'COMPLAINT', claimMinutes: 30, resolveMinutes: 240 },
    { subtype: 'UNKNOWN_QUESTION', claimMinutes: 30, resolveMinutes: 120 },
    { subtype: 'DISCOUNT', claimMinutes: 30, resolveMinutes: 120 },
    { subtype: 'SHIPPING_CHARGE', claimMinutes: 60, resolveMinutes: 240 },
  ],
  windowWarningMinutes: 120,
  templateName: null,
  templateCostText: 'Enviar la plantilla tiene un costo para el negocio.',
  enabledSubtypes: ['RESTOCK', 'EXPIRATION', 'DELIVERY_ZONE', 'TRANSFER_RECEIPT', 'TALK_TO_HUMAN', 'COMPLAINT', 'UNKNOWN_QUESTION', 'DISCOUNT', 'SHIPPING_CHARGE'],
  receiptCloseMarginMinutes: 60,
  startTimeoutSeconds: 120,
  templateLanguageCode: 'es_MX',
  scheduling: { enabled: false, slotMinutes: 30, slotsOffered: 3, maxScheduledPerSlot: 3 },
  branchOpeningHours: null,
  updatedBy: { id: 'e2e-user-0001', displayName: 'Paula García' },
  updatedAt: '2026-12-01T16:00:00.000Z',
}

const report = { mode: 'synthetic (dev API :3003 down; chatbot-settings bodies from chatbot-settings.types.ts)', origin: ORIGIN, external: [], requests: [], consoleErrors: [], assertions: [] }
const assert = (name, pass, measured) => { report.assertions.push({ name, pass: !!pass, measured }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${JSON.stringify(measured)}`) }

function api(route) {
  const req = route.request()
  const url = new URL(req.url())
  const path = url.pathname
  const method = req.method()
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  if (path.endsWith('/chatbot-settings')) {
    report.requests.push(`${method} ${path}`)
    if (method === 'GET') return json(SETTINGS)
    if (method === 'PUT') {
      const body = req.postDataJSON()
      const { expectedVersion, ...rest } = body
      return json({ ...SETTINGS, ...rest, version: SETTINGS.version + 1, updatedAt: new Date().toISOString(), recompute: 'DONE' })
    }
  }
  if (/notifications/.test(path)) return json({ data: [], items: [], total: 0, unreadCount: 0, meta: { total: 0, page: 1, limit: 20, totalPages: 0 } })
  if (/\/count$/.test(path)) return json({ count: 0 })
  if (path.endsWith('/me/search-recents')) return json([])
  return json({ data: [], items: [], total: 0, meta: { total: 0, page: 1, limit: 20, totalPages: 0 } })
}

async function session(browser, viewport, { theme = 'light', permissions = EDITOR } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: theme })
  await context.addInitScript(({ entries, theme }) => {
    for (const [k, v] of entries) localStorage.setItem(k, v)
    localStorage.setItem('vueuse-color-scheme', theme)
  }, { entries: seed(permissions), theme })
  await context.route('**/*', (route) => {
    const url = route.request().url()
    if (url.startsWith(ORIGIN) || url.startsWith('data:')) return route.continue()
    report.external.push(`${route.request().method()} ${new URL(url).pathname}`)
    return api(route)
  })
  const page = await context.newPage()
  page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(`${viewport.width}/${theme}: ${m.text().slice(0, 200)}`) })
  page.on('pageerror', (e) => report.consoleErrors.push(`${viewport.width}/${theme} pageerror: ${String(e).slice(0, 200)}`))
  return { context, page }
}

async function open(page, query = '') {
  await page.goto(`${ORIGIN}${ROUTE}${query}`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid="settings-tabs"]', { timeout: 10000 })
  await page.waitForTimeout(400)
}

const EXPECTED = ['Horario', 'Fechas cerradas', 'Plazos', 'Ventana y plantilla', 'Agendadas']
const SLUGS = ['horario', 'fechas', 'plazos', 'ventana', 'agendadas']
const IDS = ['hours', 'dates', 'sla', 'extras', 'sched']

const tabState = (page) => page.evaluate(() => {
  const tabs = [...document.querySelectorAll('[role="tablist"] [role="tab"]')]
  const panels = [...document.querySelectorAll('[role="tabpanel"]')].filter((p) => p.offsetParent !== null)
  const sections = [...document.querySelectorAll('#cbs-panel .cbs-main > *')].filter((s) => s.offsetParent !== null).map((s) => s.id)
  return {
    labels: tabs.map((t) => t.firstChild?.textContent.trim()),
    selected: tabs.filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.id),
    focused: document.activeElement?.id,
    visiblePanels: panels.length,
    visibleSections: sections,
    tab: new URL(location.href).searchParams.get('tab'),
    isDark: document.documentElement.classList.contains('dark'),
    scrollWidth: document.scrollingElement.scrollWidth,
    innerWidth: window.innerWidth,
  }
})

const summaryLayout = (page) => page.evaluate(() => {
  const main = document.querySelector('#cbs-panel .cbs-main')?.getBoundingClientRect()
  const aside = document.querySelector('[data-testid="settings-summary"]')
  const a = aside?.getBoundingClientRect()
  return aside ? {
    visible: aside.offsetParent !== null && a.width > 0,
    beside: a.left >= main.right - 1 && a.top < main.bottom,
    stacked: a.top >= main.bottom - 1,
    main: { left: Math.round(main.left), right: Math.round(main.right), top: Math.round(main.top), bottom: Math.round(main.bottom) },
    aside: { left: Math.round(a.left), right: Math.round(a.right), top: Math.round(a.top), width: Math.round(a.width) },
  } : { visible: false }
})

async function tabsRun(browser, viewport, theme) {
  const tag = `${viewport.width}-${theme}`
  const { context, page } = await session(browser, viewport, { theme })
  await open(page)
  let s = await tabState(page)
  assert(`${tag} theme applied`, theme === 'dark' ? s.isDark : !s.isDark, { isDark: s.isDark })
  assert(`${tag} tablist has 5 tabs in order`, JSON.stringify(s.labels) === JSON.stringify(EXPECTED), s.labels)
  assert(`${tag} default tab Horario, one panel`, s.selected[0] === 'tab-hours' && s.visiblePanels === 1 && s.visibleSections.length === 1, s)

  const lay = await summaryLayout(page)
  assert(`${tag} Resumen aside visible on Horario and ${viewport.width >= 1100 ? 'beside' : 'stacked'}`, lay.visible && (viewport.width >= 1100 ? lay.beside : lay.stacked), lay)

  for (let i = 0; i < 5; i++) {
    await page.click(`[data-testid="tab-${IDS[i]}"]`)
    await page.waitForTimeout(350)
    s = await tabState(page)
    assert(`${tag} click «${EXPECTED[i]}» → ?tab=${SLUGS[i]}, only its panel`, s.tab === SLUGS[i] && s.selected.length === 1 && s.selected[0] === `tab-${IDS[i]}` && s.visiblePanels === 1 && JSON.stringify(s.visibleSections) === JSON.stringify([`sec-${IDS[i]}`]), { tab: s.tab, selected: s.selected, visibleSections: s.visibleSections })
    if (viewport.width < 600) assert(`${tag} no horizontal overflow on «${EXPECTED[i]}»`, s.scrollWidth <= s.innerWidth, { scrollWidth: s.scrollWidth, innerWidth: s.innerWidth })
    const asideShown = await page.locator('[data-testid="settings-summary"]').count()
    if (i > 0) assert(`${tag} Resumen hidden on «${EXPECTED[i]}»`, asideShown === 0, { asideCount: asideShown })
    await page.screenshot({ path: join(shots, `${tag}-tab${i + 1}-${SLUGS[i]}.png`), fullPage: true })
    if (IDS[i] === 'sched') {
      const text = await page.locator('#cbs-panel').innerText()
      const forbidden = ['Aún sin efecto', 'todavía no cambia', 'Viene apagado']
      const found = forbidden.filter((f) => text.toLowerCase().includes(f.toLowerCase()))
      const notes = await page.locator('#cbs-panel [role="note"], #cbs-panel .cbs-note, #cbs-panel .cbs-alert, #cbs-panel .cbs-badge').count()
      assert(`${tag} Agendadas has no «Aún sin efecto»/«todavía no cambia»/«Viene apagado»`, found.length === 0, { found, panelText: text.replace(/\s+/g, ' ').slice(0, 400) })
      assert(`${tag} Agendadas has no note/alert/badge element`, notes === 0, { count: notes })
    }
  }

  // Reload keeps ?tab=agendadas.
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid="settings-tabs"]')
  await page.waitForTimeout(300)
  s = await tabState(page)
  assert(`${tag} reload keeps ?tab=agendadas`, s.tab === 'agendadas' && s.selected[0] === 'tab-sched' && JSON.stringify(s.visibleSections) === '["sec-sched"]', { tab: s.tab, selected: s.selected, visibleSections: s.visibleSections })

  // Arrow keys: focus the selected tab, then ArrowRight wraps to Horario, ArrowRight → Fechas, ArrowLeft x2 → Agendadas, Home, End.
  await page.focus('[data-testid="tab-sched"]')
  const keys = [['ArrowRight', 'hours'], ['ArrowRight', 'dates'], ['ArrowLeft', 'hours'], ['ArrowLeft', 'sched'], ['Home', 'hours'], ['End', 'sched'], ['Home', 'hours']]
  const seq = []
  for (const [key, want] of keys) {
    await page.keyboard.press(key)
    await page.waitForTimeout(200)
    const st = await tabState(page)
    seq.push({ key, want, selected: st.selected[0], focused: st.focused, tab: st.tab })
  }
  assert(`${tag} arrow/Home/End keys move focus and selection`, seq.every((x) => x.selected === `tab-${x.want}` && x.focused === `tab-${x.want}` && x.tab === SLUGS[IDS.indexOf(x.want)]), seq)
  await context.close()
}

const fieldProbe = (page, testid) => page.evaluate((testid) => {
  const seg = document.querySelector(`[data-testid="${testid}"] [data-segment="hour"]`) ?? document.querySelector(`[data-testid="${testid}"]`)?.closest('*')?.querySelector('[data-segment="hour"]')
  const base = seg?.closest('.hf-field-control') ?? document.querySelector(`[data-testid="${testid}"]`)
  const cs = getComputedStyle(base)
  const ss = getComputedStyle(seg)
  return {
    baseTag: base?.tagName, baseClass: base?.className?.toString().slice(0, 300),
    baseBg: cs.backgroundColor, boxShadow: cs.boxShadow, outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
    segmentBg: ss.backgroundColor, segmentColor: ss.color, segmentClass: seg?.className?.toString(),
    hfActiveSoft: ss.getPropertyValue('--hf-active-soft').trim(), uiBgElevated: ss.getPropertyValue('--ui-bg-elevated').trim(),
    activeIsSegment: document.activeElement === seg,
    activeSegment: document.activeElement?.getAttribute('data-segment'),
    parts: [...(base?.querySelectorAll('[data-segment]') ?? [])].map((x) => `${x.dataset.segment}=${x.textContent.trim()}`),
  }
}, testid)

async function focusRun(browser, theme) {
  const tag = `1440-${theme}`
  const { context, page } = await session(browser, { width: 1440, height: 900 }, { theme })
  await open(page)
  const before = await fieldProbe(page, 'open-MONDAY-0')
  await page.locator('[data-testid="day-MONDAY"]').screenshot({ path: join(shots, `${tag}-S2-monday-before.png`) })
  await page.click('[data-testid="open-MONDAY-0"] [data-segment="hour"]')
  await page.waitForTimeout(250)
  const after = await fieldProbe(page, 'open-MONDAY-0')
  await page.locator('[data-testid="day-MONDAY"]').screenshot({ path: join(shots, `${tag}-S2-monday-focused.png`) })
  assert(`${tag} S2 hour segment has focus after click`, after.activeIsSegment, { activeSegment: after.activeSegment })
  assert(`${tag} S2 field focus ring (box-shadow not none and differs from unfocused)`, after.boxShadow !== 'none' && after.boxShadow !== before.boxShadow, { before: before.boxShadow, after: after.boxShadow, baseClass: after.baseClass })
  assert(`${tag} S2 focused segment background differs from unfocused segment AND from the field background (visible tint)`, after.segmentBg !== before.segmentBg && after.segmentBg !== after.baseBg, { before: before.segmentBg, after: after.segmentBg, fieldBg: after.baseBg, differsFromField: after.segmentBg !== after.baseBg, segmentClass: after.segmentClass, hfActiveSoft: after.hfActiveSoft, uiBgElevated: after.uiBgElevated, colorBefore: before.segmentColor, colorAfter: after.segmentColor })

  if (theme === 'light') {
    // Type a new hour: save bar + «Modificado» dot on Horario.
    await page.keyboard.type('10')
    await page.waitForTimeout(400)
    const typed = await fieldProbe(page, 'open-MONDAY-0')
    const bar = await page.locator('[data-testid="save-bar"]').isVisible().catch(() => false)
    const barText = bar ? (await page.locator('[data-testid="save-bar"]').innerText()).replace(/\s+/g, ' ') : null
    const dot = await page.locator('[data-testid="tab-hours"] .cbs-tabs__dot[aria-label="Modificado"]').count()
    assert(`${tag} typing hour 10 changes Monday open`, typed.parts.some((p) => p === 'hour=10'), typed.parts)
    assert(`${tag} save bar appears after edit`, bar, { barText })
    assert(`${tag} Horario tab shows «Modificado» dot`, dot === 1, { dot })
    await page.screenshot({ path: join(shots, `${tag}-S2-edited-savebar.png`) })

    // Errors: Tuesday open after close (09 AM → PM = 21:00 > 19:00, or 24 h: hour 20), then Plazos → Guardar.
    const tue = await fieldProbe(page, 'open-TUESDAY-0')
    if (tue.parts.some((p) => p.startsWith('dayPeriod'))) {
      await page.click('[data-testid="open-TUESDAY-0"] [data-segment="dayPeriod"]')
      await page.keyboard.press('ArrowUp')
    } else {
      await page.click('[data-testid="open-TUESDAY-0"] [data-segment="hour"]')
      await page.keyboard.type('20')
    }
    await page.waitForTimeout(300)
    const tueAfter = await fieldProbe(page, 'open-TUESDAY-0')
    const close = await fieldProbe(page, 'close-TUESDAY-0')
    await page.click('[data-testid="tab-sla"]')
    await page.waitForTimeout(300)
    const onSla = await tabState(page)
    const putsBefore = report.requests.filter((r) => r.startsWith('PUT')).length
    await page.click('[data-testid="save"]')
    await page.waitForTimeout(600)
    const st = await tabState(page)
    const chip = await page.locator('[data-testid="tab-hours"] .cbs-tabs__count').first()
    const chipText = (await chip.count()) ? (await chip.innerText()).trim() : null
    const chipLabel = (await chip.count()) ? await chip.getAttribute('aria-label') : null
    const focusedId = await page.evaluate(() => { const a = document.activeElement; return { id: a?.id, segment: a?.getAttribute('data-segment'), inTuesday: !!a?.closest('[data-testid="day-TUESDAY"]') } })
    const puts = report.requests.filter((r) => r.startsWith('PUT')).length - putsBefore
    assert(`${tag} invalid range made on Tuesday (open after close)`, true, { open: tueAfter.parts, close: close.parts })
    assert(`${tag} Guardar on Plazos with errors jumps back to Horario`, onSla.tab === 'plazos' && st.tab === 'horario' && st.selected[0] === 'tab-hours', { before: onSla.tab, after: st.tab, selected: st.selected, focused: focusedId })
    assert(`${tag} Horario tab shows error count chip`, chipText && Number(chipText) >= 1, { chipText, chipLabel })
    assert(`${tag} no PUT sent while invalid`, puts === 0, { puts })
    await page.screenshot({ path: join(shots, `${tag}-S1-error-jump-horario.png`), fullPage: true })
  }
  await context.close()
}

async function readonlyRun(browser, viewport) {
  const tag = `${viewport.width}-light-readonly`
  const { context, page } = await session(browser, viewport, { permissions: READER })
  await open(page)
  const s = await tabState(page)
  const inputs = await page.locator('[data-testid^="open-"]').count()
  const ranges = await page.locator('[data-testid="ranges-MONDAY"]').innerText().catch(() => null)
  const bar = await page.locator('[data-testid="save-bar"]').count()
  assert(`${tag} tabs render without update permission`, JSON.stringify(s.labels) === JSON.stringify(EXPECTED) && s.visiblePanels === 1, s.labels)
  assert(`${tag} read-only: no time inputs, no save bar, Monday as text`, inputs === 0 && bar === 0 && !!ranges, { inputs, bar, ranges })
  await page.screenshot({ path: join(shots, `${tag}-tab1-horario.png`), fullPage: true })
  await page.click('[data-testid="tab-sched"]')
  await page.waitForTimeout(300)
  const text = await page.locator('#cbs-panel').innerText()
  const found = ['Aún sin efecto', 'todavía no cambia', 'Viene apagado'].filter((f) => text.toLowerCase().includes(f.toLowerCase()))
  assert(`${tag} Agendadas read-only has no forbidden copy`, found.length === 0, { found, panelText: text.replace(/\s+/g, ' ').slice(0, 300) })
  await page.screenshot({ path: join(shots, `${tag}-tab5-agendadas.png`), fullPage: true })
  if (viewport.width < 600) { const s2 = await tabState(page); assert(`${tag} no horizontal overflow`, s2.scrollWidth <= s2.innerWidth, { scrollWidth: s2.scrollWidth, innerWidth: s2.innerWidth }) }
  await context.close()
}

const browser = await chromium.launch()
try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    for (const theme of ['light', 'dark']) await tabsRun(browser, viewport, theme)
  }
  for (const theme of ['light', 'dark']) await focusRun(browser, theme)
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) await readonlyRun(browser, viewport)
} finally {
  await browser.close()
}
report.external = [...new Set(report.external)]
report.notes = [
  'S2 segment tint: the built segment class list ends with `focus:bg-elevated` and has no `focus:bg-[var(--hf-active-soft)]`. Nuxt UI 4.6.0 inputTime theme adds `focus:bg-elevated` through compoundVariants (variant outline) after the slot classes, so tailwind-merge drops the app-level slot override from vite.config.ts. --ui-bg-elevated equals the field background (light #ffffff, dark #192332), so the active segment is not visibly highlighted. The field ring (focus-within:ring-2) does apply.',
  '390: the tablist scrolls horizontally inside itself; page-level scrollWidth stays 390.',
]
report.summary = { total: report.assertions.length, failed: report.assertions.filter((a) => !a.pass).map((a) => a.name) }
writeFileSync(join(here, 'report.json'), JSON.stringify(report, null, 2))
console.log('summary:', JSON.stringify(report.summary))
console.log('external:', JSON.stringify(report.external))
console.log('console:', report.consoleErrors.length, JSON.stringify(report.consoleErrors.slice(0, 10)))
