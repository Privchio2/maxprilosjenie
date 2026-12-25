import type { CampusEvent } from './types.ts'

export const categories = [
  { name: 'Культурно-творческая', label: 'Творчество', art: 'festival' },
  { name: 'Спортивная', label: 'Спорт', art: 'run' },
  { name: 'Научно-исследовательская', label: 'Наука', art: 'impulse' },
  { name: 'Общественная', label: 'Общество', art: 'eco' },
  { name: 'Учебная', label: 'Учёба', art: 'algo' },
]
export const levels = ['Университетский', 'Городской', 'Межвузовский', 'Региональный', 'Всероссийский', 'Международный']

export interface EventOptions {
  format?: 'individual' | 'team'
  maxTeamSize?: number
  group?: string
  custom?: boolean
  closed?: boolean
}

export interface RegistrationOptions {
  teamName?: string
  captain?: boolean
}

export interface EventState {
  teamCandidates: Record<string, string[]>
}

type NewEvent = Pick<CampusEvent, 'id' | 'title' | 'date' | 'time' | 'place' | 'description' | 'organizer'
  | 'category' | 'level' | 'maxTeamSize'> & { format: 'individual' | 'team', group: string }

export type EventAction =
  | { type: 'createEvent', event: NewEvent }
  | { type: 'closeEvent', eventId: string }
  | { type: 'registerTeam', eventId: string, teamName: string, memberIds: string[] }
  | { type: 'saveProfile', name: string, group: string, email: string }
