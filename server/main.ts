import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createApp } from './http.ts'
import { Store } from './store.ts'

const root = join(import.meta.dirname, '..')
const dist = join(root, 'dist')
if (!existsSync(join(dist, 'index.html'))) {
  console.error('Нет сборки интерфейса. Запустите npm run demo.')
  process.exit(1)
}

const port = Number(process.env.PORT ?? 4173)
const memory = process.env.DEMO_MEMORY === '1'
if (!memory) mkdirSync(join(root, '.data'), { recursive: true })
const store = new Store(memory ? ':memory:' : join(root, '.data', 'demo.sqlite'))
const app = createApp(store, dist)
app.on('close', () => store.close())
app.listen(port, '127.0.0.1', () => {
  console.log('Эмулятор MAX · http://127.0.0.1:' + port)
})
