import type { Application, RequestAction } from './requests.ts'
import type { ExternalAction, ExternalState } from './external.ts'
export type { Application } from './requests.ts'
import type { EventAction, EventOptions, EventState, RegistrationOptions } from './events.ts'
import type { ClubAction, ClubState } from './club.ts'

export const brand = 'Заслуга'
export const tagline = 'Достижения, которые не потеряются'

export interface Student {
  email?: string
  code: string
  id: string
  name: string
  group: string
  department: string
}

export interface CampusEvent extends EventOptions {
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
  evidenceId?: string
  regulation?: string
  note?: string
  points?: number
  photoId?: string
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

export interface Registration extends RegistrationOptions {
  eventId: string
  studentId: string
  requested?: boolean
  achievement: Achievement | null
}

export interface Draft {
  title: string
  date: string
  category: string
}

export type Decision = 'approved' | 'rejected' | 'revision' | 'reserve'

export interface Submission extends Portfolio {
  id: number
  sentAt: string
  status: Decision | 'pending'
  comment: string
  targetId?: string
  targetType?: 'record' | 'evidence'
  decidedAt: string | null
  readAt: string | null
}

export interface Roster {
  event: CampusEvent
  evidenceId: string
  participants: { student: Student; role: string; team: string; confirmedAt: string }[]
}

export interface State extends EventState, ExternalState {
  actor: string
  club: ClubState
  clubItems: Achievement[]
  submissions: Submission[]
  students: Student[]
  events: CampusEvent[]
  registrations: Registration[] // только свои у студента, все у организатора
  drafts: Draft[] // только свои
  applications: Application[] // у студента свои, у сотрудника входящие
}

export type Action =
  | EventAction
  | ClubAction
  | { type: 'submitPgas'; period?: string; expected?: string[]; correction?: string; exclude?: string }
  | { type: 'reviewPgas'; id: number; decision: Decision; comment: string; targetId?: string; targetType?: 'record' | 'evidence' }
  | { type: 'readPgas'; id: number }
  | { type: 'switch'; actor: string }
  | { type: 'register'; eventId: string }
  | { type: 'confirm'; eventId: string; participants: Participation[]; evidence: 'sample' }
  | { type: 'draft'; draft: Draft }
  | RequestAction
  | ExternalAction
  | { type: 'requestProof'; eventId: string }
  | { type: 'reset' }

export interface Portfolio {
  period?: string
  correction?: string
  previousId?: number
  student: Student
  achievements: Achievement[]
}

export type Change = (action: Action, done: () => void) => void

export function confirmedItems(state: State): Achievement[] {
  return [...state.registrations.flatMap(r => r.achievement ? [r.achievement] : []), ...state.clubItems, ...state.externalItems]
}
