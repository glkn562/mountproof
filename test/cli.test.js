import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
function invoke(...args) {
  const child = spawnSync(process.execPath, ['bin/mountproof.js', ...args], {
    cwd: root, encoding: 'utf8', timeout: 30000,
  })
  assert.ifError(child.error)
  return child
}
function report(expected, ...args) {
  const result = invoke(...args, '--wait', '150', '--json')
  assert.equal(result.status, expected, result.stderr + result.stdout)
  return JSON.parse(result.stdout)
}

test('a root-built module loads at / and fails under the project prefix', () => {
  const result = report(1, 'examples/root-built', '--base', '/', '--base', '/docs/')
  assert.equal(result.runs[0].findings.length, 0)
  const [finding] = result.runs[1].findings
  assert.equal(finding.reason, 'off-prefix')
  assert.equal(finding.page, '/docs/')
  assert.equal(new URL(finding.url).hostname, '127.0.0.1')
  assert.equal(new URL(finding.url).pathname, '/assets/app.js')
  assert.match(finding.hint, /\/docs\//)
  assert.equal(finding.availableAt, '/docs/assets/app.js')
})
test('a corrected module executes its runtime fetch at both prefixes', () => {
  const result = report(0, 'examples/portable', '--base', '/', '--base', '/docs/')
  assert.equal(result.findings, 0)
  for (const run of result.runs) assert.equal(run.requests, 3)
})
test('an SPA deep link loads, but a JSON fetch served fallback HTML fails', () => {
  const result = report(1, 'examples/spa', '--base', '/docs/', '--page', 'shelf', '--spa')
  assert.equal(result.findings, 1)
  const [finding] = result.runs[0].findings
  assert.deepEqual([finding.page, finding.status, finding.reason, finding.resource],
    ['/docs/shelf', 200, 'html-fallback', 'fetch'])
})
test('local-only input and invalid options return exit 2 before browser launch', () => {
  for (const args of [['https://example.test'], ['examples/portable', '--page', '//remote.test'],
    ['examples/portable', '--wait', '-1'], ['examples/portable', '--unknown']]) {
    assert.equal(invoke(...args).status, 2)
  }
})
test('detects a mislabeled HTML file and allows a real HTML fragment', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mountproof-'))
  try {
    await writeFile(path.join(dir, 'index.html'),
      '<script src="./chunk.js"></script><script>fetch("./tip.html")</script>')
    await writeFile(path.join(dir, 'chunk.js'), '<!doctype html><title>Fallback</title>')
    await writeFile(path.join(dir, 'tip.html'), '<p>Tip of the day</p>')
    const result = report(1, dir, '--base', '/docs/')
    assert.equal(result.findings, 1)
    const [finding] = result.runs[0].findings
    assert.equal(finding.reason, 'html-asset')
    assert.equal(new URL(finding.url).pathname, '/docs/chunk.js')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
test('nested index, module-relative fetch, external skip, and absent page', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mountproof-'))
  try {
    await mkdir(path.join(dir, 'guide'))
    await writeFile(path.join(dir, 'guide', 'index.html'),
      '<script type="module" src="./app.js"></script><img src="https://external.invalid/ignore.png">')
    await writeFile(path.join(dir, 'guide', 'app.js'), "fetch('./absent.json?lang=en')")
    const result = report(1, dir, '--base', '/docs/', '--page', 'guide', '--page', 'missing.html')
    const [nested, absent] = result.runs
    assert.equal(nested.skippedExternal, 1)
    assert.equal(nested.findings.length, 1)
    assert.equal(nested.findings[0].page, '/docs/guide/')
    const resolved = new URL(nested.findings[0].url)
    assert.equal(resolved.pathname + resolved.search, '/docs/guide/absent.json?lang=en')
    assert.equal(absent.findings[0].status, 404)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
