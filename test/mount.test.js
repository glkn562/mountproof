import test from 'node:test'
import assert from 'node:assert/strict'
import { entryUrl, locate, origin, prefix, problem } from '../src/mount.js'

const files = new Set(['index.html', 'Guide/index.html', 'assets/a b.js'])
const find = (url, spa = false) => locate(files, '/docs/', new URL(url, origin), spa)

test('normalizes base and constrains entries to that base', () => {
  assert.equal(prefix('/docs'), '/docs/')
  assert.equal(entryUrl('/docs/', 'guide/?tab=1#intro').href, origin + '/docs/guide/?tab=1#intro')
  for (const base of ['//remote.test', '/a/../b', '/%2f', '/docs?x']) assert.throws(() => prefix(base))
  for (const page of ['https://remote.test', '//remote.test', '../a', '/else']) assert.throws(() => entryUrl('/docs/', page))
})
test('maps decoded filenames, ignores query and fragment, preserves case', () => {
  assert.equal(find('/docs/assets/a%20b.js?v=2#s').key, 'assets/a b.js')
  assert.equal(find('/docs/guide/').status, 404)
  assert.equal(find('/docs/Guide/').key, 'Guide/index.html')
  assert.equal(find('/docs/Guide?q=1').location, '/docs/Guide/?q=1')
})
test('never serves a fallback outside the prefix or for malformed paths', () => {
  assert.equal(find('/docs-two/a', true).kind, 'off-prefix')
  for (const url of ['/docs/a%2fb', '/docs/%zz', '/docs/a%5cb']) assert.equal(find(url, true).status, 400)
})
test('separates real HTML, intentional HTML requests, and HTML served as an asset', () => {
  const html = true
  const regular = { kind: 'file', status: 200 }
  const fallback = { kind: 'fallback', status: 200 }
  assert.equal(problem(regular, 'fetch', 'text/html', html, '/tip.html', '*/*'), undefined)
  assert.equal(problem(fallback, 'document', 'text/html', html, '/settings', ''), undefined)
  assert.equal(problem(fallback, 'fetch', 'text/html', html, '/settings', 'text/html'), undefined)
  assert.equal(problem(fallback, 'fetch', 'text/html', html, '/data.json', '*/*'), 'html-fallback')
  assert.equal(problem(regular, 'script', 'text/javascript', html, '/app.js', ''), 'html-asset')
})
