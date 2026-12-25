import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { randomUUID } from 'node:crypto'
import { Store, DomainError } from '../server/store.ts'

// Синтетический JPEG 12 × 12.
const jpeg = '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAMAAwDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q=='
const mira = { studentId: 'mira', role: 'Вокал' }
const luka = { studentId: 'luka', role: 'Сценография' }
const create = { type: 'clubCreate', eventId: 'premiere', title: 'Финал', director: 'director-1' }
const cast = { type: 'clubRecord', stage: 'cast', participants: [mira, luka] }
const award = { ...cast, stage: 'award', date: '2026-10-24', award: 'Диплом I степени', photo: 'data:image/jpeg;base64,' + jpeg }
const denied = (status: number) => (e: unknown) => e instanceof DomainError && e.status === status

function setup(t: TestContext) {
  const store = new Store(':memory:')
  t.after(() => store.close())
  let actor = store.state('a').actor
  const act = (action: unknown) => {
    const state = store.act('a', actor, action)
    actor = state.actor
    return state
  }
  const as = (next: string) => act({ type: 'switch', actor: next })
  return { store, act, as }
}

test('Доступ только к назначенному номеру, смена и отзыв без потери записей', t => {
  const { store, act, as } = setup(t)
  assert.throws(() => act(create), denied(403))
  as('club')
  assert.throws(() => act({ ...create, eventId: 'run' }), denied(400))
  assert.throws(() => act({ ...create, director: 'mira' }), denied(400))
  const numberId = act(create).club.numbers[0].id
  assert.throws(() => act({ ...create, title: '  ФИНАЛ ' }), denied(409))
  const other = act({ ...create, title: 'Этюд', director: 'director-2' }).club.numbers[0].id
  assert.throws(() => act({ ...cast, numberId }), denied(403))
  assert.deepEqual(as('director-1').club.numbers.map(n => n.id), [numberId])
  assert.throws(() => act({ ...cast, numberId: other }), denied(403))
  assert.throws(() => act({ type: 'clubAssign', numberId: other, director: 'director-1' }), denied(403))
  act({ ...cast, numberId })
  as('club')
  act({ type: 'clubAssign', numberId, director: null })
  assert.equal(as('director-1').club.numbers.length, 0)
  assert.throws(() => act({ ...award, numberId }), denied(403))
  as('club')
  act({ type: 'clubAssign', numberId, director: 'director-2' })
  assert.equal(as('director-2').club.numbers.length, 2)
  act({ ...cast, numberId: other })
  assert.equal(as('mira').club.numbers.length, 0)
  const achievements = store.portfolio('a', 'mira').achievements
  assert.equal(achievements.length, 2)
  assert.notEqual(achievements[0].confirmedBy, achievements[1].confirmedBy)
  assert.equal(store.state('b').clubItems.length, 0)
})

test('Отбор не даёт документа. Гала требует отбора и подтверждения всего состава', t => {
  const { act, as } = setup(t)
  as('club')
  const numberId = act(create).club.numbers[0].id
  as('director-1')
  const record = { ...cast, numberId }
  assert.throws(() => act({ ...record, participants: [mira, mira] }), denied(400))
  assert.throws(() => act({ ...record, participants: [mira, { ...luka, role: '' }] }), denied(400))
  act(record)
  assert.throws(() => act(record), denied(409))
  act({ ...record, stage: 'selected', participants: [mira] })
  assert.equal(as('mira').clubItems.length, 1)
  as('director-1')
  const gala = { ...record, stage: 'gala', date: '2026-10-22' }
  assert.throws(() => act(gala), denied(409))
  assert.throws(() => act({ ...gala, date: '2026-09-01', participants: [mira] }), denied(400))
  act({ ...gala, level: 'Городской', participants: [{ ...mira, role: 'Солистка' }] })
  const items = as('mira').clubItems
  assert.equal(items.length, 2)
  assert.equal(items[1].event.date, gala.date)
  assert.equal(items[1].role, 'Солистка')
  assert.equal(items[1].event.level, 'Городской')
  assert.equal(items[1].regulation, '5.9.3')
  assert.equal(as('luka').clubItems.length, 1)
})

