import { initRequests, applicationsFor, handleRequest } from './requests.ts'
import { initExternal, externalState, handleExternal, parseDraft } from './external.ts'
import { DatabaseSync } from 'node:sqlite'
import type { CampusEvent, Portfolio, Registration, Roster, State } from '../shared/types.ts'
import { events, students } from './seed.ts'
import { clubActors } from '../shared/club.ts'
import { clubAchievements, clubPhoto, clubView, handleClubAction, initClub } from './club.ts'
import { checkConfirmation, eventView, handleEventAction, initEvents, registrationOptions } from './events.ts'
import { initPgas, portfolioOf, processPgas, submissions, submitPgas } from './pgas.ts'
import { DomainError } from './errors.ts'
export { DomainError } from './errors.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function findEvent(events: CampusEvent[], id: unknown): CampusEvent {
  const event = events.find(item => item.id === id)
  if (!event) throw new DomainError(404, 'Событие не найдено.')
  return event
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
      CREATE TABLE IF NOT EXISTS evidence_requests (
        demo TEXT NOT NULL, event TEXT NOT NULL, student TEXT NOT NULL,
        PRIMARY KEY (demo, event, student),
        FOREIGN KEY (demo, event, student) REFERENCES registrations(demo, event, student) ON DELETE CASCADE
      ) STRICT;
      CREATE TABLE IF NOT EXISTS drafts (
        demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
        student TEXT NOT NULL,
        title TEXT NOT NULL,
        normalized TEXT NOT NULL,
        date TEXT NOT NULL,
        category TEXT NOT NULL,
        PRIMARY KEY (demo, student, normalized, date)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS roster_students (
        demo TEXT NOT NULL, event TEXT NOT NULL, student TEXT NOT NULL, profile TEXT NOT NULL,
        PRIMARY KEY (demo, event, student),
        FOREIGN KEY (demo, event, student) REFERENCES registrations(demo, event, student) ON DELETE CASCADE
      ) STRICT;
    `)
    initEvents(this.db)
    initClub(this.db)
    initPgas(this.db)
    initRequests(this.db)
    initExternal(this.db)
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
    const { students, events, extra } = eventView(this.db, demo, actor)
    const rows = this.db.prepare(`
      SELECT event, student, role, confirmed_at,
        EXISTS (SELECT 1 FROM evidence_requests r WHERE r.demo = reg.demo AND r.event = reg.event AND r.student = reg.student) requested
      FROM registrations reg
      WHERE demo = ? AND (student = ? OR ? = 'organizer')
      ORDER BY rowid
    `).all(demo, actor, actor)
    const registrations: Registration[] = rows.map(row => {
      const event = findEvent(events, row.event)
      const studentId = String(row.student)
      const options = registrationOptions(this.db, demo, event.id, studentId)
      return {
        ...options,
        ...(row.requested && !row.confirmed_at ? { requested: true } : {}),
        eventId: event.id,
        studentId,
        achievement: row.confirmed_at === null ? null : {
          id: `${event.id}-${studentId}`,
          evidenceId: 'DOC-' + event.id,
          event: options.teamName ? { ...event, team: options.teamName } : event,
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
    const applications = applicationsFor(this.db, demo, actor)
    return {
      actor, students, events, registrations, drafts, applications, ...extra, ...externalState(this.db, demo, actor),
      submissions: submissions(this.db, demo, actor),
      club: clubView(this.db, demo, actor),
      clubItems: clubAchievements(this.db, demo, actor),
    }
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
          const allowed = ['organizer', 'office', 'reviewer', 'commission', ...clubActors.map(a => a.id), ...students.map(s => s.id)]
          if (typeof next !== 'string' || !allowed.includes(next)) {
            throw new DomainError(400, 'Выберите демо-профиль.')
          }
          this.db.prepare('UPDATE demos SET actor = ? WHERE id = ?').run(next, demo)
          return this.snapshot(demo, next)
        }
        case 'reset':
          this.db.prepare('DELETE FROM demos WHERE id = ?').run(demo)
          return this.snapshot(demo, this.init(demo))
        case 'submitPgas':
          submitPgas(this.db, demo, this.snapshot(demo, actor), action)
          break
        case 'readPgas':
        case 'reviewPgas':
          processPgas(this.db, demo, actor, action)
          break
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
        case 'submit':
        case 'receive':
        case 'returnRequest':
        case 'resubmit':
        case 'readyRequest':
        case 'issueRequest':
          handleRequest(this.db, demo, actor, action, isStudent)
          break
        case 'requestProof': {
          if (!isStudent) throw new DomainError(403, 'Запрос доступен студенту.')
          const event = findEvent(eventView(this.db, demo, actor).events, action.eventId)
          const result = this.db.prepare(`
            INSERT OR IGNORE INTO evidence_requests
            SELECT demo, event, student FROM registrations
            WHERE demo = ? AND event = ? AND student = ? AND confirmed_at IS NULL
          `).run(demo, event.id, actor)
          if (!result.changes) throw new DomainError(409, 'Нужна запись на событие без подтверждения и открытого запроса.')
          break
        }
        case 'confirm':
          if (actor !== 'organizer') throw new DomainError(403, 'Участие подтверждает организатор.')
          this.confirm(demo, findEvent(eventView(this.db, demo, actor).events, action.eventId), action.participants, action.evidence)
          break
        default:
          if (!handleEventAction(this.db, demo, actor, action) &&
              !handleExternal(this.db, demo, actor, action, isStudent) && !handleClubAction(this.db, demo, actor, action)) {
            throw new DomainError(400, 'Неизвестное действие.')
          }
      }
      return this.snapshot(demo, actor)
    })
  }

  private confirm(demo: string, event: CampusEvent, participants: unknown, evidence: unknown) {
    checkConfirmation(this.db, demo, event)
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
    const profiles = eventView(this.db, demo, 'organizer').students
    const save = this.db.prepare('INSERT INTO roster_students VALUES (?, ?, ?, ?)')
    for (const participant of participants) {
      if (!isRecord(participant) || typeof participant.studentId !== 'string'
        || typeof participant.role !== 'string' || !event.roles.includes(participant.role)) {
        throw new DomainError(400, 'Укажите участника и его роль на событии.')
      }
      const { captain } = registrationOptions(this.db, demo, event.id, participant.studentId)
      if (captain !== undefined && participant.role !== (captain ? 'Капитан' : 'Участник')) {
        throw new DomainError(400, 'Роль в команде должна совпадать с заявкой.')
      }
      const result = update.run(participant.role, evidence, now, demo, event.id, participant.studentId)
      if (!result.changes) throw new DomainError(409, 'Участник не записан или уже получил подтверждение.')
      save.run(demo, event.id, participant.studentId, JSON.stringify(profiles.find(s => s.id === participant.studentId)))
    }
  }

  roster(demo: string, actor: string, eventId: string): Roster {
    const state = this.state(demo)
    checkActor(state.actor, actor)
    if (actor !== 'organizer') throw new DomainError(403, 'Ведомость доступна организатору.')
    const event = findEvent(state.events, eventId)
    const saved = this.db.prepare('SELECT profile FROM roster_students WHERE demo = ? AND event = ? AND student = ?')
    const participants = state.registrations.flatMap(({ studentId, achievement }) => {
      if (!achievement || achievement.event.id !== eventId) return []
      const row = saved.get(demo, eventId, studentId)
      const student = row ? JSON.parse(String(row.profile)) : state.students.find(s => s.id === studentId)
      return [{ student, team: achievement.event.team, role: achievement.role, confirmedAt: achievement.confirmedAt }]
    })
    if (!participants.length) throw new DomainError(409, 'Ещё никто не отмечен.')
    return { event, evidenceId: 'DOC-' + event.id, participants }
  }

  portfolio(demo: string, actor: string, achievementId?: string, period?: string, exclude?: string): Portfolio {
    const state = this.state(demo)
    checkActor(state.actor, actor)
    return portfolioOf(state, achievementId, period, exclude)
  }

  submitted(demo: string, actor: string, id: number): Portfolio {
    const state = this.state(demo)
    checkActor(state.actor, actor)
    const item = state.submissions.find(row => row.id === id)
    if (!item) throw new DomainError(404, 'Заявка не найдена.')
    return {
      student: item.student, achievements: item.achievements,
      ...(item.period && { period: item.period }), ...(item.previousId && { previousId: item.previousId }),
      ...(item.correction && { correction: item.correction }),
    }
  }

  // Вызывается только для фотографий из уже авторизованного пакета. Прямого URL у фото нет.
  photos(demo: string, portfolio: Portfolio) {
    const ids = new Set(portfolio.achievements.map(item => item.photoId))
    return (id: string) => {
      if (!ids.has(id)) throw new DomainError(404, 'Фото не найдено.')
      return clubPhoto(this.db, demo, id)
    }
  }
}
