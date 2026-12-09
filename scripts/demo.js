import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const cases = [
  ['1. Compare the same build at two prefixes', ['examples/root-built', '--base', '/', '--base', '/docs/'], 1],
  ['2. Change the script URL from /assets/app.js to ./assets/app.js', ['examples/portable', '--base', '/', '--base', '/docs/'], 0],
  ['3. Catch an HTTP 200 that hides a missing JSON file', ['examples/spa', '--base', '/docs/', '--spa', '--page', 'shelf'], 1],
]
for (const [label, args, expected] of cases) {
  console.log(`\n${label}\n$ node bin/mountproof.js ${args.join(' ')}`)
  const result = spawnSync(process.execPath, ['bin/mountproof.js', ...args], { cwd: root, stdio: 'inherit' })
  if (result.error || result.status !== expected) process.exit(2)
}
