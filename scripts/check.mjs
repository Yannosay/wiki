import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { dist, origin } from './config.mjs'
import { assetName, contentPages } from './paths.mjs'
import worker from '../worker/index.js'

const problems = new Set()
const dynamic = new Set(['Special:Search', 'Special:Random'])
const maximumAssetSize = 25 * 1024 * 1024
const internal = [/BEGIN [A-Z ]*PRIVATE KEY/, /[A-Z]:\\Users\\/i, /zzqplaceholder/]

function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? files(path) : [path]
  })
}

function decode(text) {
  return text.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

const all = files(dist)
const pages = new Map()
for (const file of all.filter((path) => path.endsWith('.html'))) {
  const html = readFileSync(file, 'utf8')
  pages.set(relative(dist, file).replaceAll('\\', '/'), { html, anchors: new Set([...html.matchAll(/\sid=(?:"([^"]*)"|'([^']*)')/g)].map((match) => decode(match[1] ?? match[2]))) })
}

function checkAddress(from, address) {
  const url = new URL(address, `${origin}/${from.replace(/\.html$/, '')}`)
  if (url.origin !== origin || ['/index.php', '/load.php'].includes(url.pathname)) return
  const path = decodeURIComponent(url.pathname)
  if (!path.startsWith('/wiki/')) {
    if (path !== '/' && !existsSync(join(dist, path))) problems.add(`${from}: missing file ${path}`)
    return
  }
  const key = path.slice(6).replace(/ /g, '_')
  if (dynamic.has(key)) return
  const target = pages.get(`wiki/${assetName(key)}.html`)
  if (!target) problems.add(`${from}: missing page ${key}`)
  else if (url.hash.length > 1 && !target.anchors.has(decodeURIComponent(url.hash.slice(1)))) problems.add(`${from}: missing section ${key}${decodeURIComponent(url.hash)}`)
}

for (const [from, { html }] of pages) {
  const markup = html.replace(/<script\b[\s\S]*?<\/script>/g, '')
  for (const match of markup.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const address = decode(match[1])
    if (!/^(?:mailto:|data:|#)/.test(address)) checkAddress(from, address)
    else if (address.length > 1 && address.startsWith('#') && from.startsWith('wiki/') && !pages.get(from).anchors.has(decodeURIComponent(address.slice(1)))) problems.add(`${from}: missing section ${address}`)
  }
  for (const match of markup.matchAll(/\ssrcset="([^"]*)"/g)) for (const part of match[1].split(',')) checkAddress(from, decode(part.trim().split(/\s+/)[0]))
  if (!html.includes('skin-theme-clientpref-night')) problems.add(`${from}: the dark theme is not the default`)
  if (/class="error"|scribunto-error|Template loop detected|mw-ext-cite-error/.test(markup)) problems.add(`${from}: contains a rendering error`)
  if (/\{\{[A-Za-z#]/.test(markup.replace(/<meta\b[^>]*>|<(pre|code)\b[\s\S]*?<\/\1>/g, '')) && !from.startsWith('data/')) problems.add(`${from}: contains an unresolved template`)
}

for (const file of all) {
  const name = relative(dist, file).replaceAll('\\', '/')
  if (statSync(file).size > maximumAssetSize) problems.add(`${name}: too large to deploy`)
  if (!/\.(?:html|json|js|css|xml|txt|svg)$/.test(name)) continue
  const text = readFileSync(file, 'utf8')
  for (const pattern of internal) if (pattern.test(text)) problems.add(`${name}: contains ${pattern}`)
  if (/load\.php\?[^"')\s]*image=/.test(text)) problems.add(`${name}: refers to an icon that was not exported`)
  for (const match of name.startsWith('rl/') ? text.matchAll(/\/(?:rl\/icon-|resources\/|skins\/|extensions\/)[A-Za-z0-9_./\-@%]+\.(?:svg|png|gif|jpg|webp|cur|woff2?|ttf)/g) : []) {
    if (!existsSync(join(dist, decodeURIComponent(match[0])))) problems.add(`${name}: missing file ${match[0]}`)
  }
}

const exact = new Set(all.map((file) => `/${relative(dist, file).replaceAll('\\', '/')}`))
const env = {
  ASSETS: {
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname)
      const file = [path, `${path}.html`].find((candidate) => exact.has(candidate))
      return file ? new Response(readFileSync(join(dist, file))) : new Response(null, { status: 404 })
    }
  }
}

async function expect(path, status, test = () => true) {
  const response = await worker.fetch(new Request(origin + path), env)
  const body = await response.text()
  if (response.status !== status || !test(body, response.headers.get('Location'))) problems.add(`${path}: answered ${response.status} ${response.headers.get('Location') ?? ''}`)
}

for (const page of contentPages()) await expect(`/wiki/${encodeURIComponent(page.key)}`, 200)
await expect('/wiki/soreda', 301, (_, location) => location === '/wiki/SOREDA')
await expect('/wiki/Main%20Page', 301, (_, location) => location === '/wiki/Main_Page')
await expect('/wiki/No_such_page', 404)
await expect('/wiki/%E0%A4%A', 404)
await expect('/wiki/../../package.json', 404)
await expect('/wiki/Special:Random', 302, (_, location) => location.startsWith('/wiki/'))
await expect('/index.php?title=Special:Search&search=SOREDA', 302, (_, location) => location === '/wiki/SOREDA')
await expect('/index.php?title=Special:Search&search=teapot&fulltext=1', 200, (body) => body.includes('Secret pages'))
await expect('/index.php?title=Special:Search&fulltext=1&search=%3Cscript%3Ealert(1)%3C/script%3E', 200, (body) => !body.includes('<script>alert(1)'))
await expect('/index.php?title=Special:Search&fulltext=1&search=%24%26%7B%7BRESULTS%7D%7D', 200)
await expect('/index.php?title=//example.com', 302, (_, location) => location.startsWith('/wiki/'))
await expect('/rest.php/v1/search/title?q=pret&limit=3', 200, (body) => JSON.parse(body).pages.length === 3)
await expect('/rest.php/v1/search/title?q=&limit=x', 200, (body) => JSON.parse(body).pages.length === 0)
await expect('/load.php?modules=../../data/index', 200, (body) => body.includes('missing'))
await expect('/load.php', 400)

if (problems.size) {
  for (const problem of [...problems].sort()) console.error(problem)
  console.error(`${problems.size} problems`)
  process.exitCode = 1
} else {
  console.log(`Checked ${pages.size} pages and ${all.length} files, no problems`)
}
