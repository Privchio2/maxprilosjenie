import { inPeriod, ordered, periods, previewIds } from '../shared/pgas.ts'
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
    CREATE TABLE IF NOT EXISTS pgas_feedback (
      submission INTEGER PRIMARY KEY REFERENCES pgas_submissions(id) ON DELETE CASCADE,
      target TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('record','evidence'))
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS current_pgas
      ON pgas_submissions(demo, student) WHERE status <> 'revision';
  `)
}

export function submissions(db: DatabaseSync, demo: string, actor: string): Submission[] {
  return db.prepare(`
    SELECT * FROM pgas_submissions LEFT JOIN pgas_feedback ON submission = id WHERE demo = ? AND (student = ? OR ? = 'commission')
    ORDER BY id DESC
  `).all(demo, actor, actor).map(row => ({
    ...JSON.parse(String(row.portfolio)), id: Number(row.id), sentAt: String(row.sent_at),
    ...(row.target ? { targetId: row.target, targetType: row.kind } : {}),
    status: String(row.status), comment: String(row.comment),
    decidedAt: row.decided_at, readAt: row.read_at,
  }))
}

export function portfolioOf(state: State, achievementId?: string, period: unknown = 'autumn', exclude?: unknown): Portfolio {
  const student = state.students.find(item => item.id === state.actor)
  if (!student) throw new DomainError(403, 'Документы доступны только студенту.')
  if (typeof period !== 'string' || !periods.some(p => p.id === period)) throw new DomainError(400, 'Выберите период кампании.')
  const latest = state.submissions[0]
  if (exclude !== undefined && (typeof exclude !== 'string' || latest?.status !== 'revision' || latest.targetId !== exclude)) {
    throw new DomainError(400, 'Исключить можно только возвращённое достижение.')
  }
  const achievements = ordered(confirmedItems(state).filter(item => achievementId !== undefined
    ? item.id === achievementId : item.id !== exclude && inPeriod(item.event.date, period)))
  if (!achievements.length) {
    if (achievementId !== undefined) throw new DomainError(404, 'Документ не найден.')
    throw new DomainError(409, 'Пока нет подтверждённых достижений.')
  }
  if (!student.name || !student.group || !student.department || achievements.some(item =>
    !item.confirmedAt || !item.event.award || !item.evidenceId)) {
    throw new DomainError(409, 'Проверьте профиль и документы. Пакет неполный.')
  }
  return { student, achievements, ...(period === 'autumn' ? {} : { period }) }
}

// Внутри одной транзакции Store. Никакие оценки, документы и ФИО из тела запроса не принимаются.
export function submitPgas(db: DatabaseSync, demo: string, state: State, action: Record<string, unknown>) {
  const portfolio = portfolioOf(state, undefined, action.period, action.exclude)
  if (action.expected !== undefined && JSON.stringify(action.expected) !== JSON.stringify(previewIds(portfolio.achievements))) {
    throw new DomainError(409, 'Состав пакета изменился. Обновите страницу и проверьте перечень.')
  }
  const last = state.submissions[0]
  if (last?.status === 'revision') {
    portfolio.previousId = last.id
    const text = typeof action.correction === 'string' ? action.correction.trim().replace(/\s+/gu, ' ') : ''
    if ((last.targetId && text.length < 3) || text.length > 500 || /\p{Cc}/u.test(text)) {
      throw new DomainError(400, 'Опишите исправление или уточнение для комиссии (3–500 символов).')
    }
    if (text) portfolio.correction = text
  }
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
  const { targetId, targetType } = action
  if (targetId !== undefined || targetType !== undefined) {
    const item = submissions(db, demo, actor).find(row => row.id === id)
    if (decision !== 'revision' || (targetType !== 'record' && targetType !== 'evidence') ||
        typeof targetId !== 'string' || !item?.achievements.some(a => a.id === targetId)) {
      throw new DomainError(400, 'Выберите запись или приложение из этой заявки.')
    }
    if (item.status !== 'pending') throw new DomainError(409, 'Решение уже принято.')
    db.prepare('INSERT INTO pgas_feedback VALUES (?, ?, ?)').run(id, targetId, targetType)
  }
  const result = db.prepare(`
    UPDATE pgas_submissions SET decided_at = ?, comment = ?, status = ?, read_at = NULL
    WHERE demo = ? AND id = ? AND (status = 'pending' OR (status = 'reserve' AND ? IN ('approved','rejected')))
  `).run(now, note, decision, demo, id, decision)
  if (!result.changes) throw new DomainError(409, 'Заявка не найдена или решение уже принято.')
}
