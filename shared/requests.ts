export const terms = {
  autumn: 'Осенний семестр 2026',
  spring: 'Весенний семестр 2026',
} as const

export type Term = keyof typeof terms
export type CertificateKind = 'enrollment' | 'period'

export const routes = {
  enrollment: 'Деканат · Демо',
  period: 'Учебный отдел · Демо',
}

export interface Application {
  id: number
  studentId: string
  applicant: { name: string; group: string; department: string }
  kind: CertificateKind
  term: Term | null
  copies: number
  sentAt: string
  receivedAt: string | null
  status: 'pending' | 'received' | 'revision' | 'ready' | 'issued'
  comment: string
  readyAt: string | null
  issuedAt: string | null
  document: string | null
}

export type RequestAction =
  | { type: 'submit'; kind: CertificateKind; copies: number; term?: Term }
  | { type: 'receive'; id: number }
  | { type: 'returnRequest'; id: number; comment: string }
  | { type: 'resubmit'; id: number; copies: number; term?: Term }
  | { type: 'readyRequest'; id: number }
  | { type: 'issueRequest'; id: number }
