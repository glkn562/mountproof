import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { lookup } from 'mrmime'
import { locate } from './mount.js'

export async function preview(root, files, base, spa) {
  let origin
  let error
  const server = createServer(async (req, res) => {
    try {
      if (req.headers.host !== new URL(origin).host || !req.url.startsWith('/')) {
        res.writeHead(400).end()
        return
      }
      const url = new URL(origin + req.url)
      const match = ['GET', 'HEAD'].includes(req.method)
        ? locate(files, base, url, spa) : { kind: 'unsupported-method', status: 405 }
      const mime = match.key ? lookup(match.key) ?? 'application/octet-stream' : 'text/plain'
      const body = match.key ? await readFile(path.join(root, match.key)) : Buffer.from(match.kind)
      const headers = { 'content-type': mime, 'cache-control': 'no-store', 'x-mountproof-match': match.kind }
      if (match.location) headers.location = origin + match.location
      if (/^\s*(?:<!doctype\s+html\b|<html\b)/i.test(body.toString('utf8', 0, 256))) headers['x-mountproof-html'] = '1'
      res.writeHead(match.status, headers).end(req.method === 'HEAD' ? undefined : body)
    } catch (err) {
      error ??= err
      res.writeHead(500).end()
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  origin = 'http://127.0.0.1:' + server.address().port
  return {
    origin,
    get error() { return error },
    async close() {
      const done = new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()))
      server.closeAllConnections()
      await done
    },
  }
}
