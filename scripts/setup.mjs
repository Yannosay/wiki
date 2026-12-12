import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { cache, mediawiki, mediawikiSha256, mediawikiVersion } from './config.mjs'

if (existsSync(join(mediawiki, 'index.php'))) {
  console.log('MediaWiki is already installed in .cache/mediawiki')
  process.exit(0)
}

mkdirSync(mediawiki, { recursive: true })
const branch = mediawikiVersion.split('.').slice(0, 2).join('.')
const name = `mediawiki-${mediawikiVersion}.tar.gz`
const response = await fetch(`https://releases.wikimedia.org/mediawiki/${branch}/${name}`)
if (!response.ok) throw new Error(`Download failed with status ${response.status}`)
const archive = join(cache, name)
writeFileSync(archive, Buffer.from(await response.arrayBuffer()))

const digest = createHash('sha256').update(readFileSync(archive)).digest('hex')
if (digest !== mediawikiSha256) {
  rmSync(archive)
  throw new Error(`Checksum mismatch for ${name}`)
}

execFileSync('tar', ['-xzf', name, '-C', 'mediawiki', '--strip-components=1'], { cwd: cache, stdio: 'inherit' })
rmSync(archive)
console.log(`MediaWiki ${mediawikiVersion} is ready`)
