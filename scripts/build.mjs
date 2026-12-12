import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cache, content, data, environment, images, mediawiki, namespaces, php, root } from './config.mjs'

const settings = join(mediawiki, 'LocalSettings.php')

function maintenance(script, ...args) {
  execFileSync(php, [join(mediawiki, 'maintenance', 'run.php'), script, ...args], {
    cwd: mediawiki,
    env: environment,
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 1 << 28
  })
}

function escapeXml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function lastChange(path) {
  try {
    const value = execFileSync('git', ['log', '-1', '--format=%cI', '--', path], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    if (value) return new Date(value)
  } catch {
    return new Date()
  }
  return new Date()
}

function pages() {
  const result = []
  for (const [folder, { id, prefix }] of Object.entries(namespaces)) {
    const directory = join(content, folder)
    if (!existsSync(directory)) continue
    for (const file of readdirSync(directory).filter((name) => name.endsWith('.wiki')).sort()) {
      const name = file.slice(0, -5).replace(/_/g, ' ')
      const text = readFileSync(join(directory, file), 'utf8').replace(/\r\n/g, '\n').trimEnd()
      const model = id === 8 && name.endsWith('.css') ? ['css', 'text/css'] : ['wikitext', 'text/x-wiki']
      const replacesExisting = id === 6 || name === 'Main Page'
      const date = replacesExisting ? new Date(Date.now() + 5000) : lastChange(`content/${folder}/${file}`)
      result.push({ title: prefix + name, id, text, model, date })
    }
  }
  return result
}

function dump(list) {
  const body = list.map((page) => `<page><title>${escapeXml(page.title)}</title><ns>${page.id}</ns><revision><timestamp>${page.date.toISOString().replace(/\.\d+Z$/, 'Z')}</timestamp><contributor><username>Yannosay</username></contributor><model>${page.model[0]}</model><format>${page.model[1]}</format><text xml:space="preserve">${escapeXml(page.text)}</text></revision></page>`)
  return `<mediawiki xmlns="http://www.mediawiki.org/xml/export-0.11/" version="0.11" xml:lang="en">${body.join('\n')}</mediawiki>`
}

for (const directory of [data, images]) {
  rmSync(directory, { recursive: true, force: true })
  mkdirSync(directory, { recursive: true })
}
rmSync(settings, { force: true })

console.log('Installing the database')
maintenance('install', '--dbtype', 'sqlite', '--dbname', 'yannosaywiki', '--dbpath', data, '--server', 'https://wiki.yannosay.com', '--scriptpath', '', '--pass', environment.WIKI_SECRET_KEY, '--confpath', data, 'Yannosay Wiki', 'Yannosay')
writeFileSync(settings, `<?php\nrequire ${JSON.stringify(join(root, 'mediawiki', 'LocalSettings.php').replace(/\\/g, '/'))};\n`)
mkdirSync(join(data, 'cache'), { recursive: true })
maintenance('rebuildLocalisationCache', '--lang', 'en')
maintenance('update', '--quick')

console.log('Importing files')
maintenance('importImages', '--user', 'Yannosay', '--comment', 'Imported from the wiki repository', join(content, 'files'))

const list = pages()
const xml = join(cache, 'pages.xml')
writeFileSync(xml, dump(list))
console.log(`Importing ${list.length} pages`)
maintenance('importDump', '--username-prefix', '', xml)
maintenance('refreshLinks')
maintenance('runJobs')
maintenance('initSiteStats', '--update')
console.log('The wiki database is ready')
