import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { DomainError, Store } from '../server/store.ts'

let db: Store
beforeEach(() => { db = new Store(':memory:') })
afterEach(() => db.close())

const eventId = 'evt-b879c2dd-7219-4426-84cf-2df596844f48'
const event = {
  id: eventId, title: 'Кубок осени', place: 'Лаборатория', date: '2026-12-15', time: '15:30',
  category: 'Учебная', level: 'Университетский', organizer: 'Клуб программирования',
  description: 'Соревнование команд', format: 'team', maxTeamSize: 2, group: '',
}
const create = { type: 'createEvent', event }
const join = { type: 'registerTeam', eventId, teamName: 'Север', memberIds: ['luka'] }
const captain = { studentId: 'mira', role: 'Капитан' }
const confirm = { type: 'confirm', eventId, evidence: 'sample', participants: [captain] }
const close = { type: 'closeEvent', eventId }
const profile = { type: 'saveProfile', name: 'Лесная Мира Северная', group: 'ДЕМ-21', email: 'test.demo@vyatsu.ru' }
const act = (actor: string, action: object) => db.act('demo', actor, action)
const switchTo = (actor: string) => act(db.state('demo').actor, { type: 'switch', actor })
const fails = (status: number, actor: string, action: object) =>
  assert.throws(() => act(actor, action), error => error instanceof DomainError && error.status === status)

test('Данные профиля редактируются только от своего имени. Почта скрыта и уникальна в рамках демо', () => {
  const initial = db.state('demo')
  fails(400, 'mira', { ...profile, name: 'Имя' })
  fails(400, 'mira', { ...profile, email: 'student@vyatsu.ru.invalid' })
  fails(409, 'mira', { ...profile, email: 'DEMO.stud-002@vyatsu.ru' })
  const saved = act('mira', { ...profile, studentId: 'luka', email: profile.email.toUpperCase() })
  assert.equal(saved.students[0].email, profile.email)
  assert.equal(saved.students[0].name, profile.name)
  assert.equal(saved.students[1].email, undefined)
  assert.equal(switchTo('luka').students[0].email, undefined)
  fails(409, 'luka', profile)
  assert.ok(switchTo('organizer').students.every(p => !('email' in p)))
  fails(403, 'organizer', profile)
  assert.deepEqual(db.state('other'), initial)
  assert.deepEqual(act('organizer', { type: 'reset' }), initial)
})

test('Афиша фильтруется по группе, проверка повторяется в API и защищает личную запись', () => {
  fails(403, 'mira', create)
  switchTo('organizer')
  for (const patch of [{ date: '2026-11-31' }, { time: '25:42' }, { maxTeamSize: 1 }, { category: 'Иное' }]) {
    fails(400, 'organizer', { ...create, event: { ...event, ...patch } })
  }
  const restricted = { ...create, event: { ...event, group: profile.group, format: 'individual' } }
  act('organizer', restricted)
  fails(409, 'organizer', restricted)
  assert.ok(!switchTo('luka').events.some(e => e.id === eventId))
  fails(403, 'luka', { type: 'register', eventId })
  assert.ok(switchTo('mira').events.some(e => e.id === eventId))
  fails(400, 'mira', join)
  act('mira', { type: 'register', eventId })
  fails(409, 'mira', { ...profile, group: 'ДЕМ-22' })
  assert.ok(!db.state('other').events.some(e => e.id === eventId))
})

test('Если последний участник не подходит, первая запись, название команды и членство откатываются', () => {
  switchTo('luka')
  act('luka', { ...profile, name: 'Лука Полярный' })
  switchTo('organizer')
  act('organizer', { ...create, event: { ...event, group: profile.group } })
  const before = switchTo('mira')
  assert.deepEqual(before.teamCandidates[eventId], ['luka'])
  fails(403, 'mira', { ...join, memberIds: ['alisa'] })
  for (const memberIds of [[], ['mira'], ['unknown'], ['luka', 'alisa'], ['luka', 'luka']]) {
    fails(400, 'mira', { ...join, memberIds })
  }
  assert.deepEqual(db.state('demo'), before)
  act('mira', join)
  assert.equal(switchTo('luka').registrations.find(r => r.eventId === eventId)?.captain, false)
})

test('Команда, закрытие записи, отметка присутствия и общая ведомость. У отсутствующего нет достижения', () => {
  const initial = db.state('demo')
  switchTo('organizer')
  act('organizer', create)
  switchTo('mira')
  fails(403, 'mira', close)
  fails(400, 'mira', { type: 'register', eventId })
  const state = act('mira', { ...join, captain: 'alisa' })
  assert.deepEqual(state.registrations, [{
    studentId: 'mira', eventId, captain: true, teamName: 'Север', achievement: null,
  }])
  const alisa = switchTo('alisa')
  fails(409, 'alisa', { ...join, teamName: 'Юг' })
  assert.deepEqual(db.state('demo'), alisa)
  switchTo('organizer')
  fails(409, 'organizer', confirm)
  act('organizer', close)
  fails(409, 'organizer', close)
  switchTo('alisa')
  fails(409, 'alisa', join)
  switchTo('organizer')
  fails(400, 'organizer', { ...confirm, participants: [{ ...captain, role: 'Участник' }] })
  act('organizer', confirm)
  const roster = db.roster('demo', 'organizer', eventId)
  assert.equal(roster.participants.length, 1)
  assert.equal(roster.participants[0].student.email, undefined)
  assert.equal(roster.participants[0].team, 'Север')
  switchTo('luka')
  assert.throws(() => db.portfolio('demo', 'luka'), DomainError)
  switchTo('mira')
  const [achievement] = db.portfolio('demo', 'mira').achievements
  assert.equal(achievement.event.team, 'Север')
  assert.equal(achievement.role, 'Капитан')
  assert.equal(achievement.evidenceId, roster.evidenceId)
  assert.deepEqual(act('mira', { type: 'reset' }), initial)
})
