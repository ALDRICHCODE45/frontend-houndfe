// node odd/audit/scripts/compras/run.mjs <userKey|admin> <steps.mjs> [width height dark]
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import * as lib from './lib.mjs'

const [userKey, stepsFile, w = '1440', h = '900', dark = ''] = process.argv.slice(2)
const creds = userKey === 'admin' ? lib.adminCreds() : lib.auditUser(userKey)
const { browser, context, page } = await lib.launch({ width: +w, height: +h, dark: dark === 'dark', creds })
try {
  await lib.login(page, creds)
  const mod = await import(pathToFileURL(path.resolve(stepsFile)).href)
  await mod.default({ page, context, ...lib })
} catch (e) {
  console.log('[error]', e.message.slice(0, 600))
  await lib.shot(page, '_last-error').catch(() => {})
} finally {
  if (page.__statePath) await context.storageState({ path: page.__statePath }).catch(() => {})
  await browser.close()
}
