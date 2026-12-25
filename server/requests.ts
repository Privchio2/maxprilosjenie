import type { DatabaseSync } from 'node:sqlite'
import { routes, terms, type Application } from '../shared/requests.ts'
import { DomainError } from './errors.ts'
import { eventView } from './events.ts'

export function initRequests(db: DatabaseSync) {
  // В старой схеме CHECK разрешал только enrollment. Сохраняем номера и квитанции.
  db.exec('SAVEPOINT request_schema')
  try {
    const columns = db.prepare('PRAGMA table_info(applications)').all()
    const legacy = columns.length > 0 && !columns.some(column => column.name === 'status')
    if (legacy) db.exec('ALTER TABLE applications RENAME TO applications_legacy')
    db.exec(`
      CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        demo TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
        student TEXT NOT NULL,
        applicant TEXT,
        kind TEXT NOT NULL CHECK (kind IN ('enrollment', 'period')),
        term TEXT,
        copies INTEGER NOT NULL CHECK (copies BETWEEN 1 AND 3),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','received','revision','ready','issued')),
        comment TEXT NOT NULL DEFAULT '',
        sent_at TEXT NOT NULL, received_at TEXT, ready_at TEXT, issued_at TEXT, document TEXT,
        CHECK ((kind = 'enrollment' AND term IS NULL) OR
               (kind = 'period' AND term IS NOT NULL AND term IN ('spring','autumn')))
      ) STRICT;
    `)
    if (legacy) db.exec(`
      INSERT INTO applications (id, demo, student, kind, copies, sent_at, received_at, status)
      SELECT id, demo, student, kind, copies, sent_at, received_at,
             CASE WHEN received_at IS NULL THEN 'pending' ELSE 'received' END
        FROM applications_legacy;
      DROP TABLE applications_legacy;
    `)
    db.exec('CREATE INDEX IF NOT EXISTS request_inbox ON applications(demo, student, kind)')
    db.exec('RELEASE request_schema')
  } catch (error) {
    db.exec('ROLLBACK TO request_schema; RELEASE request_schema')
    throw error
  }
}

function profile(db: DatabaseSync, demo: string, studentId: string) {
  const person = eventView(db, demo, 'office').students.find(item => item.id === studentId)
  if (!person) throw new DomainError(400, 'Выберите демо-профиль студента.')
  const { name, group, department } = person
  return { name, group, department }
}

export function applicationsFor(db: DatabaseSync, demo: string, actor: string): Application[] {
  return db.prepare(`
    SELECT id, student AS studentId, applicant, kind, term, copies, status, comment,
           sent_at AS sentAt, received_at AS receivedAt, ready_at AS readyAt,
           issued_at AS issuedAt, document
      FROM applications
     WHERE demo = ? AND (student = ? OR ? = 'office')
     ORDER BY sent_at DESC, id DESC
  `).all(demo, actor, actor).map(row => ({
    ...row,
    applicant: row.applicant ? JSON.parse(String(row.applicant)) : profile(db, demo, String(row.studentId)),
  } as Application))
}

function fields(action: Record<string, unknown>, kind: unknown) {
  const { term, copies } = action
  if (typeof copies !== 'number' || ![1, 2, 3].includes(copies)) {
    throw new DomainError(400, 'Выберите от 1 до 3 экземпляров.')
  }
  if (kind === 'enrollment' && term == null) return { copies, term: null }
  if (kind === 'period' && (term === 'spring' || term === 'autumn')) return { copies, term }
  throw new DomainError(400, 'Проверьте вид справки и семестр.')
}

function certificate(item: Application, now: string) {
  const { name, group, department } = item.applicant
  const issued = new Date(now).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })
  const content = item.term
    ? ['Справка о периоде обучения', terms[item.term],
       ...(item.term === 'spring'
         ? ['Основы программирования — отлично', 'Иностранный язык — зачтено']
         : ['Алгоритмы — отлично', 'Линейная алгебра — хорошо'])]
    : ['Справка по месту требования', 'Подтверждаем обучение в указанной группе на дату выдачи.']
  return [
    'ДЕМО · Все данные вымышлены. Документ не имеет юридической силы.',
    routes[item.kind] + ' · № ' + item.id + ' от ' + issued,
    name + ' · ' + group, department, '', ...content,
  ].join('\n')
}

// Store вызывает обработчик внутри BEGIN IMMEDIATE, включая проверку текущей демо-роли.
export function handleRequest(
  db: DatabaseSync, demo: string, actor: string, action: Record<string, unknown>, isStudent: boolean,
) {
  const { type, id } = action
  const fromStudent = type === 'submit' || type === 'resubmit'
  if (fromStudent ? !isStudent : actor !== 'office') {
    throw new DomainError(403, 'Это действие недоступно в вашей роли.')
  }
  const now = new Date().toISOString()
  if (type === 'submit') {
    const { kind } = action
    const { term, copies } = fields(action, kind)
    const active = db.prepare(`
      SELECT id FROM applications WHERE demo = ? AND student = ? AND kind = ? AND status != 'issued'
    `).get(demo, actor, String(kind))
    if (active) throw new DomainError(409, 'По этой справке уже есть открытое заявление.')
    db.prepare(`
      INSERT INTO applications (demo, student, applicant, kind, term, copies, sent_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(demo, actor, JSON.stringify(profile(db, demo, actor)), String(kind), term, copies, now)
    return
  }
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) {
    throw new DomainError(400, 'Не указан номер заявления.')
  }
  const item = applicationsFor(db, demo, actor).find(row => row.id === id)
  if (!item) throw new DomainError(409, 'Заявление не найдено.')
  if (type === 'receive' && item.status === 'pending') {
    db.prepare("UPDATE applications SET status = 'received', received_at = ? WHERE demo = ? AND id = ?")
      .run(now, demo, id)
    return
  }
  if (type === 'returnRequest' && item.status === 'received') {
    const comment = typeof action.comment === 'string' ? action.comment.trim().replace(/\s+/g, ' ') : ''
    if (!comment || comment.length > 300 || /\p{Cc}/u.test(comment)) {
      throw new DomainError(400, 'Укажите, что исправить, до 300 символов.')
    }
    db.prepare("UPDATE applications SET status = 'revision', comment = ? WHERE demo = ? AND id = ?")
      .run(comment, demo, id)
    return
  }
  if (type === 'resubmit' && item.status === 'revision') {
    const { copies, term } = fields(action, item.kind)
    const applicant = profile(db, demo, actor)
    if (copies === item.copies && term === item.term && JSON.stringify(applicant) === JSON.stringify(item.applicant)) {
      throw new DomainError(400, 'Сначала исправьте данные заявления.')
    }
    db.prepare(`
      UPDATE applications SET status = 'pending', applicant = ?, copies = ?, term = ?, sent_at = ?, received_at = NULL
      WHERE demo = ? AND student = ? AND id = ?
    `).run(JSON.stringify(applicant), copies, term, now, demo, actor, id)
    return
  }
  if (type === 'readyRequest' && item.status === 'received') {
    db.prepare("UPDATE applications SET status = 'ready', ready_at = ? WHERE demo = ? AND id = ?")
      .run(now, demo, id)
    return
  }
  if (type === 'issueRequest' && item.status === 'ready') {
    db.prepare("UPDATE applications SET status = 'issued', issued_at = ?, document = ? WHERE demo = ? AND id = ?")
      .run(now, certificate(item, now), demo, id)
    return
  }
  throw new DomainError(409, 'Статус заявления не позволяет выполнить это действие.')
}
