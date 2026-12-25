import type { DatabaseSync } from 'node:sqlite'
import { categories, levels, type EventState, type RegistrationOptions } from '../shared/events.ts'
import type { CampusEvent, Student } from '../shared/types.ts'
import { DomainError } from './errors.ts'
import { events as samples, students as profiles } from './seed.ts'

export function initEvents(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS student_profiles (
      demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
      student TEXT NOT NULL, name TEXT NOT NULL, study_group TEXT NOT NULL, email TEXT NOT NULL,
      PRIMARY KEY (demo, student), UNIQUE (demo, email)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS campus_events (
      demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
      id TEXT NOT NULL, payload TEXT NOT NULL CHECK (json_valid(payload)),
      closed INTEGER NOT NULL DEFAULT 0 CHECK (closed IN (0,1)),
      PRIMARY KEY (demo, id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS team_registrations (
      demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
      event TEXT NOT NULL, student TEXT NOT NULL, team_name TEXT NOT NULL, captain TEXT NOT NULL,
      PRIMARY KEY (demo, event, student),
      FOREIGN KEY (demo, event, student) REFERENCES registrations(demo, event, student) ON DELETE CASCADE
    ) STRICT;
  `)
}

function loadStudents(db: DatabaseSync, demo: string): Student[] {
  const rows = db.prepare('SELECT * FROM student_profiles WHERE demo = ?').all(demo)
  return profiles.map(person => {
    const row = rows.find(r => r.student === person.id)
    return row
      ? { ...person, name: String(row.name), group: String(row.study_group), email: String(row.email) }
      : { ...person, email: 'demo.' + person.code.toLowerCase() + '@vyatsu.ru' }
  })
}

function loadEvents(db: DatabaseSync, demo: string): CampusEvent[] {
  const created = db.prepare('SELECT payload, closed FROM campus_events WHERE demo = ? ORDER BY rowid DESC')
    .all(demo).map(row => ({ ...JSON.parse(String(row.payload)), closed: !!row.closed }))
  return [...samples, ...created]
}

const eligible = (event: CampusEvent, student: Student) => !event.group || event.group === student.group

export function eventView(db: DatabaseSync, demo: string, actor: string) {
  const students: Student[] = loadStudents(db, demo).map(({ email, ...student }) =>
    student.id === actor ? { ...student, email } : student)
  const me = students.find(student => student.id === actor)
  const events = loadEvents(db, demo).filter(event => !me || eligible(event, me))
  const extra: EventState = { teamCandidates: {} }
  if (me) {
    const rows = db.prepare('SELECT event, student FROM registrations WHERE demo = ?').all(demo)
    for (const event of events) {
      if (event.format !== 'team' || event.closed) continue
      const taken = new Set(rows.filter(row => row.event === event.id).map(row => row.student))
      if (!taken.has(actor)) extra.teamCandidates[event.id] = students.filter(student =>
        student.id !== actor && eligible(event, student) && !taken.has(student.id)).map(student => student.id)
    }
  }
  return { students, events, extra }
}

export function registrationOptions(db: DatabaseSync, demo: string, eventId: string, studentId: string): RegistrationOptions {
  const row = db.prepare('SELECT team_name, captain FROM team_registrations WHERE demo = ? AND event = ? AND student = ?')
    .get(demo, eventId, studentId)
  return row ? { teamName: String(row.team_name), captain: row.captain === studentId } : {}
}

export function checkConfirmation(db: DatabaseSync, demo: string, event: CampusEvent) {
  // Встроенные примеры уже прошли по сценарию демонстрации.
  if (event.custom && !db.prepare('SELECT closed FROM campus_events WHERE demo = ? AND id = ?').get(demo, event.id)?.closed) {
    throw new DomainError(409, 'Сначала завершите мероприятие и закройте запись.')
  }
}

function field(value: unknown, label: string, max: number) {
  const result = typeof value === 'string' ? value.normalize().trim().replace(/\s+/gu, ' ') : ''
  if (result.length < 2 || result.length > max || /\p{C}/u.test(result)) {
    throw new DomainError(400, label + ' должно содержать от 2 до ' + max + ' символов.')
  }
  return result
}

function saveProfile(db: DatabaseSync, demo: string, actor: string, action: Record<string, unknown>) {
  const name = field(action.name, 'ФИО', 70)
  const email = typeof action.email === 'string' ? action.email.trim().toLowerCase() : ''
  const group = typeof action.group === 'string' ? action.group.trim().toUpperCase() : ''
  if (!/^\p{L}+(?:[’'-]\p{L}+)*(?: \p{L}+(?:[’'-]\p{L}+)*){1,4}$/u.test(name)) {
    throw new DomainError(400, 'Укажите фамилию, имя и отчество при наличии.')
  }
  if (!/^[а-яёa-z0-9][а-яёa-z0-9._-]{1,23}$/iu.test(group)) {
    throw new DomainError(400, 'Проверьте код группы, например ДЕМ-21.')
  }
  if (email.length > 74 || !/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*@vyatsu\.ru$/.test(email)) {
    throw new DomainError(400, 'Введите вымышленный адрес на домене @vyatsu.ru.')
  }
  if (loadStudents(db, demo).some(student => student.id !== actor && student.email === email)) {
    throw new DomainError(409, 'Этот адрес уже занят в демо.')
  }
  const booked = db.prepare('SELECT event FROM registrations WHERE demo = ? AND student = ?').all(demo, actor)
  if (loadEvents(db, demo).some(e => e.group && group !== e.group && booked.some(row => row.event === e.id))) {
    throw new DomainError(409, 'Вы записаны на мероприятие для своей группы. Группу изменить нельзя.')
  }
  db.prepare(`
    INSERT INTO student_profiles VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (demo, student) DO UPDATE SET name = excluded.name, study_group = excluded.study_group, email = excluded.email
  `).run(demo, actor, name, group, email)
}

function parseEvent(value: unknown, students: Student[]): CampusEvent {
  if (!value || typeof value !== 'object') throw new DomainError(400, 'Заполните карточку мероприятия.')
  const input = value as Record<string, unknown>
  const { id, date, time, category, level, format, maxTeamSize } = input
  if (typeof id !== 'string' || !/^evt-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) {
    throw new DomainError(400, 'Некорректный идентификатор события.')
  }
  if (typeof date !== 'string' || !/^2026-(09|10|11|12)-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date ||
      typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new DomainError(400, 'Выберите дату с сентября по декабрь 2026 года и время начала.')
  }
  if (typeof category !== 'string' || !categories.some(c => c.name === category) ||
      typeof level !== 'string' || !levels.includes(level)) {
    throw new DomainError(400, 'Проверьте направление и уровень мероприятия.')
  }
  const group = input.group ?? ''
  if (typeof group !== 'string' || (group && !students.some(s => s.group === group))) {
    throw new DomainError(400, 'Выберите существующую группу.')
  }
  if (format !== 'individual' && format !== 'team') throw new DomainError(400, 'Выберите формат записи.')
  if (format === 'team' && (typeof maxTeamSize !== 'number' || !Number.isInteger(maxTeamSize)
      || maxTeamSize < 2 || maxTeamSize > students.length)) {
    throw new DomainError(400, 'Размер команды должен быть от 2 до ' + students.length + ' человек.')
  }
  if (format === 'team' && group && students.filter(student => student.group === group).length < 2) {
    throw new DomainError(400, 'В этой группе нет двух студентов. Откройте запись для всех групп.')
  }
  return {
    id, date, time, category, level, group, format, custom: true,
    title: field(input.title, 'Название', 100),
    place: field(input.place, 'Место', 80),
    description: field(input.description, 'Описание', 600),
    organizer: field(input.organizer, 'Название организации', 60),
    team: '', award: 'Подтверждение организатора', proof: 'confirmation',
    ...(format === 'team'
      ? { maxTeamSize: Number(maxTeamSize), roles: ['Участник', 'Капитан'] }
      : { roles: ['Участник', 'Волонтёр', 'Ведущий', 'Докладчик', 'Исполнитель', 'Судья'] }),
  }
}

function register(db: DatabaseSync, demo: string, actor: string, action: Record<string, unknown>) {
  const event = loadEvents(db, demo).find(item => item.id === action.eventId)
  if (!event) throw new DomainError(404, 'Событие не найдено.')
  if (event.closed) throw new DomainError(409, 'Регистрация уже закрыта.')
  if ((event.format === 'team') !== (action.type === 'registerTeam')) {
    throw new DomainError(400, 'Проверьте формат записи на это мероприятие.')
  }
  const ids = [actor]
  let name = ''
  if (action.type === 'registerTeam') {
    name = field(action.teamName, 'Название команды', 42)
    const members = action.memberIds
    if (!Array.isArray(members) || !members.length || members.length + 1 > event.maxTeamSize!
        || members.some(id => typeof id !== 'string') || new Set([actor, ...members]).size !== members.length + 1) {
      throw new DomainError(400, 'Проверьте состав команды и число участников с учётом капитана.')
    }
    if (db.prepare('SELECT team_name FROM team_registrations WHERE demo = ? AND event = ?').all(demo, event.id)
      .some(row => String(row.team_name).toLowerCase() === name.toLowerCase())) {
      throw new DomainError(409, 'Такая команда уже записана.')
    }
    ids.push(...members)
  }
  const students = loadStudents(db, demo)
  const insert = db.prepare('INSERT INTO registrations (demo, event, student) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
  for (const id of ids) {
    const person = students.find(student => student.id === id)
    if (!person) throw new DomainError(400, 'Выберите участника из списка студентов.')
    if (!eligible(event, person)) throw new DomainError(403, 'Мероприятие доступно только выбранной группе.')
    if (!insert.run(demo, event.id, id).changes) throw new DomainError(409, 'Участник уже записан на событие.')
    if (name) db.prepare('INSERT INTO team_registrations VALUES (?, ?, ?, ?, ?)').run(demo, event.id, id, name, actor)
  }
}

// Store выполняет весь вызов в одной транзакции, включая проверку актёра и снимок результата.
export function handleEventAction(db: DatabaseSync, demo: string, actor: string, action: Record<string, unknown>): boolean {
  switch (action.type) {
    case 'createEvent':
    case 'closeEvent': {
      if (actor !== 'organizer') throw new DomainError(403, 'Управлять событиями может только организатор.')
      if (action.type === 'closeEvent') {
        if (typeof action.eventId !== 'string' || !db.prepare(
          'UPDATE campus_events SET closed = 1 WHERE demo = ? AND id = ? AND closed = 0'
        ).run(demo, action.eventId).changes) throw new DomainError(409, 'Мероприятие не найдено или уже завершено.')
      } else {
        const event = parseEvent(action.event, loadStudents(db, demo))
        if (loadEvents(db, demo).some(item => item.id === event.id ||
          (item.title.toLowerCase() === event.title.toLowerCase() && item.date === event.date && item.time === event.time))) {
          throw new DomainError(409, 'Такое событие уже опубликовано.')
        }
        db.prepare('INSERT INTO campus_events (demo, id, payload) VALUES (?, ?, ?)').run(demo, event.id, JSON.stringify(event))
      }
      return true
    }
    case 'saveProfile':
    case 'register':
    case 'registerTeam':
      if (!profiles.some(student => student.id === actor)) throw new DomainError(403, 'Выберите профиль студента.')
      if (action.type === 'saveProfile') saveProfile(db, demo, actor, action)
      else register(db, demo, actor, action)
      return true
    default:
      return false
  }
}
