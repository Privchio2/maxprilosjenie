import { DatabaseSync } from 'node:sqlite'
import type { Application, CampusEvent, Draft, Portfolio, Registration, State } from '../shared/types.ts'
import { events, students } from './seed.ts'

export class DomainError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function findEvent(id: unknown): CampusEvent {
  const event = events.find(item => item.id === id)
  if (!event) throw new DomainError(404, 'Событие не найдено.')
  return event
}

function parseDraft(value: unknown): Draft {
  if (!isRecord(value)) throw new DomainError(400, 'Заполните черновик.')
  const { date, category } = value
  const title = typeof value.title === 'string' ? value.title.normalize().trim().replace(/\s+/gu, ' ') : ''
  if (title.length < 2 || title.length > 100 || /\p{Cc}/u.test(title)) {
    throw new DomainError(400, 'Укажите название от 2 до 100 символов.')
  }
  if (typeof date !== 'string' || !/^2026-(09|10|11|12)-\d{2}$/.test(date)
    || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
    throw new DomainError(400, 'Выберите дату с 1 сентября по 31 декабря 2026 года.')
  }
  if (typeof category !== 'string' || !events.some(event => event.category === category)) {
    throw new DomainError(400, 'Выберите вид деятельности.')
  }
  return { title, date, category }
}

function checkActor(current: string, expected: string) {
  if (current !== expected) {
    throw new DomainError(409, 'Демо-профиль изменился. Обновите страницу.')
  }
}

