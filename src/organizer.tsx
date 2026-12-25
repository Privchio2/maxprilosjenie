import { useState } from 'react'
import { ArrowLeft, BadgeCheck, Check, Paperclip, ShieldCheck, UsersRound } from 'lucide-react'
import type { CampusEvent, Participation, State } from '../shared/types'
import { date } from './agenda'

type OrganizerProps = {
  event: CampusEvent
  data: State
  busy: boolean
  select: (eventId: string) => void
  confirm: (people: Participation[]) => void
  returnToStudent: () => void
}

export function Organizer({ event, data, busy, select, confirm, returnToStudent }: OrganizerProps) {
  const [attached, attach] = useState(false)
  const [roles, setRoles] = useState<Record<string, string>>({})
  const registered = data.registrations.filter(entry => entry.eventId === event.id)
  const participants = data.students.filter(student =>
    registered.some(row => row.studentId === student.id && !row.achievement && roles[student.id]))
  const pending = registered.some(entry => !entry.achievement)

  return <div className="stack">
    <h1>Участники</h1>
    <label className="field">Мероприятие
      <select value={event.id} onChange={e => select(e.target.value)} disabled={busy}>
        {data.events.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
    </label>
    <small>{date(event.date)} · {event.organizer}{event.team && ' · ' + event.team}</small>
    {registered.length ? <>
      {pending && <p>Событие завершилось. Отметьте только тех, кто участвовал, и выберите их роли.</p>}
      <div className="list">
        {data.students.map(person => {
          const row = registered.find(entry => entry.studentId === person.id)
          if (!row) return null
          return <div key={person.id} className="participant">
            {row.achievement
              ? <div className="row"><BadgeCheck className="success"/><span>{person.name}
                <small>Подтверждено · {row.achievement.role}</small></span></div>
              : <>
                <label className="row">
                  <input type="checkbox" checked={!!roles[person.id]} disabled={busy} onChange={e =>
                    setRoles({ ...roles, [person.id]: e.target.checked ? event.roles[0] : '' })}/>
                  <span>{person.name}<small>{person.group}</small></span>
                </label>
                {roles[person.id] && <select aria-label={'Роль — ' + person.name} value={roles[person.id]} disabled={busy}
                  onChange={e => setRoles({ ...roles, [person.id]: e.target.value })}>
                  {event.roles.map(role => <option key={role}>{role}</option>)}
                </select>}
              </>}
          </div>
        })}
      </div>
      {pending && <>
        <div className="card stack">
          <h2>{event.award}</h2>
          <p>Документ появится у каждого отмеченного участника. Выбрано: {participants.length}.</p>
          <button className="secondary" disabled={busy} aria-pressed={attached} onClick={() => attach(!attached)}>
            {attached ? <><Check/>Документ прикреплён</> : <><Paperclip/>{event.proof ? 'Прикрепить демо-документ' : 'Прикрепить демо-грамоту'}</>}
          </button>
        </div>
        <button className="primary" disabled={busy || !attached || !participants.length}
          onClick={() => {
            confirm(participants.map(person => ({ studentId: person.id, role: roles[person.id] })))
          }}><ShieldCheck/>Подтвердить участие</button>
      </>}
    </> : <div className="empty">
      <UsersRound/>
      <h2>Пока нет записей</h2>
      <p>Запишитесь на это событие в роли студента.</p>
    </div>}
    <button className="link" disabled={busy} onClick={returnToStudent}><ArrowLeft/>К профилю студента</button>
  </div>
}
