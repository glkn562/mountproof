import { chromium } from 'playwright-core'
import { entryUrl, locate, problem } from './mount.js'
import { preview } from './preview.js'

export async function launchBrowser() {
  const args = ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
  if (process.env.MOUNTPROOF_BROWSER) {
    return chromium.launch({ executablePath: process.env.MOUNTPROOF_BROWSER, args })
  }
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try { return await chromium.launch({ channel, args }) }
    catch (err) {
      if (!/executable doesn't exist|distribution .* is not found/i.test(err.message)) throw err
    }
  }
  throw new Error('Chromium was not found. Run "npx playwright-core install chromium" or set MOUNTPROOF_BROWSER to a Chromium executable.')
}

export async function checkPage(browser, root, files, base, pageName, options) {
  const server = await preview(root, files, base, options.spa)
  const entry = entryUrl(base, pageName, server.origin)
  const findings = new Map()
  let requests = 0
  let skippedExternal = 0
  let navigationError
  let context
  try {
    context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false })
    const page = await context.newPage()
    await context.routeWebSocket('**/*', socket => socket.close())
    await context.route('**/*', async route => {
      const req = route.request()
      if (new URL(req.url()).origin === server.origin) return route.continue()
      skippedExternal++
      if (req.isNavigationRequest() && req.frame() === page.mainFrame()) {
        navigationError = new Error('The page navigated away from the local build.')
      }
      await route.abort()
    })
    page.on('response', response => {
      const url = new URL(response.url())
      if (url.origin !== server.origin) return
      const req = response.request()
      const headers = response.headers()
      requests++
      const status = response.status()
      const resource = req.resourceType()
      const reason = problem({ kind: headers['x-mountproof-match'], status }, resource,
        headers['content-type'], headers['x-mountproof-html'] === '1', url.pathname, req.headers().accept ?? '')
      if (!reason) return
      const frameUrl = req.frame().url()
      const from = frameUrl.startsWith(server.origin + '/') ? frameUrl : entry.href
      const requestedBy = from.slice(server.origin.length)
      const key = JSON.stringify([requestedBy, req.method(), url.href, resource])
      const finding = { page: requestedBy, url: url.href, method: req.method(), resource, status, reason }
      if (reason === 'off-prefix') {
        const candidate = new URL(url.href)
        candidate.pathname = base + url.pathname.slice(1)
        if (locate(files, base, candidate, false).kind === 'file') {
          finding.availableAt = candidate.pathname + candidate.search
        }
      }
      findings.set(key, finding)
    })
    await page.goto(entry.href, { waitUntil: 'load', timeout: 15000 }).catch(err => {
      if (![...findings.values()].some(f => f.resource === 'document' && f.url === entry.href.split('#')[0])) throw navigationError ?? err
    })
    await page.waitForTimeout(options.wait)
    if (server.error || navigationError) throw server.error ?? navigationError
    return { base, entry: entry.href.slice(server.origin.length), requests, skippedExternal,
      findings: [...findings.values()].sort((a, b) => a.url.localeCompare(b.url) || a.page.localeCompare(b.page)) }
  } finally {
    try { await context?.close() } finally { await server.close() }
  }
}
