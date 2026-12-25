import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, test } from 'node:test'
import { DomainError } from '../server/errors.ts'
import { initEvents } from '../server/events.ts'
import { applicationsFor, handleRequest, initRequests } from '../server/requests.ts'
import { identify, topics } from '../src/certificates.ts'

let db: DatabaseSync
beforeEach(() => {
  db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE demos(id TEXT PRIMARY KEY, actor TEXT);
    INSERT INTO demos VALUES ('one','mira'), ('two','luka');
  `)
  initEvents(db)
  initRequests(db)
})
afterEach(() => db.close())

function act(actor: string, action: Record<string, unknown>, demo = 'one') {
  handleRequest(db, demo, actor, action, ['mira', 'luka'].includes(actor))
  return applicationsFor(db, demo, actor)
}

function fails(status: number, run: () => unknown) {
  assert.throws(run, (error: unknown) => error instanceof DomainError && error.status === status)
}

const enrollment = { type: 'submit', kind: 'enrollment', copies: 1 }
const period = { type: 'submit', kind: 'period', term: 'spring', copies: 2 }

test('Помощник открывает обе темы, одно активное заявление на вид справки', () => {
  for (const topic of Object.values(topics)) assert.equal(identify(topic.question), topic)
  for (const term of [undefined, 'winter', 1]) fails(400, () => act('mira', { ...period, term }))
  fails(400, () => act('mira', { ...enrollment, term: 'spring' }))
  fails(403, () => act('office', period))
  act('mira', enrollment)
  const rows = act('mira', { ...period, studentId: 'luka', document: 'fake', status: 'issued' })
  assert.equal(rows.length, 2)
  assert.equal(rows[0].document, null)
  assert.equal(rows[0].status, 'pending')
  assert.equal(rows[0].studentId, 'mira')
  assert.equal('email' in rows[0].applicant, false)
  assert.deepEqual(applicationsFor(db, 'one', 'luka'), [])
  assert.deepEqual(applicationsFor(db, 'two', 'office'), [])
  assert.deepEqual(applicationsFor(db, 'one', 'organizer'), [])
  fails(409, () => act('mira', period))
})

test('Возврат, исправление под тем же номером, повторный приём и персональная выдача', () => {
  const [{ id }] = act('mira', period)
  const receive = { type: 'receive', id }
  const correction = { type: 'resubmit', id, term: 'autumn', copies: 3 }
  const remark = { type: 'returnRequest', id, comment: 'Уточните семестр' }
  const ready = { type: 'readyRequest', id }
  const issue = { type: 'issueRequest', id }
  for (const action of [receive, ready, issue, remark]) fails(403, () => act('mira', action))
  for (const action of [ready, issue, remark]) fails(409, () => act('office', action))
  fails(409, () => act('office', receive, 'two'))
  act('office', receive)
  for (const comment of [' ', 'Я'.repeat(301), 42]) fails(400, () => act('office', { ...remark, comment }))
  const [returned] = act('office', remark)
  assert.equal(returned.status, 'revision')
  assert.equal(returned.comment, remark.comment)
  fails(409, () => act('mira', period))
  fails(409, () => act('luka', correction))
  fails(403, () => act('office', correction))
  fails(400, () => act('mira', { ...correction, term: 'spring', copies: 2 }))
  const [corrected] = act('mira', correction)
  assert.equal(corrected.id, id)
  assert.equal(corrected.status, 'pending')
  assert.equal(corrected.receivedAt, null)
  assert.equal(corrected.term, 'autumn')
  assert.equal(corrected.copies, 3)
  fails(409, () => act('mira', correction))
  act('office', receive)
  fails(409, () => act('office', issue))
  const [prepared] = act('office', ready)
  assert.ok(prepared.readyAt)
  assert.equal(prepared.document, null)
  const [issued] = act('office', issue)
  assert.ok(issued.issuedAt)
  assert.match(issued.document!, /ДЕМО.*не имеет юридической силы/)
  assert.match(issued.document!, /Мира Лесная/)
  assert.match(issued.document!, /Осенний семестр 2026/)
  assert.match(issued.document!, /Алгоритмы — отлично/)
  assert.deepEqual(applicationsFor(db, 'one', 'mira'), [issued])
  assert.deepEqual(applicationsFor(db, 'one', 'luka'), [])
  fails(409, () => act('office', issue))
  assert.equal(act('mira', period).length, 2)
})

test('Миграция сохраняет прежние квитанции и позволяет выдать справку по месту требования', () => {
  db.exec(`
    DROP TABLE applications;
    CREATE TABLE applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT, demo TEXT, student TEXT,
      kind TEXT CHECK (kind = 'enrollment'), copies INTEGER, sent_at TEXT, received_at TEXT);
    CREATE UNIQUE INDEX one_pending_request ON applications(demo, student, kind) WHERE received_at IS NULL;
    INSERT INTO applications VALUES (27, 'one', 'mira', 'enrollment', 2, '2026-09-01', '2026-09-02');
    INSERT INTO applications VALUES (28, 'one', 'luka', 'enrollment', 1, '2026-09-01', NULL);
  `)
  initRequests(db)
  initRequests(db)
  assert.equal(applicationsFor(db, 'one', 'mira')[0].status, 'received')
  assert.equal(applicationsFor(db, 'one', 'luka')[0].status, 'pending')
  act('office', { type: 'readyRequest', id: 27 })
  act('office', { type: 'issueRequest', id: 27 })
  const [issued] = applicationsFor(db, 'one', 'mira')
  assert.match(issued.document!, /Деканат · Демо · № 27/)
  assert.match(issued.document!, /Справка по месту требования/)
  assert.doesNotMatch(issued.document!, /Алгоритмы/)
  assert.equal(act('mira', period)[0].id, 29)
})
