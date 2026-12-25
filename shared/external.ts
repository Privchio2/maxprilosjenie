import type { Achievement, Draft, Submission } from './types.ts'

export const documentTypes = ['Грамота', 'Диплом', 'Сертификат', 'Справка', 'Благодарность'] as const

export interface ExternalFields {
  draft: Draft
  documentType: typeof documentTypes[number]
  level: string
  organizer: string
  result: string
  role: string
  photo?: string
}

export interface ExternalRequest extends ExternalFields {
  id: string
  studentId: string
  status: 'pending' | 'revision' | 'approved'
  comment: string
}

export interface ExternalState {
  external: ExternalRequest[]
  externalItems: Achievement[]
}

export type ExternalAction =
  | ({ type: 'submitExternal'; previousId?: string } & ExternalFields)
  | { type: 'viewExternal'; id: string }
  | { type: 'reviewExternal'; id: string; decision: 'approved' | 'revision'; comment: string }

// Повторное редактирование открывает только возврат именно этой версии в последнем пакете.
export function returnedByCommission(latest: Submission | undefined, id: string) {
  return latest?.status === 'revision' && (!latest.targetId || latest.targetId === id)
    && latest.achievements.some(item => item.id === id)
}
