import { readdir } from 'node:fs/promises'
import path from 'node:path'

export const origin = 'https://mountproof.test'

export function prefix(value) {
  if (!value.startsWith('/') || value.startsWith('//') || /[?#\\\s]/.test(value)) {
    throw new Error('A base must be a URL path such as / or /docs/. Encode spaces as %20.')
  }
  const parts = value.split('/').map(decodeURIComponent)
  if (parts.some(part => part === '.' || part === '..' || /[/\\\0]/.test(part))) {
    throw new Error('A base must contain plain path segments.')
  }
  return new URL(value.replace(/\/?$/, '/'), origin).pathname
}

export function entryUrl(base, page, host = origin) {
  if (/^(?:[a-z][\w+.-]*:|[/\\])/i.test(page)) {
    throw new Error('A page must be relative to the base, for example guides/intro/.')
  }
  const url = new URL(page, host + base)
  if (url.origin !== host || !url.pathname.startsWith(base)) {
    throw new Error('A page must stay under its deployment base.')
  }
  return url
}

// Exact-case keys also catch Linux-hosting mistakes when the CLI runs on Windows.
export async function indexBuild(root) {
  const files = new Set()
  async function visit(folder) {
    for (const item of await readdir(path.join(root, folder), { withFileTypes: true })) {
      const key = folder + item.name
      if (item.isDirectory()) await visit(key + '/')
      else if (item.isFile()) files.add(key)
    }
  }
  await visit('')
  if (!files.size) throw new Error('The build directory has no regular files.')
  return files
}

export function locate(files, base, url, spa) {
  if (base !== '/' && url.pathname === base.slice(0, -1)) {
    return { kind: 'redirect', status: 301, location: base + url.search }
  }
  if (!url.pathname.startsWith(base)) return { kind: 'off-prefix', status: 404 }
  let key
  try {
    key = url.pathname.slice(base.length).split('/').map(segment => {
      const part = decodeURIComponent(segment)
      if (/[/\\\0]/.test(part) || part === '..' || part === '.') throw new Error()
      return part
    }).join('/')
  } catch {
    return { kind: 'invalid-path', status: 400 }
  }
  if (key && files.has(key)) return { kind: 'file', status: 200, key }
  if (!key || key.endsWith('/')) {
    if (files.has(key + 'index.html')) return { kind: 'file', status: 200, key: key + 'index.html' }
  } else if (files.has(key + '/index.html')) {
    return { kind: 'redirect', status: 301, location: url.pathname + '/' + url.search }
  }
  if (spa && files.has('index.html')) return { kind: 'fallback', status: 200, key: 'index.html' }
  return { kind: 'missing', status: 404 }
}

export function problem(match, type, mime, htmlBody, pathname, accept) {
  if (match.status >= 400) return match.kind
  if (type === 'document' || match.kind === 'redirect') return
  if (match.kind === 'fallback') {
    if (['fetch', 'xhr'].includes(type) && /^text\/html(?:\s*[,;]|$)/i.test(accept)) return
    return 'html-fallback'
  }
  const mustBeAsset = ['script', 'stylesheet', 'image', 'font', 'media', 'manifest'].includes(type)
    || /\.(?:json|wasm|m?js|css)$/i.test(pathname) || accept.includes('application/json')
  if (mustBeAsset && (mime === 'text/html' || htmlBody)) return 'html-asset'
}
