import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { DomainError, Store } from '../server/store.ts'

let db: Store
beforeEach(() => { db = new Store(':memory:') })
afterEach(() => db.close())

const register = { type: 'register', eventId: 'premiere' }
const switchTo = (actor: string) => ({ type: 'switch', actor })
const mira = { studentId: 'mira', role: 'Исполнитель' }
const luka = { studentId: 'luka', role: 'Ведущий' }
const confirm = {
  type: 'confirm', eventId: 'premiere', participants: [mira, luka], evidence: 'sample',
}
const draft = { title: 'Кубок факультета', date: '2026-09-10', category: 'Спортивная' }

function fails(status: number, run: () => unknown) {
  assert.throws(run, (error: unknown) => error instanceof DomainError && error.status === status)
}

test('регистрация не даёт достижения, студент не может подтвердить участие', () => {
  const state = db.act('demo', 'mira', register)
  assert.deepEqual(state.registrations, [{ eventId: 'premiere', studentId: 'mira', achievement: null }])
  fails(409, () => db.act('demo', 'mira', register))
  fails(403, () => db.act('demo', 'mira', confirm))
  fails(409, () => db.portfolio('demo', 'mira'))
  fails(404, () => db.portfolio('demo', 'mira', 'premiere-mira'))
  fails(404, () => db.act('demo', 'mira', { ...register, eventId: 'missing' }))
})

test('подтверждение сохраняет индивидуальные роли только отмеченным студентам', () => {
  db.act('demo', 'mira', register)
  db.act('demo', 'mira', switchTo('organizer'))
  const result = db.act('demo', 'organizer', confirm)
  assert.equal(result.registrations.length, 3)
  fails(409, () => db.act('demo', 'organizer', confirm))
  fails(403, () => db.portfolio('demo', 'organizer'))
  db.act('demo', 'organizer', switchTo('mira'))
  const portfolio = db.portfolio('demo', 'mira')
  assert.equal(portfolio.achievements.length, 1)
  const [entry] = portfolio.achievements
  assert.equal(entry.role, mira.role)
  assert.equal(entry.confirmedBy, entry.event.organizer)
  assert.ok(Number.isFinite(Date.parse(entry.confirmedAt)))
  assert.deepEqual(db.portfolio('demo', 'mira', entry.id), portfolio)
  db.act('demo', 'mira', switchTo('luka'))
  assert.equal(db.portfolio('demo', 'luka').achievements[0].role, luka.role)
  fails(404, () => db.portfolio('demo', 'luka', entry.id))
  const other = db.act('demo', 'luka', switchTo('alisa'))
  assert.equal(other.registrations[0].achievement, null)
  fails(409, () => db.portfolio('demo', 'alisa'))
})

test('подтверждение без грамоты, с дублем или неверным составом откатывается целиком', () => {
  const initial = db.act('demo', 'mira', switchTo('organizer'))
  const submit = (data: object) => db.act('demo', 'organizer', { ...confirm, ...data })
  fails(400, () => submit({ participants: [luka], evidence: undefined }))
  fails(400, () => submit({ participants: [luka], evidence: 'other' }))
  fails(400, () => submit({ participants: [] }))
  fails(400, () => submit({ participants: [luka, { studentId: 'alisa', role: 'Бегун' }] }))
  fails(409, () => submit({ participants: [luka, luka] }))
  fails(409, () => submit({ participants: [luka, mira] })) // Мира ещё не записывалась
  assert.deepEqual(db.state('demo'), initial)
})

