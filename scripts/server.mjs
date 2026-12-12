import { spawn } from 'node:child_process'
import { request } from 'node:http'
import { join } from 'node:path'
import { environment, php, root } from './config.mjs'

export function startServers(count = 6, firstPort = 8790) {
  const children = []
  const ports = []
  for (let index = 0; index < count; index += 1) {
    const port = firstPort + index
    ports.push(port)
    children.push(spawn(php, ['-S', `127.0.0.1:${port}`, join(root, 'mediawiki', 'router.php')], { env: environment, stdio: 'ignore' }))
  }
  const queues = ports.map(() => Promise.resolve())
  let next = 0

  function send(port, path) {
    return new Promise((resolve, reject) => {
      const call = request({ host: '127.0.0.1', port, path, headers: { Host: 'wiki.yannosay.com', 'User-Agent': 'yannosay-wiki-export' } }, (response) => {
        const chunks = []
        response.on('data', (chunk) => chunks.push(chunk))
        response.on('end', () => resolve({ status: response.statusCode, type: response.headers['content-type'] ?? '', location: response.headers.location, body: Buffer.concat(chunks) }))
        response.on('error', reject)
      })
      call.on('error', reject)
      call.end()
    })
  }

  async function attempt(port, path) {
    for (let tries = 0; ; tries += 1) {
      try {
        return await send(port, path)
      } catch (error) {
        if (tries >= 20) throw error
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
    }
  }

  return {
    get(path) {
      const index = next
      next = (next + 1) % ports.length
      const result = queues[index].then(() => attempt(ports[index], path))
      queues[index] = result.catch(() => undefined)
      return result
    },
    stop() {
      for (const child of children) child.kill()
    }
  }
}
