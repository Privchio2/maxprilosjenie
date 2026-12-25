import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { DomainError, Store } from '../server/store.ts'

let db: Store
beforeEach(() => { db = new Store(':memory:') })
afterEach(() => db.close())

const submit = { type: 'submitPgas' }
const read = (id: number) => ({ type: 'readPgas', id })
const review = (id: number, decision: string, comment = '') => ({ type: 'reviewPgas', id, decision, comment })
const profile = { type: 'saveProfile', name: 'Лесная Мира Тестовая', group: 'ДЕМ-25', email: 'demo.mira@vyatsu.ru' }
const ready = { type: 'confirm', eventId: 'premiere', evidence: 'sample',
  participants: [{ studentId: 'mira', role: 'Ведущий' }, { studentId: 'luka', role: 'Исполнитель' }] }

function fails(status: number, action: () => unknown) {
  assert.throws(action, (error: unknown) => error instanceof DomainError && error.status === status)
}

function session(demo: string) {
  let actor = db.state(demo).actor
  function act(action: object) {
    const state = db.act(demo, actor, action)
    actor = state.actor
    return state
  }
  const as = (actor: string) => act({ type: 'switch', actor })
  function prepare() {
    act({ type: 'register', eventId: 'premiere' })
    as('organizer')
    act(ready)
    as('mira')
  }
  return { act, as, prepare }
}

test('Пакет ПГАС формируется на сервере из своих подтверждений и сохраняет снимок на день подачи', () => {
  const { act, as, prepare } = session('a')
  act({ type: 'draft', draft: { title: 'Открытая сцена', date: '2026-10-12', category: 'Культурно-творческая' } })
  act({ type: 'register', eventId: 'run' })
  fails(409, () => act(submit))
  prepare()
  const [first] = act({
    ...submit, studentId: 'luka', achievements: [{ points: 999 }], status: 'approved',
  }).submissions
  assert.equal(first.student.id, 'mira')
  assert.equal(first.student.email, undefined)
  assert.deepEqual(first.achievements, db.portfolio('a', 'mira').achievements)
  assert.deepEqual(first.achievements.map(item => item.id), ['premiere-mira'])
  assert.equal(first.status, 'pending')
  assert.equal(first.decidedAt, null)
  assert.equal(first.readAt, null)
  assert.ok(Number.isFinite(Date.parse(first.sentAt)))
  fails(409, () => act(submit))
  fails(409, () => act(read(first.id)))
  act(profile)
  as('club')
  act({ type: 'clubMembership', from: '2026-09-01', to: '2026-12-01',
    participants: [{ studentId: 'mira', role: 'Солистка' }] })
  assert.deepEqual(as('mira').submissions, [first])
  assert.equal(db.portfolio('a', 'mira').achievements.length, 2)
  const saved = db.submitted('a', 'mira', first.id)
  assert.deepEqual(saved, { student: first.student, achievements: first.achievements })
  assert.notEqual(saved.student.name, profile.name)
  assert.deepEqual(as('commission').submissions, [first])
  assert.deepEqual(db.submitted('a', 'commission', first.id), saved)
})

test('Видимость заявок, права на решение и чтение уведомлений зависят от роли и владельца', () => {
  const { act, as, prepare } = session('a')
  prepare()
  const [{ id }] = act(submit).submissions
  fails(403, () => act(review(id, 'approved')))
  for (const actor of ['office', 'organizer', 'club', 'director-1']) {
    assert.deepEqual(as(actor).submissions, [])
    fails(404, () => db.submitted('a', actor, id))
    fails(403, () => act(review(id, 'approved')))
    fails(403, () => act(submit))
  }
  as('luka')
  const [second] = act(submit).submissions
  assert.notEqual(second.id, id)
  assert.deepEqual(as('commission').submissions.map(item => item.id), [second.id, id])
  fails(409, () => db.submitted('a', 'mira', id))
  fails(403, () => act(submit))
  act(review(id, 'approved'))
  fails(409, () => act(read(id)))
  assert.deepEqual(as('luka').submissions, [second])
  fails(409, () => act(read(id)))
  fails(404, () => db.submitted('a', 'luka', id))
  const [result] = as('mira').submissions
  assert.equal(result.status, 'approved')
  assert.ok(result.decidedAt)
  assert.equal(result.readAt, null)
  assert.ok(act(read(id)).submissions[0].readAt)
  fails(409, () => act(read(id)))
  fails(409, () => act(submit))
})

test('Возврат с причиной разрешает новую версию. Старая заявка остаётся в истории', () => {
  const { act, as, prepare } = session('a')
  prepare()
  const [{ id }] = act(submit).submissions
  as('commission')
  for (const action of [review(0, 'approved'), review(id, 'pending'), review(id, 'revision', ' '),
    review(id, 'rejected'), review(id, 'approved', 'я'.repeat(501))]) {
    fails(400, () => act(action))
  }
  const [old] = act(review(id, 'revision', '  Уточните  группу  ')).submissions
  assert.equal(old.comment, 'Уточните группу')
  fails(409, () => act(review(id, 'approved')))
  as('mira')
  act(profile)
  const [next, previous] = act(submit).submissions
  assert.deepEqual(previous, old)
  assert.notEqual(next.id, id)
  assert.equal(next.student.group, profile.group)
  assert.equal(next.status, 'pending')
  fails(409, () => act(submit))
  as('commission')
  act(review(next.id, 'rejected', 'Недостаточно подтверждений'))
  fails(409, () => act(review(next.id, 'approved')))
  assert.equal(as('mira').submissions[0].status, 'rejected')
  fails(409, () => act(submit))
})

