import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { DomainError, Store } from './store.ts'
import { evidencePdf, packagePdf } from './pdf.ts'

const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

function json(res: ServerResponse, data: unknown, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}

async function parseAction(req: IncomingMessage): Promise<unknown> {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new DomainError(415, 'Ожидается запрос в формате JSON.')
  }
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > 16_384) throw new DomainError(413, 'Слишком большой запрос.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new DomainError(400, 'Не удалось прочитать запрос.')
  }
}

async function api(req: IncomingMessage, res: ServerResponse, path: string, store: Store) {
  const cookie = req.headers.cookie?.match(/(?:^|; *)zasluga=([a-f0-9-]{36})(?:;|$)/)?.[1]
  if (req.method === 'GET' && path === '/api/state') {
    const id = cookie ?? randomUUID()
    if (!cookie) {
      res.setHeader('Set-Cookie', 'zasluga=' + id + '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=604800')
    }
    return json(res, store.state(id))
  }

  const actor = req.headers['x-demo-actor']
  if (!cookie || typeof actor !== 'string' || !actor) {
    throw new DomainError(409, 'Обновите страницу для продолжения демо.')
  }
  if (req.method === 'POST' && path === '/api/actions') {
    return json(res, store.act(cookie, actor, await parseAction(req)))
  }
  const evidence = /^\/api\/evidence\/([^/]+)$/.exec(path)
  if (req.method === 'GET' && (path === '/api/package' || evidence)) {
    const portfolio = store.portfolio(cookie, actor, evidence?.[1])
    const file = evidence
      ? await evidencePdf(portfolio.student, portfolio.achievements[0])
      : await packagePdf(portfolio)
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Length': file.length,
      'Content-Disposition': evidence ? 'inline; filename="evidence.pdf"' : 'attachment; filename="pgas.pdf"',
    })
    return res.end(file)
  }
  json(res, { error: 'Действие недоступно.' }, 404)
}

export function createApp(store: Store, dist: string) {
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
    try {
      const path = (req.url ?? '/').split('?')[0]
      if (path.startsWith('/api/')) return await api(req, res, path, store)

      const file = path === '/' ? '/index.html' : path
      // Only built client assets are addressable. Source files and SQLite live outside dist.
      if (req.method === 'GET' && /^\/[\w./-]+$/.test(file) && !file.includes('..') && mime[extname(file)]) {
        const data = await readFile(join(dist, file))
        res.writeHead(200, { 'Content-Type': mime[extname(file)] })
        return res.end(data)
      }
      res.writeHead(404).end()
    } catch (error) {
      if (error instanceof DomainError) return json(res, { error: error.message }, error.status)
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return res.writeHead(404).end()
      console.error('Ошибка обработки запроса', error)
      json(res, { error: 'Не удалось выполнить действие. Повторите попытку.' }, 500)
    }
  })
}
