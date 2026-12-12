import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { content, namespaces } from './config.mjs'

export { assetName } from '../worker/names.js'

export function contentPages() {
  const result = []
  for (const [folder, { id, prefix }] of Object.entries(namespaces)) {
    if (folder === 'MediaWiki') continue
    const directory = join(content, folder)
    if (!existsSync(directory)) continue
    for (const file of readdirSync(directory).filter((name) => name.endsWith('.wiki')).sort()) {
      const key = prefix.replace(/ /g, '_') + file.slice(0, -5)
      const source = readFileSync(join(directory, file), 'utf8')
      const redirect = source.match(/^#REDIRECT \[\[([^\]]+)\]\]/i)?.[1].replace(/ /g, '_') ?? null
      result.push({ key, namespace: id, redirect })
    }
  }
  return result
}
