import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { dist, images, mediawiki, origin, root } from './config.mjs'
import { assetName, contentPages } from './paths.mjs'
import { startServers } from './server.mjs'

const placeholder = 'zzqplaceholder'
const server = startServers(8)
const written = new Map()
const copied = new Set()
const unresolved = new Map()

function write(path, body) {
  const target = join(dist, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, body)
}

function digest(body) {
  return createHash('sha256').update(body).digest('hex').slice(0, 16)
}

function decode(text) {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function plain(html) {
  return decode(html
    .replace(/<(script|style|figcaption)\b[\s\S]*?<\/\1>/g, ' ')
    .replace(/<sup[^>]*class="reference"[\s\S]*?<\/sup>/g, '')
    .replace(/<\/(p|li|td|th|h\d|dt|dd|div|tr)>|<br[^>]*>/g, ' ')
    .replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
}

async function fetchRequired(path, accepted = [200]) {
  const response = await server.get(path)
  if (!accepted.includes(response.status)) throw new Error(`${path} returned ${response.status} ${response.location ?? ''}\n${plain(response.body.toString('utf8')).slice(0, 600)}`)
  return response.body
}

function copyStatic(path) {
  if (copied.has(path)) return
  copied.add(path)
  const source = join(mediawiki, decodeURIComponent(path))
  if (existsSync(source)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true })
    cpSync(source, join(dist, path))
  }
}

