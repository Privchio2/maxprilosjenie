import type { Achievement } from './types.ts'

export const periods = [
  { id: 'autumn', label: 'Сентябрь – декабрь 2026', from: '2026-09-01', to: '2026-12-31' },
  { id: 'early', label: 'Сентябрь – октябрь 2026', from: '2026-09-01', to: '2026-10-31' },
  { id: 'late', label: 'Ноябрь – декабрь 2026', from: '2026-11-01', to: '2026-12-31' },
]

export function inPeriod(date: string, id: string) {
  const period = periods.find(p => p.id === id)
  return !!period && date >= period.from && date <= period.to
}

export function section({ event }: Achievement) {
  return event.category === 'Общественная' ? event.category + ' · ' + event.organizer : event.category
}

export function ordered(items: Achievement[]) {
  return [...items].sort((a, b) => section(a).localeCompare(section(b), 'ru') ||
    a.event.date.localeCompare(b.event.date) || a.id.localeCompare(b.id))
}

export function parts(items: Achievement[]) {
  const result = new Map<string, Achievement[]>()
  for (const item of items) {
    const key = section(item)
    if (!result.has(key)) result.set(key, [])
    result.get(key)!.push(item)
  }
  return [...result].map(([label, entries]) => ({ label, entries }))
}

export function previewIds(items: Achievement[]) {
  return items.map(item => item.id + '/' + item.confirmedAt)
}
