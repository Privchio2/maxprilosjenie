import { useState } from 'react'
import { ArrowLeft, BadgeCheck, Check, Download, Paperclip, Plus, ShieldCheck, UsersRound } from 'lucide-react'
import type { CampusEvent, Change, Participation, State } from '../shared/types'
import { date } from './agenda'
import { EventForm } from './events'

type OrganizerProps = {
  event: CampusEvent
  data: State
  busy: boolean
  select: (eventId: string) => void
  confirm: (people: Participation[]) => void
  returnToStudent: () => void
  roster: () => void
  onCreated: (id: string) => void
  change: Change
}

export function Organizer({ event, data, busy, select, confirm, returnToStudent, change, roster, onCreated }: OrganizerProps) {
  const [attached, attach] = useState(false)
  const [creating, setCreating] = useState(false)
  const [closing, setClosing] = useState(false)
  const [roles, setRoles] = useState<Record<string, string>>({})
  const registered = data.registrations.filter(entry => entry.eventId === event.id)
  const participants = data.students.filter(student =>
    registered.some(row => row.studentId === student.id && !row.achievement && roles[student.id]))
  const open = event.custom && !event.closed
  const pending = !open && registered.some(entry => !entry.achievement)
  if (creating) return <EventForm data={data} busy={busy} change={change}
    cancel={() => { setCreating(false); select(event.id) }}
    onCreated={id => { setCreating(false); onCreated(id) }}/>

  return <div className="stack">
    <div className="organizer-actions">
      <h1>Участники</h1>
      <button className="secondary" disabled={busy} onClick={() => { setCreating(true); select(event.id) }}>
        <Plus/>Создать событие
      </button>
    </div>
    <label className="field">Мероприятие
      <select value={event.id} onChange={e => select(e.target.value)} disabled={busy}>
        {data.events.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
    </label>
    <small>{date(event.date)} · {event.organizer}{event.team && ' · ' + event.team}
      {event.group && ' · ' + event.group}
      {event.format === 'team' && ' · Команды до ' + event.maxTeamSize + ' чел.'}</small>
    {open && <div className="stack card">
      <span className="status">Запись открыта · {registered.length}</span>
      {closing
        ? <>
          <p>Закрыть регистрацию и перейти к отметке присутствия? Открыть запись заново нельзя.</p>
          <button className="primary" disabled={busy} onClick={() =>
            change({ type: 'closeEvent', eventId: event.id }, () => setClosing(false))}>Закрыть запись</button>
          <button className="link" disabled={busy} onClick={() => setClosing(false)}>Отмена</button>
        </>
        : <>
          <p>После мероприятия закройте запись, чтобы отметить присутствующих.</p>
          <button className="secondary" disabled={busy} onClick={() => setClosing(true)}>Завершить мероприятие</button>
        </>}
    </div>}
    {registered.some(r => r.achievement) &&
      <button className="secondary" disabled={busy} onClick={roster}><Download/>Скачать ведомость</button>}
    {registered.length ? <>
      {pending && <p>Событие завершилось. Отметьте только тех, кто участвовал, и выберите их роли.</p>}
      <div className="list">
        {data.students.map(person => {
          const row = registered.find(entry => entry.studentId === person.id)
          if (!row) return null
          const teamRole = row.captain === undefined ? '' : row.captain ? 'Капитан' : 'Участник'
          const details = <span>{person.name}<small>{person.group}{row.requested && ' · Запрошена справка'}
            {row.teamName && ' · ' + row.teamName + ' · ' + teamRole}</small></span>
          return <div key={person.id} className="participant">
            {open ? details : row.achievement
              ? <div className="row"><BadgeCheck className="success"/><span>{person.name}
                <small>Подтверждено · {row.achievement.role}{row.teamName && ' · ' + row.teamName}</small></span></div>
              : <>
                <label className="row">
                  <input type="checkbox" checked={!!roles[person.id]} disabled={busy} onChange={e =>
                    setRoles({ ...roles, [person.id]: e.target.checked ? teamRole || event.roles[0] : '' })}/>
                  {details}
                </label>
                {roles[person.id] && !teamRole && <select aria-label={'Роль — ' + person.name} value={roles[person.id]} disabled={busy}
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
      <p>{event.closed ? 'Мероприятие завершено, запись закрыта.' : 'Запишитесь на это событие в роли студента.'}</p>
    </div>}
    <button className="link" disabled={busy} onClick={returnToStudent}><ArrowLeft/>К профилю студента</button>
  </div>
}