async function localise(code) {
  let result = code
  const loads = new Set(result.match(/\/load\.php\?(?:[^"'()\s\\]|\\u0026)*image=(?:[^"'()\s\\]|\\u0026)*/g) ?? [])
  for (const url of loads) {
    if (!written.has(url)) {
      const body = await fetchRequired(url.replace(/&amp;|\\u0026/g, '&'))
      const path = `rl/icon-${digest(body)}.svg`
      write(path, body)
      written.set(url, `/${path}`)
    }
    result = result.split(url).join(written.get(url))
  }
  for (const match of result.matchAll(/\/(?:resources|skins|extensions)\/[A-Za-z0-9_./\-@%]+\.(?:svg|png|gif|jpg|webp|cur|woff2?|ttf)/g)) copyStatic(match[0])
  return result
}

async function bundle(url) {
  const request = url.replace(/&amp;/g, '&')
  if (!written.has(request)) {
    written.set(request, (async () => {
      const body = await localise((await fetchRequired(request)).toString('utf8'))
      const path = `rl/${digest(body)}${request.includes('only=styles') ? '.css' : '.js'}`
      write(path, body)
      return `/${path}`
    })())
  }
  return written.get(request)
}

function removeForm(html) {
  const start = html.indexOf("<div class='mw-htmlform-ooui-wrapper")
  if (start === -1) return html
  const end = html.indexOf('</form></div>', start)
  return html.slice(0, start) + html.slice(end + '</form></div>'.length)
}

const pages = contentPages()
const specials = [
  { key: 'Special:AllPages', path: '/wiki/Special:AllPages', form: true },
  { key: 'Special:Categories', path: '/wiki/Special:Categories?limit=500', form: true },
  { key: 'Special:ListFiles', path: '/wiki/Special:ListFiles?limit=500', form: true },
  { key: 'Special:Version', path: '/wiki/Special:Version' },
  ...pages.filter((page) => !page.redirect).map((page) => ({ key: `Special:WhatLinksHere/${page.key}`, path: `/wiki/Special:WhatLinksHere/${encodeURIComponent(page.key)}?limit=500`, form: true }))
]
const dynamic = ['Special:Search', 'Special:Random']
const known = new Set([...pages.map((page) => page.key), ...specials.map((page) => page.key), ...dynamic])

function cleanLinks(html, from) {
  return html
    .replace(/ ?<span class="mw-usertoollinks[^"]*">[\s\S]*?<\/a>\)?(?:<\/span>)+\)?/g, '')
    .replace(/<a\b([^>]*?)href="(\/(?:wiki\/|index\.php)[^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (whole, before, href, after, label) => {
      const address = decode(href)
      if (address.startsWith('/wiki/')) {
        const key = decodeURIComponent(address.slice(6).split(/[?#]/)[0])
        if (known.has(key)) return address.includes('?') ? `<a${before}href="/wiki/${escapeHtml(address.slice(6).replace(/\?[^#]*/, ''))}"${after}>${label}</a>` : whole
      }
      if (address.startsWith('/index.php?title=Special:Search')) return whole
      const list = unresolved.get(address) ?? []
      list.push(from)
      unresolved.set(address, list)
      return label
    })
}

async function transform(html, page) {
  let result = html
    .replace(/<link rel="EditURI"[^>]*>\n?/g, '')
    .replace(/<link rel="alternate" type="application\/atom\+xml"[^>]*>\n?/g, '')
    .replace(/<link rel="search"[^>]*>/, '<link rel="search" type="application/opensearchdescription+xml" href="/opensearch.xml" title="Yannosay Wiki">')
    .replace(/<link rel="canonical"[^>]*>\n?/g, '')
    .replace(/<!--\s*\nNewPP limit report[\s\S]*?-->\s*/g, '')
    .replace(/<!--\s*\nTransclusion expansion[\s\S]*?-->\s*/g, '')
    .replace(/<script>\(RLQ=window\.RLQ\|\|\[\]\)\.push\(function\(\)\{mw\.config\.set\(\{"wgBackendResponseTime"[\s\S]*?<\/script>\s*/g, '')
    .replace(/"wgRequestId":"[^"]*"/, '"wgRequestId":""')
    .replace(/(<div class="printfooter"[^>]*>)[\s\S]*?<\/div>/, `$1Retrieved from "<a dir="ltr" href="${origin}/wiki/${encodeURI(page.key)}">${origin}/wiki/${escapeHtml(page.key)}</a>"</div>`)
  if (page.form) {
    result = removeForm(result)
      .replace(/<span class="mw-whatlinkshere-tools">[\s\S]*?<\/span>/g, '')
      .replace(/View \((?:(?!<\/div>|<ul)[\s\S])*?<span class="mw-numlink">\d+<\/span>\)/g, '')
  }
  if (page.key === 'Special:Version') {
    result = result
      .replace(`href="${origin}/COPYING"`, 'href="https://www.gnu.org/licenses/old-licenses/gpl-2.0.html"')
      .replace(/<a class="external text" href="https:\/\/wiki\.yannosay\.com\/[^"]*">([^<]*)<\/a>/g, '$1')
  }
  result = cleanLinks(result, page.key)

  for (const url of new Set(result.match(/\/load\.php\?[^"]+/g) ?? [])) {
    result = result.split(url).join(await bundle(url))
  }
  result = await localise(result)

  const canonical = `${origin}/wiki/${encodeURI((page.redirect ?? page.key).split('#')[0])}`
  const title = decode(result.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? page.key)
  const head = [
    `<link rel="canonical" href="${escapeHtml(canonical)}">`,
    '<link rel="icon" href="/static/wiki-icon.svg" type="image/svg+xml">',
    `<meta property="og:site_name" content="Yannosay Wiki">`,
    `<meta property="og:type" content="${page.namespace === 0 ? 'article' : 'website'}">`,
    `<meta property="og:title" content="${escapeHtml(title.replace(/ - Yannosay Wiki$/, ''))}">`,
    `<meta property="og:url" content="${escapeHtml(canonical)}">`,
    `<meta property="og:image" content="${origin}${page.image ?? '/static/preview.png'}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    '<meta name="theme-color" content="#0a0a0b">'
  ]
  if (page.description) head.push(`<meta name="description" content="${escapeHtml(page.description)}">`, `<meta property="og:description" content="${escapeHtml(page.description)}">`)
  return result.replace('</head>', `${head.join('\n')}\n</head>`)
}

function describe(html) {
  const start = html.indexOf('mw-parser-output')
  const body = start === -1 ? '' : html.slice(html.indexOf('>', start) + 1, html.indexOf('<div class="printfooter"'))
  const withoutBoxes = body.replace(/<h2 id="filehistory">[\s\S]*$|<div class="mw-category-generated"[\s\S]*$/, ' ').replace(/<table class="(?:infobox|navbox)[\s\S]*?<\/table>/g, ' ').replace(/<div class="hatnote">[\s\S]*?<\/div>/g, ' ')
  const paragraph = [...withoutBoxes.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((match) => plain(match[1])).find((text) => text.length > 40) ?? ''
  const image = body.match(/<table class="infobox[\s\S]*?<img [^>]*?src="([^"]+)"/)?.[1] ?? body.match(/<img [^>]*?src="([^"]+)"/)?.[1] ?? null
  let description = paragraph
  if (description.length > 200) description = `${description.slice(0, 200).replace(/\s+\S*$/, '')}…`
  return { description, image, text: plain(withoutBoxes.replace(/<div class="mw-references-wrap[\s\S]*$/, ' ')) }
}

rmSync(dist, { recursive: true, force: true })
mkdirSync(dist, { recursive: true })
cpSync(join(root, 'static'), dist, { recursive: true })

try {
  for (const path of ['/wiki/Main_Page', '/wiki/Special:Version', '/wiki/File:Yannosay_logo.png']) await fetchRequired(path)
  const index = []
  const lower = new Set()
  await Promise.all(pages.map(async (page) => {
    const file = assetName(page.key)
    if (lower.has(file.toLowerCase())) throw new Error(`Two pages differ only in case: ${page.key}`)
    lower.add(file.toLowerCase())
    const html = (await fetchRequired(`/wiki/${encodeURIComponent(page.key)}`)).toString('utf8')
    const details = describe(html)
    page.description = page.key === 'Main_Page' ? 'The wiki about Yannosay Productions: SOREDA, Sinth, Pretupid, Minist, Harmony and every hidden corner of yannosay.com.' : details.description
    const full = details.image?.match(/^\/images\/thumb\/(.+)\/[^/]+$/)?.[1]
    const source = full ? `/images/${full}` : details.image
    page.image = source && /\.(png|jpg|webp)$/.test(source) && page.key !== 'Main_Page' ? source : null
    write(`wiki/${file}.html`, await transform(html, page))
    const display = decode(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, '') ?? page.key.replace(/_/g, ' '))
    if (page.namespace !== 10) {
      index.push(page.redirect
        ? { key: page.key, title: page.key.replace(/_/g, ' '), namespace: page.namespace, redirect: page.redirect }
        : { key: page.key, title: display, namespace: page.namespace, description: page.description, image: details.image, text: page.key === 'Main_Page' ? '' : details.text })
    }
  }))

  await Promise.all(specials.map(async (page) => {
    const html = (await fetchRequired(page.path, page.form ? [200, 404] : [200])).toString('utf8')
    write(`wiki/${assetName(page.key)}.html`, await transform(html, page))
  }))

  const search = (await fetchRequired(`/index.php?title=Special:Search&search=${placeholder}&fulltext=1`)).toString('utf8')
  const start = search.indexOf('<div class="searchresults">')
  const end = search.indexOf('<div class="printfooter"')
  const template = (await transform(`${search.slice(0, start)}<div class="searchresults">{{RESULTS}}</div></div>${search.slice(end)}`, { key: 'Special:Search' }))
    .replace(/<script>[\s\S]*?<\/script>/g, (script) => script.split(placeholder).join(''))
    .replace(/data-ooui='[^']*'/g, (attribute) => attribute.split(placeholder).join(''))
    .replace(/<div class="mw-search-profile-tabs">[\s\S]*?(?=<\/form>)/, '')
    .split(placeholder).join('{{QUERY}}')
  write('data/search-template.html', template)

  index.sort((a, b) => a.key.localeCompare(b.key, 'en'))
  write('data/index.json', JSON.stringify(index))

  const startup = (await fetchRequired('/load.php?lang=en&modules=startup&only=scripts&raw=1&skin=vector-2022')).toString('utf8')
  const registry = startup.slice(startup.indexOf('mw.loader.register(['))
  const modules = [...registry.matchAll(/\["([A-Za-z0-9_.\-/]+)","[a-z0-9!]*"/g)].map((match) => match[1])
  if (modules.length < 100) throw new Error(`Only ${modules.length} script modules were found`)
  await Promise.all(modules.map(async (name) => {
    const body = (await fetchRequired(`/load.php?lang=en&modules=${encodeURIComponent(name)}&skin=vector-2022`)).toString('utf8')
    write(`rl/modules/${assetName(name)}.js`, await localise(body))
  }))

  const missing = (await readFileSync(join(dist, 'wiki', `${assetName('Yannosay_Wiki:Page_not_found')}.html`), 'utf8'))
  write('404.html', missing.replace('</head>', '<meta name="robots" content="noindex">\n</head>'))

  cpSync(images, join(dist, 'images'), { recursive: true, filter: (source) => !/[\\/](?:lockdir|temp|deleted|archive)(?:[\\/]|$)/.test(source) })

  const listed = pages.filter((page) => !page.redirect && [0, 4, 12, 14].includes(page.namespace) && page.key !== 'Yannosay_Wiki:Page_not_found')
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${listed.map((page) => `<url><loc>${escapeHtml(`${origin}/wiki/${encodeURI(page.key)}`)}</loc></url>`).join('\n')}\n</urlset>\n`)

  console.log(`Exported ${pages.length} pages, ${specials.length} special pages and ${modules.length} script modules`)
  const broken = [...unresolved].filter(([address]) => /redlink=1/.test(address) && !/title=User/.test(address))
  for (const [address, from] of unresolved) if (!/User|redirect=no|Contributions|Special:WhatLinksHere/.test(address)) console.log(`Unlinked ${address} on ${from.length} pages, first ${from[0]}`)
  if (broken.length) throw new Error(`${broken.length} links point to pages that do not exist`)
} finally {
  server.stop()
}
