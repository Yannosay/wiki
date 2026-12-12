import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'

export const root = resolve(import.meta.dirname, '..')
export const cache = join(root, '.cache')
export const mediawiki = join(cache, 'mediawiki')
export const data = join(cache, 'data')
export const images = join(cache, 'images')
export const content = join(root, 'content')
export const dist = join(root, 'dist')
export const origin = 'https://wiki.yannosay.com'
export const mediawikiVersion = '1.43.13'
export const mediawikiSha256 = '510eb7eff58edb5f785818d2cff994bd8e0ea6a1df8c04e5848d6c1012323e38'

const localPhp = join(cache, 'php', 'php.exe')
export const php = existsSync(localPhp) ? localPhp : 'php'

const localPygmentize = join(cache, 'py', 'Scripts', 'pygmentize.exe')

export const environment = {
  ...process.env,
  WIKI_MEDIAWIKI_DIR: mediawiki,
  WIKI_DATA_DIR: data,
  WIKI_IMAGES_DIR: images,
  WIKI_SECRET_KEY: createHash('sha256').update(root).digest('hex'),
  WIKI_PYGMENTIZE: existsSync(localPygmentize) ? localPygmentize : ''
}

export const namespaces = {
  Main: { id: 0, prefix: '' },
  Project: { id: 4, prefix: 'Yannosay Wiki:' },
  File: { id: 6, prefix: 'File:' },
  MediaWiki: { id: 8, prefix: 'MediaWiki:' },
  Template: { id: 10, prefix: 'Template:' },
  Help: { id: 12, prefix: 'Help:' },
  Category: { id: 14, prefix: 'Category:' }
}