export class Store {
  private db: DatabaseSync

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS demos (
        id TEXT PRIMARY KEY, actor TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS registrations (
        demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
        event TEXT NOT NULL,
        student TEXT NOT NULL,
        role TEXT,
        evidence TEXT,
        confirmed_at TEXT,
        PRIMARY KEY (demo, event, student),
        CHECK (
          (role IS NULL AND evidence IS NULL AND confirmed_at IS NULL) OR
          (role IS NOT NULL AND evidence IS 'sample' AND confirmed_at IS NOT NULL)
        )
      ) STRICT;
      CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
        student TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind = 'enrollment'),
        copies INTEGER NOT NULL CHECK (copies BETWEEN 1 AND 3),
        sent_at TEXT NOT NULL,
        received_at TEXT
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS one_pending_request
        ON applications(demo, student, kind) WHERE received_at IS NULL;
      CREATE TABLE IF NOT EXISTS drafts (
        demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
        student TEXT NOT NULL,
        title TEXT NOT NULL,
        normalized TEXT NOT NULL,
        date TEXT NOT NULL,
        category TEXT NOT NULL,
        PRIMARY KEY (demo, student, normalized, date)
      ) STRICT;
    `)
  }

  close() {
    this.db.close()
  }

  // Смена роли, сброс и подтверждение состава команды выполняются целиком.
  private transaction(fn: () => State): State {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private init(demo: string): string {
    const row = this.db.prepare('SELECT actor FROM demos WHERE id = ?').get(demo)
    if (row) return String(row.actor)
    this.db.prepare('INSERT INTO demos VALUES (?, ?)').run(demo, students[0].id)
    const register = this.db.prepare('INSERT INTO registrations (demo, event, student) VALUES (?, ?, ?)')
    for (const student of students.slice(1)) register.run(demo, events[0].id, student.id)
    return students[0].id
  }

  private snapshot(demo: string, actor: string): State {
    const rows = this.db.prepare(`
      SELECT event, student, role, confirmed_at FROM registrations
      WHERE demo = ? AND (student = ? OR ? = 'organizer')
      ORDER BY rowid
    `).all(demo, actor, actor)
    const registrations: Registration[] = rows.map(row => {
      const event = findEvent(row.event)
      const studentId = String(row.student)
      return {
        eventId: event.id,
        studentId,
        achievement: row.confirmed_at === null ? null : {
          id: `${event.id}-${studentId}`,
          event,
          role: String(row.role),
          confirmedBy: event.organizer,
          confirmedAt: String(row.confirmed_at),
        },
      }
    })
    const drafts = this.db.prepare(`
      SELECT title, date, category FROM drafts WHERE demo = ? AND student = ? ORDER BY rowid DESC
    `).all(demo, actor).map(row => ({
      title: String(row.title), date: String(row.date), category: String(row.category),
    }))
    const applications: Application[] = this.db.prepare(`
      SELECT id, student, kind, copies, sent_at, received_at FROM applications
      WHERE demo = ? AND (student = ? OR ? = 'office') ORDER BY id DESC
    `).all(demo, actor, actor).map(row => ({
      id: Number(row.id), studentId: String(row.student), kind: row.kind as Application['kind'],
      copies: Number(row.copies), sentAt: String(row.sent_at),
      receivedAt: row.received_at === null ? null : String(row.received_at),
    }))
    return { actor, students, events, registrations, drafts, applications }
  }

  state(demo: string): State {
    return this.transaction(() => this.snapshot(demo, this.init(demo)))
  }

  act(demo: string, actor: string, action: unknown): State {
    return this.transaction(() => {
      checkActor(this.init(demo), actor)
      if (!isRecord(action)) throw new DomainError(400, 'Некорректное действие.')
      const isStudent = students.some(s => s.id === actor)
      switch (action.type) {
        case 'switch': {
          const next = action.actor
          if (typeof next !== 'string' || (next !== 'organizer' && next !== 'office' && !students.some(s => s.id === next))) {
            throw new DomainError(400, 'Выберите демо-профиль.')
          }
          this.db.prepare('UPDATE demos SET actor = ? WHERE id = ?').run(next, demo)
          return this.snapshot(demo, next)
        }
        case 'reset':
          this.db.prepare('DELETE FROM demos WHERE id = ?').run(demo)
          return this.snapshot(demo, this.init(demo))
        case 'register': {
          if (!isStudent) throw new DomainError(403, 'Записаться может только студент.')
          const event = findEvent(action.eventId)
          const result = this.db.prepare(`
            INSERT INTO registrations (demo, event, student) VALUES (?, ?, ?) ON CONFLICT DO NOTHING
          `).run(demo, event.id, actor)
          if (!result.changes) throw new DomainError(409, 'Вы уже записаны на это событие.')
          break
        }
        case 'draft': {
          if (!isStudent) throw new DomainError(403, 'Черновики доступны только студентам.')
          const { title, date, category } = parseDraft(action.draft)
          const result = this.db.prepare(`
            INSERT INTO drafts (demo, student, title, normalized, date, category)
            VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING
          `).run(demo, actor, title, title.toLowerCase(), date, category)
          if (!result.changes) throw new DomainError(409, 'Такой черновик уже есть в профиле.')
          break
        }
        case 'submit': {
          if (!isStudent) throw new DomainError(403, 'Заявление доступно только студенту.')
          const { kind, copies } = action
          if (kind !== 'enrollment' || typeof copies !== 'number' || ![1, 2, 3].includes(copies)) {
            throw new DomainError(400, 'Выберите справку и количество экземпляров от 1 до 3.')
          }
          const result = this.db.prepare(`
            INSERT INTO applications (demo, student, kind, copies, sent_at) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT DO NOTHING
          `).run(demo, actor, kind, copies, new Date().toISOString())
          if (!result.changes) throw new DomainError(409, 'Заявление уже ожидает приёма.')
          break
        }
        case 'receive': {
          if (actor !== 'office') throw new DomainError(403, 'Приём подтверждает сотрудник.')
          const id = action.id
          if (typeof id !== 'number' || !Number.isSafeInteger(id)) {
            throw new DomainError(400, 'Не указан номер заявления.')
          }
          const result = this.db.prepare(`
            UPDATE applications SET received_at = ? WHERE demo = ? AND id = ? AND received_at IS NULL
          `).run(new Date().toISOString(), demo, id)
          if (!result.changes) throw new DomainError(409, 'Заявление не найдено или уже принято.')
          break
        }
        case 'confirm':
          if (actor !== 'organizer') throw new DomainError(403, 'Участие подтверждает организатор.')
          this.confirm(demo, findEvent(action.eventId), action.participants, action.evidence)
          break
        default:
          throw new DomainError(400, 'Неизвестное действие.')
      }
      return this.snapshot(demo, actor)
    })
  }

  private confirm(demo: string, event: CampusEvent, participants: unknown, evidence: unknown) {
    if (evidence !== 'sample') throw new DomainError(400, 'Прикрепите демо-документ.')
    if (!Array.isArray(participants) || !participants.length || participants.length > students.length) {
      throw new DomainError(400, 'Выберите участников из списка.')
    }
    // Один образец на событие, отдельные роль и подтверждение для каждого получателя.
    const update = this.db.prepare(`
      UPDATE registrations SET role = ?, evidence = ?, confirmed_at = ?
      WHERE demo = ? AND event = ? AND student = ? AND confirmed_at IS NULL
    `)
    const now = new Date().toISOString()
    for (const participant of participants) {
      if (!isRecord(participant) || typeof participant.studentId !== 'string'
        || typeof participant.role !== 'string' || !event.roles.includes(participant.role)) {
        throw new DomainError(400, 'Укажите участника и его роль на событии.')
      }
      const result = update.run(participant.role, evidence, now, demo, event.id, participant.studentId)
      if (!result.changes) throw new DomainError(409, 'Участник не записан или уже получил подтверждение.')
    }
  }

  portfolio(demo: string, actor: string, achievementId?: string): Portfolio {
    const state = this.state(demo)
    checkActor(state.actor, actor)
    const student = students.find(item => item.id === actor)
    if (!student) throw new DomainError(403, 'Документы доступны только студенту.')
    const achievements = state.registrations.flatMap(({ achievement }) =>
      achievement && (achievementId === undefined || achievement.id === achievementId) ? [achievement] : [])
    if (!achievements.length) {
      if (achievementId !== undefined) throw new DomainError(404, 'Документ не найден.')
      throw new DomainError(409, 'Пока нет подтверждённых достижений.')
    }
    return { student, achievements }
  }
}
