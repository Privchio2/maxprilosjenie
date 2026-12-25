import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { documentTypes, returnedByCommission, type ExternalFields, type ExternalRequest, type ExternalState } from '../shared/external.ts'
import { levels } from '../shared/events.ts'
import type { Achievement, Draft } from '../shared/types.ts'
import { clubPhoto, savePhoto } from './club.ts'
import { DomainError } from './errors.ts'
import { submissions } from './pgas.ts'
import { events } from './seed.ts'

export function initExternal(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS external_requests (
      demo TEXT NOT NULL, student TEXT NOT NULL, normalized TEXT NOT NULL, date TEXT NOT NULL,
      id TEXT NOT NULL, details TEXT NOT NULL CHECK(json_valid(details)), photo_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','revision','approved')),
      viewed INTEGER NOT NULL DEFAULT 0, comment TEXT NOT NULL DEFAULT '', decided_at TEXT,
      PRIMARY KEY(demo, student, normalized, date), UNIQUE(demo, id),
      FOREIGN KEY(demo, student, normalized, date) REFERENCES drafts(demo, student, normalized, date)
        ON DELETE CASCADE ON UPDATE CASCADE,
      FOREIGN KEY(demo, photo_id) REFERENCES club_photos(demo, id) ON DELETE CASCADE
    ) STRICT;
  `)
}

export function externalState(db: DatabaseSync, demo: string, actor: string): ExternalState {
  const rows = db.prepare(`
    SELECT * FROM external_requests WHERE demo = ? AND (student = ? OR ? = 'reviewer')
    ORDER BY status = 'pending' DESC, rowid DESC
  `).all(demo, actor, actor)
  const external = rows.map((row): ExternalRequest => {
    const visible = row.student === actor || (row.status === 'pending' && row.viewed === 1)
    return {
      ...JSON.parse(String(row.details)), studentId: String(row.student), id: String(row.id),
      status: String(row.status), comment: String(row.comment),
      ...(visible ? { photo: 'data:image/jpeg;base64,' + clubPhoto(db, demo, String(row.photo_id)).toString('base64') } : {}),
    }
  })
  return { external, externalItems: externalItems(db, demo, actor) }
}

export function externalItems(db: DatabaseSync, demo: string, actor: string): Achievement[] {
  const rows = db.prepare(`
    SELECT id, details, photo_id, decided_at FROM external_requests
    WHERE demo = ? AND student = ? AND status = 'approved' ORDER BY rowid
  `).all(demo, actor)
  return rows.map(row => {
    const { draft, role, organizer, level, documentType, result }: ExternalFields = JSON.parse(String(row.details))
    return {
      id: String(row.id), evidenceId: String(row.id), photoId: String(row.photo_id), role,
      confirmedAt: String(row.decided_at), confirmedBy: 'Ответственный за внешние достижения',
      event: {
        ...draft, id: String(row.id), organizer, level, roles: [role], time: '', place: '', team: '',
        award: documentType + ' · ' + result, description: 'Внешнее достижение',
      },
    }
  })
}

export function parseDraft(value: unknown): Draft {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new DomainError(400, 'Заполните черновик.')
  const { date, category, title: name } = value as Partial<Draft>
  const title = typeof name === 'string' ? name.normalize().trim().replace(/\s+/gu, ' ') : ''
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

function field(value: unknown, label: string) {
  const text = typeof value === 'string' ? value.normalize().trim().replace(/\s+/gu, ' ') : ''
  if (text.length < 2 || text.length > 48 || /\p{Cc}/u.test(text)) {
    throw new DomainError(400, 'Укажите ' + label + ' от 2 до 48 символов.')
  }
  return text
}

// Вызывается внутри транзакции Store. Меняем id запроса при каждой отправке,
// чтобы решение из старой вкладки не применилось к исправленному документу.
function send(db: DatabaseSync, demo: string, actor: string, action: Record<string, unknown>) {
  const draft = parseDraft(action.draft)
  const { documentType, level, previousId } = action
  if (!documentTypes.some(item => item === documentType) || typeof level !== 'string' || !levels.includes(level)) {
    throw new DomainError(400, 'Выберите тип документа и уровень события.')
  }
  const details = JSON.stringify({
    draft, documentType, level, organizer: field(action.organizer, 'организатора'),
    role: field(action.role, 'свою роль'), result: field(action.result, 'результат'),
  })
  const { title, date, category } = draft
  const key = title.toLowerCase()
  let oldPhoto: string | undefined
  if (previousId !== undefined) {
    const old = typeof previousId === 'string' && db.prepare(`
      SELECT * FROM external_requests WHERE demo = ? AND student = ? AND id = ?
    `).get(demo, actor, previousId)
    if (!old || (old.status !== 'revision' && !(old.status === 'approved' &&
        returnedByCommission(submissions(db, demo, actor)[0], String(old.id))))) {
      throw new DomainError(409, 'Исправления доступны только после возврата документа.')
    }
    oldPhoto = String(old.photo_id)
    const update = db.prepare(`
      UPDATE OR IGNORE drafts SET title = ?, normalized = ?, date = ?, category = ?
      WHERE demo = ? AND student = ? AND normalized = ? AND date = ?
    `).run(title, key, date, category, demo, actor, old.normalized, old.date)
    if (!update.changes) throw new DomainError(409, 'Такой черновик уже есть в профиле.')
  } else {
    const source = db.prepare(`
      SELECT 1 FROM drafts WHERE demo = ? AND student = ? AND title = ? AND date = ? AND category = ?
    `).get(demo, actor, title, date, category)
    if (!source) throw new DomainError(404, 'Сохраните черновик в своём профиле.')
  }
  const id = 'external-' + randomUUID()
  // Старые фото остаются по прежним ключам для уже поданных пакетов.
  const photoId = oldPhoto && action.photo === undefined ? oldPhoto : id
  if (photoId === id) savePhoto(db, demo, id, action.photo, [actor], oldPhoto)
  const saved = db.prepare(`
    INSERT INTO external_requests (demo, student, normalized, date, id, details, photo_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(demo, student, normalized, date) DO UPDATE SET
      id = excluded.id, details = excluded.details, photo_id = excluded.photo_id,
      status = 'pending', viewed = 0, comment = '', decided_at = NULL
    WHERE id = ?
  `).run(demo, actor, key, date, id, details, photoId, previousId === undefined ? null : String(previousId))
  if (!saved.changes) throw new DomainError(409, 'Черновик уже отправлен.')
}

export function handleExternal(db: DatabaseSync, demo: string, actor: string, action: Record<string, unknown>, isStudent: boolean): boolean {
  if (action.type === 'submitExternal') {
    if (!isStudent) throw new DomainError(403, 'Внешнее достижение отправляет студент.')
    send(db, demo, actor, action)
    return true
  }
  if (action.type !== 'viewExternal' && action.type !== 'reviewExternal') return false
  if (actor !== 'reviewer') throw new DomainError(403, 'Документ проверяет ответственный.')
  const { id, decision } = action
  if (typeof id !== 'string') throw new DomainError(400, 'Выберите документ.')
  if (action.type === 'viewExternal') {
    const result = db.prepare(`
      UPDATE external_requests SET viewed = 1 WHERE demo = ? AND id = ? AND status = 'pending'
    `).run(demo, id)
    if (!result.changes) throw new DomainError(409, 'Запрос уже изменился.')
    return true
  }
  const comment = typeof action.comment === 'string' ? action.comment.trim().replace(/\s+/gu, ' ') : ''
  if (decision !== 'approved' && decision !== 'revision') throw new DomainError(400, 'Выберите решение.')
  if (comment.length > 500 || /\p{Cc}/u.test(comment) || (decision === 'revision' && comment.length < 3)) {
    throw new DomainError(400, 'Укажите причину возврата от 3 до 500 символов.')
  }
  const result = db.prepare(`
    UPDATE external_requests SET status = ?, comment = ?, decided_at = ?
    WHERE demo = ? AND id = ? AND status = 'pending' AND viewed = 1
  `).run(decision, comment, new Date().toISOString(), demo, id)
  if (!result.changes) throw new DomainError(409, 'Откройте фото актуальной версии перед решением.')
  return true
}
