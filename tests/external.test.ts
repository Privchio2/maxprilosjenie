import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { packagePdf } from '../server/pdf.ts'
import { DomainError, Store } from '../server/store.ts'
import { returnedByCommission } from '../shared/external.ts'

// Две вымышленные одноцветные миниатюры JPEG 4 × 4.
const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/wAALCAAEAAQBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AD//Z'
const replacement = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/wAALCAAEAAQBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AZb//2Q=='
const draft = { title: 'Первая лига', date: '2026-11-02', category: 'Спортивная' }
const send = {
  type: 'submitExternal', draft, photo, documentType: 'Диплом', level: 'Городской',
  role: 'Капитан', organizer: 'Секция «Ветер»', result: 'Первое место',
}
const view = (id: string) => ({ type: 'viewExternal', id })
const accept = (id: string) => ({ type: 'reviewExternal', id, decision: 'approved', comment: '' })
const fail = (status: number) => (error: unknown) => error instanceof DomainError && error.status === status

function setup(t: TestContext) {
  const db = new Store(':memory:')
  t.after(() => db.close())
  let actor = db.state('a').actor
  const act = (action: unknown) => {
    const state = db.act('a', actor, action)
    actor = state.actor
    return state
  }
  const as = (actor: string) => act({ type: 'switch', actor })
  act({ type: 'draft', draft })
  return { db, act, as }
}

test('Документ виден только владельцу и проверяющему, решение требует просмотра', t => {
  const { db, act, as } = setup(t)
  for (const invalid of [{ role: '' }, { level: 0 }, { documentType: 'Файл' }, { photo: null }, { photo: 'bad' }]) {
    assert.throws(() => act({ ...send, ...invalid }), fail(400))
  }
  const [request] = act({ ...send, studentId: 'luka', status: 'approved' }).external
  assert.equal(request.studentId, 'mira')
  assert.equal(request.status, 'pending')
  assert.equal(request.photo, photo)
  assert.throws(() => db.portfolio('a', 'mira'), fail(409))
  assert.throws(() => act(send), fail(409))
  assert.throws(() => act(accept(request.id)), fail(403))
  assert.deepEqual(db.state('b').external, [])
  for (const actor of ['office', 'commission', 'club', 'organizer', 'luka']) {
    assert.deepEqual(as(actor).external, [])
    assert.throws(() => act(view(request.id)), fail(403))
  }
  assert.throws(() => act(send), fail(404))
  assert.equal(as('reviewer').external[0].photo, undefined)
  assert.throws(() => act(send), fail(403))
  assert.throws(() => act(accept(request.id)), fail(409))
  assert.equal(act(view(request.id)).external[0].photo, photo)
  assert.equal(act(accept(request.id)).external[0].photo, undefined)
  assert.throws(() => act(accept(request.id)), fail(409))
  assert.equal(as('mira').externalItems[0].event.award, 'Диплом · Первое место')
  assert.throws(() => act({ ...send, previousId: request.id }), fail(409))
  assert.deepEqual(act({ type: 'reset' }).external, [])
})

test('Возврат требует комментария, исправления проверяются заново и только в своей версии', t => {
  const { act, as, db } = setup(t)
  const { id } = act(send).external[0]
  as('reviewer')
  act(view(id))
  const revise = { ...accept(id), decision: 'revision' }
  assert.throws(() => act(revise), fail(400))
  act({ ...revise, comment: 'Уточните дату' })
  assert.equal(as('mira').external[0].comment, 'Уточните дату')
  const fixed = { ...send, previousId: id, draft: { ...draft, date: '2026-11-12' }, photo: undefined }
  assert.throws(() => act({ ...fixed, photo: 'bad' }), fail(400))
  assert.deepEqual(db.state('a').drafts, [draft])
  const next = act(fixed).external[0]
  assert.equal(next.photo, photo)
  assert.notEqual(next.id, id)
  assert.equal(next.status, 'pending')
  as('reviewer')
  assert.throws(() => act(view(id)), fail(409))
  assert.throws(() => act(accept(next.id)), fail(409))
  act(view(next.id))
  act(accept(next.id))
  assert.equal(as('mira').externalItems[0].event.date, fixed.draft.date)
})

test('Исправленная фотография не изменяет архив пакета, возвращённого комиссией', async t => {
  const { db, act, as } = setup(t)
  const { id } = act(send).external[0]
  as('reviewer')
  act(view(id))
  act(accept(id))
  as('mira')
  const [submitted] = act({ type: 'submitPgas' }).submissions
  as('commission')
  act({ type: 'reviewPgas', id: submitted.id, decision: 'revision', comment: 'Замените фото', targetId: id, targetType: 'evidence' })
  const [returned] = as('mira').submissions
  assert.equal(returnedByCommission({ ...returned, targetId: 'other' }, id), false)
  const pending = act({ ...send, previousId: id, photo: replacement })
  assert.equal(pending.externalItems.length, 0)
  const nextId = pending.external[0].id
  as('reviewer')
  act(view(nextId))
  act(accept(nextId))
  as('mira')
  const old = db.submitted('a', 'mira', submitted.id)
  const current = db.portfolio('a', 'mira')
  const oldId = old.achievements[0].photoId!
  const newId = current.achievements[0].photoId!
  assert.notEqual(oldId, newId)
  assert.deepEqual(db.photos('a', old)(oldId), Buffer.from(photo.split(',')[1], 'base64'))
  assert.deepEqual(db.photos('a', current)(newId), Buffer.from(replacement.split(',')[1], 'base64'))
  assert.throws(() => db.photos('a', current)(oldId), fail(404))
  const pdf = await packagePdf(current, db.photos('a', current))
  assert.ok(pdf.includes(Buffer.from(replacement.split(',')[1], 'base64')))
  assert.ok(!pdf.includes(Buffer.from(photo.split(',')[1], 'base64')))
  const [again] = act({ type: 'submitPgas', correction: 'Заменено фото диплома' }).submissions
  assert.equal(again.previousId, submitted.id)
  assert.equal(again.achievements[0].photoId, newId)
})

test('Одинаковое фото нельзя повторно зачесть студенту в студклубе или другом черновике', t => {
  const { act, as } = setup(t)
  act(send)
  const other = { ...draft, title: 'Другая лига' }
  act({ type: 'draft', draft: other })
  assert.throws(() => act({ ...send, draft: other }), fail(409))
  as('club')
  const { id: numberId } = act({
    type: 'clubCreate', eventId: 'premiere', title: 'Рассвет', director: 'director-1',
  }).club.numbers[0]
  as('director-1')
  const record = { type: 'clubRecord', numberId, participants: [{ studentId: 'mira', role: 'Солистка' }] }
  act({ ...record, stage: 'cast' })
  assert.throws(() => act({ ...record, stage: 'award', photo, date: draft.date, award: 'Первое место' }), fail(409))
})
