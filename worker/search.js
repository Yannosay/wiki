const namespaceNames = { 4: 'Yannosay Wiki', 6: 'File', 12: 'Help', 14: 'Category' }

export function normalise(text) {
  return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[_\s]+/g, ' ').trim()
}

export function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export function pageAddress(key) {
  return `/wiki/${encodeURI(key).replace(/\?/g, '%3F').replace(/'/g, '%27')}`
}

export function prepare(entries) {
  const byKey = new Map(entries.map((entry) => [entry.key, entry]))
  return entries.map((entry) => {
    const target = entry.redirect ? byKey.get(entry.redirect.split('#')[0]) : entry
    return { ...entry, target: target ?? entry, name: normalise(entry.title), body: normalise(entry.text ?? '') }
  })
}

function titleScore(name, query, words) {
  if (name === query) return 100
  if (name.startsWith(query)) return 70
  if (name.split(/[ :.-]/).some((part) => part.startsWith(query))) return 50
  if (name.includes(query)) return 35
  if (words.length > 1 && words.every((word) => name.includes(word))) return 30
  return 0
}

function weight(entry) {
  return entry.namespace === 0 ? 0 : -15
}

export function searchTitles(entries, text, limit) {
  const query = normalise(text)
  if (!query) return []
  const words = query.split(' ')
  const best = new Map()
  for (const entry of entries) {
    const score = titleScore(entry.name, query, words)
    if (!score) continue
    const total = score + weight(entry) - (entry.redirect ? 5 : 0) - Math.min(entry.name.length / 20, 4)
    const key = entry.target.key
    if (!best.has(key) || best.get(key).score < total) best.set(key, { score: total, entry })
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name)).slice(0, limit).map((item) => item.entry)
}

export function searchText(entries, text, limit = 50) {
  const query = normalise(text)
  if (!query) return []
  const words = [...new Set(query.split(' '))]
  const best = new Map()
  for (const entry of entries) {
    let score = titleScore(entry.name, query, words) * 3
    if (entry.body && words.every((word) => entry.body.includes(word) || entry.name.includes(word))) {
      for (const word of words) score += Math.min(entry.body.split(word).length - 1, 12)
      if (words.length > 1 && entry.body.includes(query)) score += 25
    }
    if (score <= 0) continue
    score += weight(entry)
    const key = entry.target.key
    if (!best.has(key) || best.get(key).score < score) best.set(key, { score, entry: entry.target })
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.entry.name?.localeCompare(b.entry.name ?? '') || 0).slice(0, limit).map((item) => item.entry)
}

export function exactMatch(entries, text) {
  const query = normalise(text)
  return entries.find((entry) => entry.name === query || normalise(entry.key) === query) ?? null
}

function snippet(entry, words) {
  const text = entry.text ?? ''
  const lower = text.toLowerCase()
  const positions = words.map((word) => lower.indexOf(word)).filter((position) => position >= 0)
  const first = positions.length ? Math.min(...positions) : 0
  let start = Math.max(0, first - 80)
  if (start > 0) start = lower.indexOf(' ', start) + 1
  const cut = text.slice(start, start + 240)
  const pattern = words.filter(Boolean).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const parts = pattern ? cut.split(new RegExp(`(${pattern})`, 'gi')) : [cut]
  const marked = parts.map((part, index) => (index % 2 ? `<span class="searchmatch">${escapeHtml(part)}</span>` : escapeHtml(part))).join('')
  return `${start > 0 ? '… ' : ''}${marked}${start + 240 < text.length ? ' …' : ''}`
}

export function renderResults(results, text) {
  const query = normalise(text)
  if (!query) return ''
  if (!results.length) return `<div class="mw-search-results-info"><p class="mw-search-nonefound">There were no results matching the query.</p></div>`
  const words = query.split(' ')
  const items = results.map((entry) => `<li class="mw-search-result mw-search-result-ns-${entry.namespace}"><div class="mw-search-result-heading"><a href="${escapeHtml(pageAddress(entry.key))}" title="${escapeHtml(entry.title)}">${escapeHtml(entry.title)}</a></div><div class="searchresult">${snippet(entry, words)}</div></li>`)
  return `<div class="results-info"><strong>${results.length}</strong> ${results.length === 1 ? 'result' : 'results'}</div><div class="mw-search-results-container"><ul class="mw-search-results">${items.join('')}</ul></div>`
}

export function titleResponse(results) {
  return {
    pages: results.map((entry, index) => ({
      id: index + 1,
      key: entry.target.key,
      title: entry.target.title,
      excerpt: entry.target.title,
      matched_title: entry.redirect ? entry.title : null,
      description: entry.target.namespace === 0 ? entry.target.description || null : namespaceNames[entry.target.namespace] ?? null,
      thumbnail: entry.target.image ? { mimetype: null, width: 60, height: 60, duration: null, url: entry.target.image } : null
    }))
  }
}
