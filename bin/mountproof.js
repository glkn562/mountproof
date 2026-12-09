#!/usr/bin/env node
import { parseArgs } from 'node:util'
import path from 'node:path'
import { checkPage, launchBrowser } from '../src/check.js'
import { entryUrl, indexBuild, prefix } from '../src/mount.js'

const help = `Mountproof · Check a local static build under a deployment prefix.

  node bin/mountproof.js <build-dir> --base /docs/ [--base /]
  node bin/mountproof.js dist --base /app/ --spa --page settings --json

  --base PATH    Mount prefix, repeatable (default /)
  --page ROUTE   Entry relative to each prefix, repeatable (default index route)
  --spa          Serve index.html for missing in-prefix paths
  --wait MS      Observe requests after page load (default 500, max 30000)
  --json         Emit a machine-readable report
  --help         Print usage

  Exit 0 clean · 1 findings · 2 input or runtime error`

function advice(finding, base) {
  switch (finding.reason) {
    case 'off-prefix': return finding.availableAt
      ? `File exists at ${finding.availableAt}. For Vite, build with base '${base}'.`
      : `The URL escaped '${base}'. Check the build base and whether the asset was emitted.`
    case 'html-fallback': return 'The SPA rewrite returned index.html. Ship the asset at this path or correct the request.'
    case 'html-asset': return 'The file contains HTML where an asset was expected. Inspect the emitted file.'
    case 'missing': return 'Check the emitted filename, letter case, and path relative to the requesting page.'
    case 'unsupported-method': return 'This request needs a backend. The static build can only serve GET and HEAD.'
    default: return 'Check the path encoding in the generated URL.'
  }
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    help: { type: 'boolean', short: 'h' }, json: { type: 'boolean' }, spa: { type: 'boolean' },
    base: { type: 'string', multiple: true }, page: { type: 'string', multiple: true },
    wait: { type: 'string', default: '500' },
  } })
  if (values.help) { console.log(help); return 0 }
  if (positionals.length !== 1 || /^(?:[a-z][\w+.-]*:\/\/|[/\\]{2})/i.test(positionals[0])) {
    throw new Error('Pass one local build directory. Use --help for examples.')
  }
  const wait = Number(values.wait)
  if (!/^\d+$/.test(values.wait) || !Number.isSafeInteger(wait) || wait > 30000) {
    throw new Error('--wait must be an integer from 0 to 30000.')
  }
  const bases = [...new Set((values.base ?? ['/']).map(prefix))]
  const pages = [...new Set(values.page ?? [''])]
  for (const base of bases) for (const page of pages) entryUrl(base, page)
  const root = path.resolve(positionals[0])
  const files = await indexBuild(root)
  if (values.spa && !files.has('index.html')) throw new Error('--spa requires index.html at the build root.')
  const browser = await launchBrowser()
  const runs = []
  try {
    for (const base of bases) {
      for (const page of pages) {
        const run = await checkPage(browser, root, files, base, page, { spa: values.spa, wait })
        for (const finding of run.findings) finding.hint = advice(finding, base)
        runs.push(run)
      }
    }
  } finally {
    await browser.close()
  }
  const total = runs.reduce((n, run) => n + run.findings.length, 0)
  if (values.json) console.log(JSON.stringify({ version: 1, runs, findings: total }, null, 2))
  else {
    for (const run of runs) {
      const skipped = run.skippedExternal ? ` · ${run.skippedExternal} external skipped` : ''
      console.log(`${run.findings.length ? 'FAIL' : 'PASS'}  ${run.entry}  · ${run.requests} local requests${skipped}`)
      for (const f of run.findings) {
        const url = new URL(f.url)
        console.log(`  ${f.status} ${f.reason}  ${f.resource}  ${f.method} ${url.pathname}${url.search}`)
        console.log(`    From ${f.page}\n    ${f.hint}`)
      }
    }
    const loads = runs.length === 1 ? 'page load' : 'page loads'
    console.log(`\n${runs.length} ${loads} · ${total} ${total === 1 ? 'finding' : 'findings'}`)
  }
  return total ? 1 : 0
}

try { process.exitCode = await main() }
catch (err) {
  console.error('Mountproof: ' + err.message)
  process.exitCode = 2
}
