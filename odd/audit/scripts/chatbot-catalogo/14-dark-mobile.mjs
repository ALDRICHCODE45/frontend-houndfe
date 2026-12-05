// Dark spot-check and 390 px for the chatbot screens + old redirect with query (admin, read-only).
import { launch, adminCreds, text, shot, guardWhatsApp } from './lib.mjs'
for (const [mode, w, h] of [['dark', 1440, 900], ['light', 390, 844]]) {
  const { browser, page, log, asLogin } = await launch({ as: 'admin', colorScheme: mode, width: w, height: h })
  await guardWhatsApp(page)
  await asLogin(adminCreds())
  if (mode === 'dark') await page.evaluate(() => { document.documentElement.classList.add('dark') })
  for (const [p, id, wt] of [['/chatbot/solicitudes', 'inbox', 'cargad'], ['/chatbot/solicitudes/b074f222-0c97-432f-ab31-bee66cc66432', 'detail', 'Qué hacer'], ['/sistema/atencion-chatbot?tab=plazos', 'settings-plazos', 'Plazos por tipo'], ['/sistema/atencion-chatbot?tab=horario', 'settings-horario', 'Horario de atención']]) {
    await page.goto(`http://localhost:4173${p}`, { waitUntil: 'commit' })
    await page.getByText(wt).first().waitFor({ timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(1200)
    const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
    const sw = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
    console.log(mode, w, p, 'dark=', isDark, 'scrollWidth/inner', sw)
    await shot(page, `cb-14-${mode}-${w}-${id}`, { fullPage: false })
  }
  if (mode === 'light') {
    await page.goto('http://localhost:4173/pos/decisiones-pendientes?status=RESOLVED#x', { waitUntil: 'commit' }); await page.waitForTimeout(2500)
    console.log('redirect →', page.url())
  }
  console.log(log.join('\n'))
  await browser.close()
}