test('Одна фотография на награду, отдельные получатели, проверка размера и очистка', t => {
  const { act, as, store } = setup(t)
  as('club')
  const numberId = act(create).club.numbers[0].id
  as('director-1')
  assert.throws(() => act({ ...award, numberId }), denied(409))
  act({ ...cast, numberId })
  const oversized = Buffer.from(jpeg, 'base64')
  oversized.writeUInt16BE(6000, oversized.indexOf(Buffer.from([255, 192])) + 5)
  for (const photo of [null, 'data:image/png;base64,' + jpeg, 'data:image/jpeg;base64,QQ==',
    'data:image/jpeg;base64,' + oversized.toString('base64'), award.photo + 'a'.repeat(1_400_000)]) {
    assert.throws(() => act({ ...award, photo, numberId }), denied(400))
  }
  assert.ok(!JSON.stringify(act({ ...award, numberId })).includes(jpeg))
  assert.throws(() => act({ ...award, numberId }), denied(409))
  const item = as('mira').clubItems[1]
  assert.equal(item.points, 1)
  assert.equal(item.regulation, '5.9.1')
  assert.ok(item.photoId)
  const read = store.photos('a', store.portfolio('a', 'mira'))
  assert.equal(read(item.photoId).toString('base64'), jpeg)
  const attendance = store.portfolio('a', 'mira', store.state('a').clubItems[0].id)
  assert.throws(() => store.photos('a', attendance)(item.photoId!), denied(404))
  const other = as('luka').clubItems[1]
  assert.equal(other.photoId, item.photoId)
  assert.notEqual(other.id, item.id)
  assert.equal(other.role, luka.role)
  assert.equal(as('alisa').clubItems.length, 0)
  act({ type: 'reset' })
  assert.throws(() => read(item.photoId!), denied(404))
  assert.equal(store.state('a').clubItems.length, 0)
  assert.equal(as('club').club.numbers.length, 0)
})

test('Состав клуба доступен руководителю, период не пересекается', t => {
  const { act, as } = setup(t)
  const membership = { type: 'clubMembership', from: '2026-09-01', to: '2026-11-30', participants: [mira, luka] }
  as('director-1')
  assert.throws(() => act(membership), denied(403))
  as('club')
  assert.throws(() => act({ ...membership, from: '2026-09-31' }), denied(400))
  assert.equal(act(membership).club.members.length, 2)
  assert.throws(() => act({ ...membership, from: '2026-10-01' }), denied(409))
  assert.equal(as('director-1').club.members.length, 0)
  assert.equal(as('mira').clubItems[0].event.team, '01.09.2026 – 30.11.2026')
  assert.equal(as('alisa').clubItems.length, 0)
})

test('Новое мероприятие учитывает группу и подтверждается после закрытия записи', t => {
  const { act, as } = setup(t)
  const id = 'evt-' + randomUUID()
  const demo = as('organizer')
  const event = {
    ...demo.events.find(item => item.id === 'premiere'), id, title: 'Студосень',
    format: 'individual', group: demo.students.find(s => s.id === 'mira')!.group,
  }
  act({ type: 'createEvent', event })
  as('club')
  const numberId = act({ ...create, eventId: id }).club.numbers[0].id
  as('director-1')
  assert.throws(() => act({ ...cast, numberId, participants: [mira] }), denied(409))
  as('organizer')
  act({ type: 'closeEvent', eventId: id })
  as('director-1')
  assert.throws(() => act({ ...cast, numberId }), denied(400))
  act({ ...cast, numberId, participants: [mira] })
  assert.equal(as('mira').clubItems[0].event.title, 'Студосень')
  assert.equal(as('luka').clubItems.length, 0)
})