test('черновики проверяются, не дублируются и не попадают в пакет или к организатору', () => {
  const save = (data: object) => db.act('demo', 'mira', { type: 'draft', draft: { ...draft, ...data } })
  for (const date of ['2026-09-31', '2026-08-31', '2026-09', '2027-01-01']) fails(400, () => save({ date }))
  fails(400, () => save({ title: ' ' }))
  fails(400, () => save({ title: 'Я'.repeat(101) }))
  fails(400, () => save({ category: '???' }))
  assert.deepEqual(save({}).drafts, [draft])
  fails(409, () => save({ title: '  КУБОК  факультета ' }))
  fails(409, () => db.portfolio('demo', 'mira'))
  assert.deepEqual(db.act('demo', 'mira', switchTo('organizer')).drafts, [])
  fails(403, () => db.act('demo', 'organizer', register))
  fails(403, () => db.act('demo', 'organizer', { type: 'draft', draft }))
  assert.deepEqual(db.act('demo', 'organizer', switchTo('luka')).drafts, [])
})

test('два стенда изолированы, устаревшие вкладки отклоняются, сброс локален', () => {
  const initial = db.state('a')
  const other = db.act('b', 'mira', register)
  db.act('a', 'mira', { type: 'draft', draft })
  db.act('a', 'mira', switchTo('organizer'))
  fails(409, () => db.act('a', 'mira', register))
  fails(409, () => db.portfolio('a', 'mira'))
  fails(400, () => db.act('a', 'organizer', switchTo('unknown')))
  fails(409, () => db.act('a', 'organizer', confirm))
  assert.deepEqual(db.act('a', 'organizer', { type: 'reset' }), initial)
  assert.deepEqual(db.state('b'), other)
})

test('пакет содержит только подтверждённые события, а отдельная грамота — один результат', () => {
  for (const eventId of ['premiere', 'run', 'eco']) db.act('demo', 'mira', { ...register, eventId })
  db.act('demo', 'mira', { type: 'draft', draft })
  db.act('demo', 'mira', switchTo('organizer'))
  db.act('demo', 'organizer', confirm)
  db.act('demo', 'organizer', {
    ...confirm, eventId: 'run', participants: [{ studentId: 'mira', role: 'Бегун' }],
  })
  db.act('demo', 'organizer', switchTo('mira'))
  const { achievements } = db.portfolio('demo', 'mira')
  assert.deepEqual(achievements.map(entry => entry.event.id), ['premiere', 'run'])
  assert.deepEqual(db.portfolio('demo', 'mira', achievements[1].id).achievements, [achievements[1]])
})

test('Заявление видят только заявитель и сотрудник своего демо, приём подтверждается один раз', () => {
  const submit = { type: 'submit', kind: 'enrollment', copies: 2 }
  for (const copies of [0, 4, 1.5, '2']) fails(400, () => db.act('demo', 'mira', { ...submit, copies }))
  fails(400, () => db.act('demo', 'mira', { ...submit, kind: 'unknown' }))
  const [entry] = db.act('demo', 'mira', { ...submit, studentId: 'luka' }).applications
  assert.equal(entry.studentId, 'mira')
  assert.equal(entry.copies, 2)
  assert.equal(entry.receivedAt, null)
  const receive = { type: 'receive', id: entry.id }
  fails(409, () => db.act('demo', 'mira', submit))
  fails(403, () => db.act('demo', 'mira', receive))
  assert.deepEqual(db.act('demo', 'mira', switchTo('luka')).applications, [])
  assert.deepEqual(db.act('demo', 'luka', switchTo('organizer')).applications, [])
  fails(403, () => db.act('demo', 'organizer', receive))
  db.act('other', 'mira', switchTo('office'))
  fails(409, () => db.act('other', 'office', receive))
  const inbox = db.act('demo', 'organizer', switchTo('office'))
  assert.deepEqual(inbox.applications, [entry])
  assert.deepEqual(inbox.registrations, [])
  for (const action of [submit, register, confirm, { type: 'draft', draft }]) {
    fails(403, () => db.act('demo', 'office', action))
  }
  fails(403, () => db.portfolio('demo', 'office'))
  const [received] = db.act('demo', 'office', receive).applications
  assert.ok(received.receivedAt)
  fails(409, () => db.act('demo', 'office', receive))
  assert.deepEqual(db.act('demo', 'office', switchTo('mira')).applications, [received])
  assert.deepEqual(db.act('demo', 'mira', { type: 'reset' }).applications, [])
})
