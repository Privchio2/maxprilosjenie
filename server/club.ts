import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Achievement, CampusEvent, Participation, Student } from '../shared/types.ts'
import {
  clubActors, creative, duties, demoAwardPoints, photoLimit, photoSide, stages,
  type ClubEntry, type ClubState, type Stage,
} from '../shared/club.ts'
import { DomainError } from './errors.ts'
import { levels } from '../shared/events.ts'
import { checkConfirmation, eventView } from './events.ts'

export function initClub(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS club_numbers (
      demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
      id TEXT NOT NULL, event_id TEXT NOT NULL, event_snapshot TEXT NOT NULL,
      title TEXT NOT NULL, normalized TEXT NOT NULL, director TEXT,
      PRIMARY KEY (demo, id), UNIQUE(demo, event_id, normalized)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS club_photos (
      demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
      id TEXT NOT NULL, jpeg BLOB NOT NULL, PRIMARY KEY (demo, id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS club_entries (
      demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
      number_id TEXT NOT NULL, student TEXT NOT NULL, role TEXT NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('cast', 'selected', 'gala', 'award')),
      day TEXT NOT NULL, level TEXT NOT NULL, award TEXT NOT NULL, normalized TEXT NOT NULL,
      evidence TEXT NOT NULL, confirmed_by TEXT NOT NULL, confirmed_at TEXT NOT NULL,
      PRIMARY KEY (demo, number_id, student, stage, normalized),
      FOREIGN KEY (demo, number_id) REFERENCES club_numbers(demo, id) ON DELETE CASCADE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS photo_claims (
      demo TEXT NOT NULL, student TEXT NOT NULL, photo TEXT NOT NULL,
      PRIMARY KEY (demo,student,photo),
      FOREIGN KEY (demo,photo) REFERENCES club_photos(demo,id) ON DELETE CASCADE
    ) STRICT;
    INSERT OR IGNORE INTO photo_claims SELECT demo, student, evidence FROM club_entries WHERE stage = 'award';
    CREATE TABLE IF NOT EXISTS duty_members (
      demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
      student TEXT NOT NULL, role TEXT NOT NULL, since TEXT NOT NULL, until TEXT NOT NULL,
      evidence TEXT NOT NULL, confirmed_at TEXT NOT NULL, organizer TEXT NOT NULL,
      PRIMARY KEY (demo, student, role, since)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS club_members (
      demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
      student TEXT NOT NULL, role TEXT NOT NULL, since TEXT NOT NULL, until TEXT NOT NULL,
      evidence TEXT NOT NULL, confirmed_at TEXT NOT NULL,
      PRIMARY KEY (demo, student, since)
    ) STRICT;
  `)
}

function directorName(actor: unknown) {
  return clubActors.find(person => person.id !== 'club' && person.id === actor)?.name
}

export function clubView(db: DatabaseSync, demo: string, actor: string): ClubState {
  const manager = actor === 'club'
  if (actor === 'reviewer') return {
    numbers: [],
    members: db.prepare('SELECT student, role, since, until FROM duty_members WHERE demo = ? ORDER BY rowid DESC')
      .all(demo).map(row => ({
        studentId: String(row.student), role: String(row.role), from: String(row.since), to: String(row.until),
      })),
  }
  if (!manager && !directorName(actor)) return { numbers: [], members: [] }
  const numbers = db.prepare(`
    SELECT id, event_id, title, director FROM club_numbers
    WHERE demo = ? AND (? = 'club' OR director = ?) ORDER BY rowid DESC
  `).all(demo, actor, actor)
  const entries = db.prepare(`
    SELECT student, stage, role, day, level, award, confirmed_by FROM club_entries
    WHERE demo = ? AND number_id = ? ORDER BY rowid
  `)
  return {
    numbers: numbers.map(number => ({
      id: String(number.id), title: String(number.title), director: number.director as string | null,
      eventId: String(number.event_id),
      entries: entries.all(demo, number.id).map((row): ClubEntry => ({
        studentId: String(row.student), role: String(row.role), stage: row.stage as Stage,
        date: String(row.day), level: String(row.level), award: String(row.award), confirmedBy: String(row.confirmed_by),
      })),
    })),
    members: !manager ? [] : db.prepare(`
      SELECT student, role, since, until FROM club_members WHERE demo = ? ORDER BY rowid DESC
    `).all(demo).map(row => ({
      studentId: String(row.student), role: String(row.role), from: String(row.since), to: String(row.until),
    })),
  }
}

function label(input: unknown, field: string): string {
  const value = typeof input === 'string' ? input.normalize().trim().replace(/\s+/gu, ' ') : ''
  if (value.length < 2 || value.length > 48 || /\p{Cc}/u.test(value)) {
    throw new DomainError(400, 'Укажите ' + field + ' от 2 до 48 символов.')
  }
  return value
}

function day(value: unknown): string {
  if (typeof value !== 'string' || !/^2026-(09|10|11|12)-\d{2}$/.test(value) ||
      Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
    throw new DomainError(400, 'Выберите дату в пределах демо-семестра с сентября по декабрь 2026 года.')
  }
  return value
}

function participants(input: unknown, students: Student[], group?: string): Participation[] {
  if (!Array.isArray(input) || !input.length || input.length > students.length) {
    throw new DomainError(400, 'Отметьте участников.')
  }
  const ids = new Set<string>()
  return input.map(item => {
    const student = students.find(s => s.id === item?.studentId)
    if (!student || (group && student.group !== group) || ids.has(student.id)) {
      throw new DomainError(400, 'Проверьте состав, группы и повторы участников.')
    }
    ids.add(student.id)
    return { studentId: student.id, role: label(item.role, 'функцию студента') }
  })
}

// Браузер перекодирует фото в обычный JPEG. Здесь проверяем маркеры,
// размеры и целостность границ сегментов до записи в SQLite.
export function parsePhoto(value: unknown): Buffer {
  const invalid = new DomainError(400, 'Прикрепите фото награды в формате JPEG до 1 МБ.')
  if (typeof value !== 'string' || !value.startsWith('data:image/jpeg;base64,') ||
      value.length > Math.ceil(photoLimit / 3) * 4 + 23) throw invalid
  const encoded = value.slice(23)
  const bytes = Buffer.from(encoded, 'base64')
  if (bytes.length < 32 || bytes.length > photoLimit || bytes.toString('base64') !== encoded ||
      bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) throw invalid
  let frame = false, quant = false, huffman = false
  for (let offset = 2; offset + 4 < bytes.length;) {
    const marker = bytes.readUInt16BE(offset)
    const length = bytes.readUInt16BE(offset + 2)
    const next = offset + 2 + length
    if (marker < 0xff00 || length < 2 || next >= bytes.length - 2) throw invalid
    if (marker === 0xffc0) {
      if (frame || length < 11 || bytes[offset + 4] !== 8) throw invalid
      const height = bytes.readUInt16BE(offset + 5)
      const width = bytes.readUInt16BE(offset + 7)
      const channels = bytes[offset + 9]
      if (!width || !height || Math.max(width, height) > photoSide ||
          ![1, 3].includes(channels) || length !== 8 + 3 * channels) throw invalid
      frame = true
    } else if (marker === 0xffdb) quant = true
    else if (marker === 0xffc4) huffman = true
    else if (marker === 0xffda) {
      if (!frame || !quant || !huffman || length < 8) throw invalid
      for (let i = next; i < bytes.length - 2; i++) {
        if (bytes[i] === 0xff && bytes[i + 1] !== 0 && (bytes[i + 1] < 0xd0 || bytes[i + 1] > 0xd7)) throw invalid
      }
      return bytes
    } else if (![0xffe0, 0xffe2, 0xffdd].includes(marker)) throw invalid
    offset = next
  }
  throw invalid
}

// Один и тот же снимок может подтверждать участие нескольких студентов в команде.
export function savePhoto(db: DatabaseSync, demo: string, id: string, raw: unknown, students: string[], replaces?: string) {
  const jpeg = parsePhoto(raw)
  const duplicate = db.prepare(`
    SELECT 1 FROM photo_claims c JOIN club_photos p ON c.demo = p.demo AND c.photo = p.id
    WHERE c.demo = ? AND c.student = ? AND p.jpeg = ? AND p.id <> ?
  `)
  for (const student of students) {
    if (duplicate.get(demo, student, jpeg, replaces ?? '')) throw new DomainError(409, 'Этот диплом уже прикреплён к достижению студента.')
  }
  db.prepare('INSERT INTO club_photos VALUES (?, ?, ?)').run(demo, id, jpeg)
  for (const student of students) {
    // Архивные снимки оставляем для воспроизведения отправленных пакетов.
    if (replaces) db.prepare('DELETE FROM photo_claims WHERE demo = ? AND student = ? AND photo = ?').run(demo, student, replaces)
    db.prepare('INSERT INTO photo_claims VALUES (?, ?, ?)').run(demo, student, id)
  }
}

export function clubPhoto(db: DatabaseSync, demo: string, photoId: string): Buffer {
  const row = db.prepare('SELECT jpeg FROM club_photos WHERE demo = ? AND id = ?').get(demo, photoId)
  if (!row) throw new DomainError(404, 'Фото награды не найдено.')
  return Buffer.from(row.jpeg as Uint8Array)
}

// Store оборачивает действие в одну транзакцию, включая запись снимка и состава.
export function handleClubAction(db: DatabaseSync, demo: string, actor: string, action: Record<string, unknown>): boolean {
  if (typeof action.type !== 'string' || !['clubCreate', 'clubAssign', 'clubMembership', 'clubRecord'].includes(action.type)) return false
  const duty = action.type === 'clubMembership' && duties.find(d => d.role === action.duty)
  if (action.type === 'clubMembership' && action.duty !== undefined && !duty) throw new DomainError(400, 'Выберите функцию.')
  if (action.type !== 'clubRecord' && actor !== (duty ? 'reviewer' : 'club')) throw new DomainError(403, 'Требуется соответствующая роль ответственного.')
  const { director, numberId } = action
  if (action.type === 'clubCreate' || action.type === 'clubAssign') {
    if (!(director === null && action.type === 'clubAssign') &&
        (typeof director !== 'string' || !directorName(director))) {
      throw new DomainError(400, 'Выберите руководителя номера.')
    }
    if (action.type === 'clubAssign') {
      if (typeof numberId !== 'string' || !db.prepare(
        'UPDATE club_numbers SET director = ? WHERE demo = ? AND id = ?'
      ).run(director, demo, numberId).changes) throw new DomainError(404, 'Номер не найден.')
      return true
    }
    const event = eventView(db, demo, actor).events.find(item => item.id === action.eventId)
    if (!event || event.category !== creative) throw new DomainError(400, 'Выберите творческое мероприятие.')
    const title = label(action.title, 'название номера')
    const created = db.prepare('INSERT INTO club_numbers VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
      .run(demo, randomUUID(), event.id, JSON.stringify(event), title, title.toLowerCase(), director)
    if (!created.changes) throw new DomainError(409, 'Такой номер уже есть в программе.')
    return true
  }

  const evidence = 'club-' + randomUUID()
  const now = new Date().toISOString()
  if (action.type === 'clubMembership') {
    const from = day(action.from), to = day(action.to)
    if (to < from) throw new DomainError(400, 'Проверьте начало и конец периода.')
    const people = participants(action.participants, eventView(db, demo, actor).students)
    if (duty) {
      const overlap = db.prepare('SELECT 1 FROM duty_members WHERE demo = ? AND student = ? AND role = ? AND since <= ? AND until >= ?')
      const add = db.prepare('INSERT INTO duty_members VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      for (const person of people) {
        if (person.role !== duty.role) throw new DomainError(400, 'Проверьте функцию.')
        if (overlap.get(demo, person.studentId, duty.role, to, from)) {
          throw new DomainError(409, 'Функция уже подтверждена за часть этого периода.')
        }
        add.run(demo, person.studentId, duty.role, from, to, evidence, now, duty.organizer)
      }
      return true
    }
    const overlaps = db.prepare(
      'SELECT 1 FROM club_members WHERE demo = ? AND student = ? AND since <= ? AND until >= ?'
    )
    if (people.some(person => overlaps.get(demo, person.studentId, to, from))) {
      throw new DomainError(409, 'Участие в студклубе уже подтверждено за часть этого периода.')
    }
    const add = db.prepare('INSERT INTO club_members VALUES (?, ?, ?, ?, ?, ?, ?)')
    for (const person of people) add.run(demo, person.studentId, person.role, from, to, evidence, now)
    return true
  }

  const confirmedBy = directorName(actor)
  const number = typeof numberId === 'string' && db.prepare(
    'SELECT event_snapshot FROM club_numbers WHERE demo = ? AND id = ? AND director = ?'
  ).get(demo, numberId, actor)
  if (!confirmedBy || !number || typeof numberId !== 'string') {
    throw new DomainError(403, 'Доступно действующему руководителю этого номера.')
  }
  if (typeof action.stage !== 'string' || !Object.hasOwn(stages, action.stage)) {
    throw new DomainError(400, 'Выберите этап.')
  }
  const stage = action.stage as Stage
  const event: CampusEvent = JSON.parse(String(number.event_snapshot))
  checkConfirmation(db, demo, event)
  const people = participants(action.participants, eventView(db, demo, actor).students, event.group)
  const date = stage === 'gala' || stage === 'award' ? day(action.date) : event.date
  const level = stage === 'gala' || stage === 'award' ? action.level ?? event.level : event.level
  if (typeof level !== 'string' || !levels.includes(level)) throw new DomainError(400, 'Выберите уровень мероприятия.')
  if (date < event.date) throw new DomainError(400, 'Дата не может быть раньше выступления.')
  const award = stage === 'award' ? label(action.award, 'название награды') : ''
  const previous = db.prepare(`
    SELECT student, stage, day, level, normalized FROM club_entries WHERE demo = ? AND number_id = ?
  `).all(demo, numberId)
  if (stage === 'gala' && previous.some(entry => entry.stage === stage && (entry.day !== date || entry.level !== level))) {
    throw new DomainError(409, 'Дата и уровень гала-концерта уже указаны.')
  }
  for (const { studentId } of people) {
    const history = previous.filter(row => row.student === studentId)
    if (history.some(row => row.stage === stage && row.normalized === award.toLowerCase())) {
      throw new DomainError(409, 'У студента уже есть такая запись по этому номеру.')
    }
    const required = stage === 'gala' ? 'selected' : 'cast'
    if (stage !== 'cast' && !history.some(row => row.stage === required)) {
      throw new DomainError(409, stage === 'gala' ? 'Сначала отметьте отбор на гала.' : 'Сначала подтвердите участие в номере.')
    }
  }
  if (stage === 'award') {
    savePhoto(db, demo, evidence, action.photo, people.map(p => p.studentId))
  }
  const append = db.prepare('INSERT INTO club_entries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  for (const person of people) {
    append.run(demo, numberId, person.studentId, person.role, stage, date, level, award, award.toLowerCase(), evidence, confirmedBy, now)
  }
  return true
}

function ruDate(value: string) {
  return value.split('-').reverse().join('.')
}

export function clubAchievements(db: DatabaseSync, demo: string, studentId: string): Achievement[] {
  // Отбор сам по себе не доказывает выступление на гала-концерте.
  const entries = db.prepare(`
    SELECT e.*, n.event_snapshot, n.title FROM club_entries e
    JOIN club_numbers n ON n.demo = e.demo AND n.id = e.number_id
    WHERE e.demo = ? AND e.student = ? AND e.stage <> 'selected' ORDER BY e.rowid
  `).all(demo, studentId)
  const items: Achievement[] = entries.map(row => {
    const source: CampusEvent = JSON.parse(String(row.event_snapshot))
    const award = row.stage === 'award'
    const gala = row.stage === 'gala'
    const evidenceId = String(row.evidence)
    return {
      id: evidenceId + '-' + studentId, evidenceId,
      regulation: award ? '5.9.1' : '5.9.3',
      confirmedBy: String(row.confirmed_by), confirmedAt: String(row.confirmed_at), role: String(row.role),
      event: {
        ...source, date: String(row.day), level: String(row.level), team: 'Номер «' + row.title + '»',
        title: gala ? source.title + ' · Гала-концерт' : source.title,
        award: award ? String(row.award) : gala ? 'Участие в гала-концерте' : 'Участие в номере',
        proof: award ? undefined : 'confirmation',
      },
      ...(award ? { photoId: evidenceId, points: demoAwardPoints, note: 'Демо-балл за награду. Оценку определяет комиссия.' } : {}),
    }
  })
  const members = db.prepare(`
    SELECT *, NULL AS organizer FROM club_members WHERE demo = ? AND student = ?
    UNION ALL SELECT * FROM duty_members WHERE demo = ? AND student = ?
  `).all(demo, studentId, demo, studentId)
  for (const row of members) {
    const unit = row.organizer ? String(row.organizer) : undefined
    const period = ruDate(String(row.since)) + ' – ' + ruDate(String(row.until))
    items.push({
      id: row.evidence + '-' + studentId, evidenceId: String(row.evidence),
      confirmedBy: unit ?? clubActors[0].name, confirmedAt: String(row.confirmed_at), role: String(row.role),
      event: {
        id: String(row.evidence), title: unit ? String(row.role) : 'Участие в студклубе', date: String(row.until), time: '', place: '',
        category: unit ? 'Общественная' : creative, level: 'Университетский', team: period, roles: [String(row.role)],
        organizer: unit ?? 'Студклуб', description: period, proof: 'reference',
        award: unit ? 'Справка об общественной работе' : 'Справка об участии в студклубе',
      },
    })
  }
  return items
}