test('Резерв допускает только окончательное решение и повторно уведомляет студента', () => {
  const { act, as, prepare } = session('a')
  prepare()
  const [{ id }] = act(submit).submissions
  as('commission')
  act(review(id, 'reserve'))
  assert.equal(as('mira').submissions[0].status, 'reserve')
  assert.ok(act(read(id)).submissions[0].readAt)
  fails(409, () => act(submit))
  as('commission')
  fails(409, () => act(review(id, 'reserve')))
  fails(409, () => act(review(id, 'revision', 'Уточните группу')))
  act(review(id, 'approved'))
  const [result] = as('mira').submissions
  assert.equal(result.status, 'approved')
  assert.equal(result.readAt, null)
  assert.ok(act(read(id)).submissions[0].readAt)
})

test('Общую ведомость видит организатор. ФИО и группа фиксируются при отметке, почта в ведомость не попадает', () => {
  const { act, as, prepare } = session('a')
  const roster = () => db.roster('a', 'organizer', 'premiere')
  as('organizer')
  fails(409, roster)
  as('mira')
  prepare()
  const own = db.portfolio('a', 'mira').achievements[0]
  fails(403, () => db.roster('a', 'mira', 'premiere'))
  fails(409, roster)
  as('organizer')
  const sheet = roster()
  assert.equal(sheet.evidenceId, own.evidenceId)
  assert.deepEqual(sheet.participants.map(p => p.student.id).sort(), ['luka', 'mira'])
  assert.ok(sheet.participants.every(p => p.student.email === undefined))
  assert.equal(sheet.participants.find(p => p.student.id === 'mira')?.role, own.role)
  as('mira')
  act(profile)
  as('organizer')
  assert.deepEqual(roster(), sheet)
  as('commission')
  fails(403, () => db.roster('a', 'commission', 'premiere'))
})

test('Решения, выписки и сброс изолированы между одинаковыми профилями разных стендов', () => {
  const a = session('a'), b = session('b')
  const initial = db.state('a')
  a.prepare()
  b.prepare()
  const [first] = a.act(submit).submissions
  const [other] = b.act(submit).submissions
  b.as('commission')
  fails(404, () => db.submitted('b', 'commission', first.id))
  fails(409, () => b.act(review(first.id, 'approved')))
  assert.deepEqual(db.state('a').submissions, [first])
  assert.deepEqual(a.act({ type: 'reset' }), initial)
  fails(404, () => db.submitted('a', 'mira', first.id))
  a.as('organizer')
  fails(409, () => db.roster('a', 'organizer', 'premiere'))
  assert.deepEqual(db.state('b').submissions, [other])
})

test('Сверка состава и периода, замечание только к своей строке, архив после исправления', () => {
  const { act, as, prepare } = session('a')
  prepare()
  fails(400, () => act({ ...submit, period: 'spring' }))
  fails(409, () => act({ ...submit, period: 'late' }))
  fails(409, () => act({ ...submit, expected: [] }))
  fails(400, () => act({ ...submit, exclude: 'premiere-mira' }))
  const [first] = act({ ...submit, period: 'early' }).submissions
  const saved = db.submitted('a', 'mira', first.id)
  assert.equal(saved.period, 'early')
  as('commission')
  const action = { ...review(first.id, 'revision', 'Уточните роль'), targetType: 'record', targetId: 'premiere-mira' }
  fails(400, () => act({ ...action, targetId: 'premiere-luka' }))
  fails(400, () => act({ ...action, targetType: 'missing' }))
  const [returned] = act(action).submissions
  assert.equal(returned.targetId, 'premiere-mira')
  assert.equal(returned.targetType, 'record')
  as('mira')
  fails(400, () => act(submit))
  const [again, old] = act({ ...submit, correction: 'Ведущая открытия' }).submissions
  assert.equal(again.previousId, first.id)
  assert.deepEqual(old, returned)
  assert.deepEqual(db.submitted('a', 'mira', first.id), saved)
})

test('Запрос подтверждения только от записанного студента, повтор и запрос после отметки отклоняются', () => {
  const { act, as } = session('a')
  const action = { type: 'requestProof', eventId: 'premiere' }
  fails(409, () => act(action))
  act({ type: 'register', eventId: 'premiere' })
  assert.equal(act(action).registrations[0].requested, true)
  fails(409, () => act(action))
  assert.equal(as('luka').registrations.some(r => r.requested), false)
  const requests = as('organizer').registrations.filter(r => r.requested)
  assert.deepEqual(requests.map(r => r.studentId), ['mira'])
  fails(403, () => act(action))
  assert.equal(act(ready).registrations.some(r => r.requested), false)
  as('mira')
  fails(409, () => act(action))
})

test('Общественную работу подтверждает ответственный. Периоды одной функции не пересекаются', () => {
  const { act, as } = session('a')
  const record = (role: string) => ({
    type: 'clubMembership', duty: role, from: '2026-09-01', to: '2026-11-01', participants: [{ role, studentId: 'mira' }],
  })
  const duty = record('Староста группы')
  fails(403, () => act(duty))
  as('club')
  fails(403, () => act(duty))
  as('reviewer')
  fails(400, () => act(record('Иная функция')))
  fails(403, () => act({ ...duty, duty: undefined }))
  act(duty)
  fails(409, () => act({ ...duty, from: '2026-10-12' }))
  act(record('Куратор группы'))
  act(record('Представитель профсоюза'))
  assert.equal(as('luka').clubItems.length, 0)
  as('mira')
  const { achievements } = db.portfolio('a', 'mira', undefined, 'late')
  assert.equal(new Set(achievements.map(a => a.event.organizer)).size, 3)
  assert.ok(achievements.every(a => a.event.team.includes('01.09.2026') && a.event.proof === 'reference'))
})
