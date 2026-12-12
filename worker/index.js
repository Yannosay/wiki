import { assetName } from './names.js'
import { unpackModules } from './loader.js'
import { escapeHtml, exactMatch, normalise, pageAddress, prepare, renderResults, searchText, searchTitles, titleResponse } from './search.js'

const contentPolicy = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://cloudflareinsights.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': contentPolicy
}

const noStore = 'no-store'
const maximumModules = 300
const maximumQuery = 200

async function asset(env, path) {
  return env.ASSETS.fetch(new Request(`https://assets.local${path}`))
}

async function entries(env) {
  const response = await asset(env, '/data/index.json')
  if (!response.ok) throw new Error('The search index is missing')
  return prepare(await response.json())
}

function reply(body, status, type, cache) {
  return new Response(body, { status, headers: { ...securityHeaders, 'Content-Type': type, 'Cache-Control': cache } })
}

function redirect(location, status = 302) {
  return new Response(null, { status, headers: { ...securityHeaders, Location: location, 'Cache-Control': noStore } })
}

async function notFound(env) {
  const response = await asset(env, '/404')
  return reply(response.body, 404, 'text/html; charset=utf-8', noStore)
}

async function loadModules(url, env) {
  const names = unpackModules(url.searchParams.get('modules') ?? '')
  if (!names.length || names.length > maximumModules) return reply('', 400, 'text/javascript; charset=utf-8', noStore)
  let complete = true
  const bodies = await Promise.all(names.map(async (name) => {
    if (/^[A-Za-z0-9_.\-/]+$/.test(name) && !name.includes('..')) {
      const response = await asset(env, `/rl/modules/${assetName(name)}.js`)
      if (response.ok) return response.text()
    }
    complete = false
    return `mw.loader.state(${JSON.stringify({ [name]: 'missing' })});`
  }))
  const cache = complete && url.searchParams.has('version') ? 'public, max-age=2592000, immutable' : noStore
  return reply(bodies.join('\n'), 200, 'text/javascript; charset=utf-8', cache)
}

async function searchPage(url, env) {
  const query = (url.searchParams.get('search') ?? '').slice(0, maximumQuery)
  const list = await entries(env)
  if (query && !url.searchParams.has('fulltext')) {
    const match = exactMatch(list, query)
    if (match) return redirect(pageAddress(match.key))
  }
  const response = await asset(env, '/data/search-template')
  const template = await response.text()
  const results = renderResults(searchText(list, query), query)
  const html = template.replace(/\{\{(QUERY|RESULTS)\}\}/g, (_, name) => (name === 'QUERY' ? escapeHtml(query) : results))
  return reply(html, 200, 'text/html; charset=utf-8', noStore)
}

async function titleSearch(url, env) {
  const query = (url.searchParams.get('q') ?? '').slice(0, maximumQuery)
  const limit = Math.min(Math.max(Number.parseInt(url.searchParams.get('limit') ?? '10', 10) || 10, 1), 50)
  return reply(JSON.stringify(titleResponse(searchTitles(await entries(env), query, limit))), 200, 'application/json; charset=utf-8', 'public, max-age=300')
}

async function randomPage(env) {
  const list = (await entries(env)).filter((entry) => entry.namespace === 0 && !entry.redirect && entry.key !== 'Main_Page')
  return redirect(pageAddress(list[Math.floor(Math.random() * list.length)].key))
}

async function article(key, url, env) {
  const title = key.replace(/ /g, '_').replace(/^_+|_+$/g, '')
  if (!title) return redirect('/wiki/Main_Page')
  if (title === 'Special:Search') return searchPage(url, env)
  if (title === 'Special:Random') return randomPage(env)
  const response = await asset(env, `/wiki/${encodeURI(assetName(title))}`)
  if (response.ok) {
    if (title !== key) return redirect(pageAddress(title), 301)
    const result = new Response(response.body, response)
    for (const [name, value] of Object.entries(securityHeaders)) result.headers.set(name, value)
    return result
  }
  const wanted = normalise(title)
  const match = (await entries(env)).find((entry) => normalise(entry.key) === wanted)
  return match && match.key !== title ? redirect(pageAddress(match.key), 301) : notFound(env)
}

export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return reply('Method not allowed', 405, 'text/plain; charset=utf-8', noStore)
    const url = new URL(request.url)
    let path
    try {
      path = decodeURIComponent(url.pathname)
    } catch {
      return notFound(env)
    }
    if (path === '/load.php') return loadModules(url, env)
    if (path === '/rest.php/v1/search/title') return titleSearch(url, env)
    if (path === '/index.php') {
      const title = url.searchParams.get('title')
      if (title === 'Special:Search' || url.searchParams.has('search')) return searchPage(url, env)
      return redirect(title ? pageAddress(title.replace(/ /g, '_')) : '/wiki/Main_Page')
    }
    if (path.startsWith('/wiki/')) return article(path.slice(6), url, env)
    return notFound(env)
  }
}
