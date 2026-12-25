export const brand = 'Заслуга'
export const tagline = 'Достижения, которые не потеряются'

export interface Student {
  code: string
  id: string
  name: string
  group: string
  department: string
}

export interface CampusEvent {
  id: string
  title: string
  date: string // YYYY-MM-DD
  time: string // HH:MM
  place: string
  description: string
  organizer: string
  category: string // вид деятельности
  level: string // уровень мероприятия
  team: string // номер или команда, пусто для индивидуальных
  award: string // название документа
  proof?: 'reference' | 'confirmation' // по умолчанию грамота или диплом
  roles: string[]
}

export interface Achievement {
  id: string
  event: CampusEvent
  role: string
  confirmedBy: string
  confirmedAt: string // ISO 8601
}

export interface Participation {
  studentId: string
  role: string
}

export interface Registration {
  eventId: string
  studentId: string
  achievement: Achievement | null
}

export interface Draft {
  title: string
  date: string
  category: string
}

export interface Application {
  id: number
  studentId: string
  kind: 'enrollment'
  copies: number
  sentAt: string
  receivedAt: string | null
}

export interface State {
  actor: string // 'organizer', 'office' или id студента
  students: Student[]
  events: CampusEvent[]
  registrations: Registration[] // только свои у студента, все у организатора
  drafts: Draft[] // только свои
  applications: Application[] // у студента свои, у сотрудника входящие
}

export type Action =
  | { type: 'switch'; actor: string }
  | { type: 'register'; eventId: string }
  | { type: 'confirm'; eventId: string; participants: Participation[]; evidence: 'sample' }
  | { type: 'draft'; draft: Draft }
  | { type: 'submit'; kind: Application['kind']; copies: number }
  | { type: 'receive'; id: number }
  | { type: 'reset' }

export interface Portfolio {
  student: Student
  achievements: Achievement[]
}
