import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test, type TestContext } from 'node:test'
import { createApp } from '../server/http.ts'
import { Store } from '../server/store.ts'

async function start(t: TestContext) {
  const store = new Store(':memory:')
  const app = createApp(store, 'dist')
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  t.after(() => {
    app.close()
    store.close()
  })
  const address = app.address()
  assert.ok(address && typeof address !== 'string')
  return 'http://127.0.0.1:' + address.port + '/api/'
}

test('Два браузера разделены, а регистрация и пакет сохраняются между запросами', async t => {
  const base = await start(t)
  const open = async () => {
    const response = await fetch(base + 'state')
    const cookie = response.headers.get('set-cookie')!
    assert.match(cookie, /HttpOnly; SameSite=Strict/)
    const { actor } = await response.json()
    const headers = { cookie: cookie.split(';')[0], 'x-demo-actor': actor, 'content-type': 'application/json' }
    return {
      get: (path: string) => fetch(base + path, { headers }),
      async act(action: object, status = 200) {
        const response = await fetch(base + 'actions', { method: 'POST', headers, body: JSON.stringify(action) })
        assert.equal(response.status, status)
        const state = await response.json()
        if (response.ok) headers['x-demo-actor'] = state.actor
        return state
      },
    }
  }

  const a = await open()
  const b = await open()
  await a.act({ type: 'register', eventId: 'premiere' })
  assert.equal((await a.get('package')).status, 409)
  await a.act({ type: 'switch', actor: 'organizer' })
  const confirm = { type: 'confirm', eventId: 'premiere', participants: [{ studentId: 'mira', role: 'Ведущий' }] }
  await a.act(confirm, 400)
  await a.act({ ...confirm, evidence: 'sample' })
  await a.act({ type: 'switch', actor: 'mira' })
  const state = await (await a.get('state')).json()
  const record = state.registrations[0].achievement
  assert.equal(record.role, 'Ведущий')
  assert.deepEqual((await (await b.get('state')).json()).registrations, [])

  for (const [path, part] of [['package', 'attachment'], ['evidence/' + record.id, 'inline']]) {
    const pdf = await a.get(path)
    assert.equal(pdf.status, 200)
    assert.equal(pdf.headers.get('content-type'), 'application/pdf')
    assert.ok(pdf.headers.get('content-disposition')?.startsWith(part))
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-')
    assert.equal((await b.get(path)).status, part === 'inline' ? 404 : 409)
  }
  await a.act({ type: 'reset' })
  assert.equal((await a.get('package')).status, 409)
})

test('API сообщает о некорректном формате запроса', async t => {
  const base = await start(t)
  const state = await fetch(base + 'state')
  const cookie = state.headers.get('set-cookie')!.split(';')[0]
  const headers = { cookie, 'x-demo-actor': 'mira', 'content-type': 'application/json' }
  const action = (body: string, type = 'application/json') => fetch(base + 'actions', {
    method: 'POST', headers: { ...headers, 'content-type': type }, body,
  })
  assert.equal((await action('{')).status, 400)
  assert.equal((await action('{}', 'text/plain')).status, 415)
  assert.equal((await action(' '.repeat(17_000))).status, 413)
})
