import type { DatabaseSync } from 'node:sqlite'
import { confirmedItems, type Portfolio, type State, type Submission } from '../shared/types.ts'
import { DomainError } from './errors.ts'

export function initPgas(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pgas_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
      student TEXT NOT NULL,
      portfolio TEXT NOT NULL CHECK (json_valid(portfolio)),
      sent_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','approved','revision','rejected','reserve')),
      comment TEXT NOT NULL DEFAULT '',
      decided_at TEXT, read_at TEXT
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS current_pgas
      ON pgas_submissions(demo, student) WHERE status <> 'revision';
  `)
}

export function submissions(db: DatabaseSync, demo: string, actor: string): Submission[] {
  return db.prepare(`
    SELECT * FROM pgas_submissions WHERE demo = ? AND (student = ? OR ? = 'commission')
    ORDER BY id DESC
  `).all(demo, actor, actor).map(row => ({
    ...JSON.parse(String(row.portfolio)), id: Number(row.id), sentAt: String(row.sent_at),
    status: String(row.status), comment: String(row.comment),
    decidedAt: row.decided_at, readAt: row.read_at,
  }))
}

export function portfolioOf(state: State, achievementId?: string): Portfolio {
  const student = state.students.find(item => item.id === state.actor)
  if (!student) throw new DomainError(403, 'Документы доступны только студенту.')
  const achievements = confirmedItems(state).filter(item => achievementId === undefined || item.id === achievementId)
  if (!achievements.length) {
    if (achievementId !== undefined) throw new DomainError(404, 'Документ не найден.')
    throw new DomainError(409, 'Пока нет подтверждённых достижений.')
  }
  return { student, achievements }
}

// Внутри одной транзакции Store. Никакие оценки, документы и ФИО из тела запроса не принимаются.
export function submitPgas(db: DatabaseSync, demo: string, state: State) {
  const portfolio = portfolioOf(state)
  // Для решения достаточно учебного идентификатора. Уведомления привязаны к student.id.
  const { email: _email, ...student } = portfolio.student
  const result = db.prepare(`
    INSERT INTO pgas_submissions (demo, student, portfolio, sent_at) VALUES (?, ?, ?, ?)
    ON CONFLICT DO NOTHING
  `).run(demo, state.actor, JSON.stringify({ ...portfolio, student }), new Date().toISOString())
  if (!result.changes) throw new DomainError(409, 'Пакет уже отправлен. Повторная подача возможна после возврата.')
}

export function processPgas(db: DatabaseSync, demo: string, actor: string, action: Record<string, unknown>) {
  const { id, decision, comment } = action
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) {
    throw new DomainError(400, 'Выберите заявку.')
  }
  const now = new Date().toISOString()
  if (action.type === 'readPgas') {
    const result = db.prepare(`
      UPDATE pgas_submissions SET read_at = ?
      WHERE demo = ? AND id = ? AND student = ? AND decided_at IS NOT NULL AND read_at IS NULL
    `).run(now, demo, id, actor)
    if (!result.changes) throw new DomainError(409, 'Новых уведомлений по этой заявке нет.')
    return
  }
  if (actor !== 'commission') throw new DomainError(403, 'Решение принимает комиссия.')
  if (typeof decision !== 'string' || !['approved', 'revision', 'rejected', 'reserve'].includes(decision)) {
    throw new DomainError(400, 'Выберите решение комиссии.')
  }
  const note = typeof comment === 'string' ? comment.trim().replace(/\s+/gu, ' ') : ''
  if (note.length > 500 || /\p{Cc}/u.test(note) ||
      ((decision === 'revision' || decision === 'rejected') && note.length < 3)) {
    throw new DomainError(400, 'Укажите причину решения от 3 до 500 символов.')
  }
  const result = db.prepare(`
    UPDATE pgas_submissions SET decided_at = ?, comment = ?, status = ?, read_at = NULL
    WHERE demo = ? AND id = ? AND (status = 'pending' OR (status = 'reserve' AND ? IN ('approved','rejected')))
  `).run(now, note, decision, demo, id, decision)
  if (!result.changes) throw new DomainError(409, 'Заявка не найдена или решение уже принято.')
}
