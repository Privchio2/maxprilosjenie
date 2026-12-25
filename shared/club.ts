import type { Participation } from './types.ts'

export const clubActors = [
  { id: 'club', name: 'Руководитель студклуба' },
  { id: 'director-1', name: 'Вера Майская' },
  { id: 'director-2', name: 'Ян Снежный' },
]
export const duties = [
  { role: 'Староста группы', organizer: 'Студенческий совет' },
  { role: 'Куратор группы', organizer: 'Совет кураторов' },
  { role: 'Представитель профсоюза', organizer: 'Профсоюз' },
]
export const creative = 'Культурно-творческая'
export const demoAwardPoints = 1
export const photoLimit = 1_000_000
export const photoSide = 1600
export const stages = {
  cast: 'Участие',
  selected: 'Отбор на гала',
  gala: 'Гала-концерт',
  award: 'Награда',
}
export type Stage = keyof typeof stages

export interface ClubEntry extends Participation {
  stage: Stage
  date: string
  level: string
  award: string
  confirmedBy: string
}

export interface ClubNumber {
  id: string
  eventId: string
  title: string
  director: string | null
  entries: ClubEntry[]
}

export interface ClubMembership extends Participation {
  from: string
  to: string
}

export interface ClubState {
  numbers: ClubNumber[]
  members: ClubMembership[]
}

export type ClubAction =
  | { type: 'clubCreate'; eventId: string; title: string; director: string }
  | { type: 'clubAssign'; numberId: string; director: string | null }
  | { type: 'clubMembership'; duty?: string; from: string; to: string; participants: Participation[] }
  | { type: 'clubRecord'; numberId: string; stage: Stage; participants: Participation[]
      date?: string; level?: string; award?: string; photo?: string }
