import { useState } from 'react'
import { ArrowUpRight, BadgeCheck, CalendarDays, ChevronRight, Clock3, MapPin, Ticket } from 'lucide-react'
import type { CampusEvent, Change, Registration, State } from '../shared/types'
import { categories } from '../shared/events'
import { TeamForm } from './events'

const direction = (event: CampusEvent) => categories.find(c => c.name === event.category)
export const date = (value: string) => new Date(value + 'T12:00:00')
  .toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })

export function Poster({ event }: { event: CampusEvent }) {
  return <img alt="" className="poster" src={'/art/' + (direction(event)?.art || 'festival') + '.svg'}/>
}

function status(registration: Registration) {
  return registration.achievement
    ? <><BadgeCheck size={17}/>Подтверждено</>
    : <><Clock3 size={16}/>Вы записаны</>
}

type AgendaProps = {
  data: State
  busy: boolean
  change: Change
  register: (event: CampusEvent) => void
  open: (event: CampusEvent) => void
}

export function Agenda({ data: { events, registrations }, busy, register, open }: AgendaProps) {
  const [filter, setFilter] = useState('')
  const [organizer, setOrganizer] = useState('')
  const [day, setDay] = useState('')
  const visible = events.filter(event => (!filter || event.category === filter)
    && (!organizer || event.organizer === organizer) && (!day || event.date === day))
  const featured = visible.find(event => event.id === 'premiere')
  const others = visible.filter(event => event !== featured)
    .sort((a, b) => Number(!!b.custom) - Number(!!a.custom))
  const find = (event: CampusEvent) => registrations.find(entry => entry.eventId === event.id)
  const signup = featured && find(featured)

  return <div className="stack agenda">
    <div className="row heading"><h1>Афиша</h1><span>Осень 2026</span></div>
    <div role="group" aria-label="Направление" className="filters">
      {[['', 'Все'], ...categories.map(c => [c.name, c.label])].map(([category, label]) =>
        <button key={category} aria-pressed={category === filter} onClick={e => {
          setFilter(category)
          e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }}>{label}</button>)}
    </div>
    <details>
      <summary>Организатор и дата{(organizer || day) && ' · ' + visible.length}</summary>
      <div className="stack">
        <label className="field">Организатор события
          <select value={organizer} onChange={e => setOrganizer(e.target.value)}>
            <option value="">Все организаторы</option>
            {[...new Set(events.map(e => e.organizer))].map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="field">Дата события
          <input type="date" value={day} min="2026-09-01" max="2026-12-31" onChange={e => setDay(e.target.value)}/>
        </label>
        <button className="link" onClick={() => { setDay(''); setOrganizer(''); setFilter('') }}>Сбросить фильтры</button>
      </div>
    </details>
    {!visible.length && <p>По этим условиям событий нет. Измените фильтры.</p>}
    {featured && <article className="feature">
      <Poster event={featured}/>
      <div className="date"><CalendarDays size={16}/>{date(featured.date)} · {featured.time}</div>
      <h2><button onClick={() => open(featured)}>{featured.title}</button></h2>
      <span className="location"><MapPin size={16}/>{featured.place}</span>
      <div className="feature-buttons">
        {signup
          ? <button className="book" onClick={() => open(featured)}>{status(signup)}</button>
          : <button className="book" disabled={busy} onClick={() => register(featured)}><Ticket size={19}/>Записаться</button>}
        <button aria-label="Подробнее о фестивале" className="more-icon" onClick={() => open(featured)}><ArrowUpRight/></button>
      </div>
    </article>}
    {others.length > 0 && <section>
      <h2 className="next">{featured ? 'Ещё события' : 'События'}</h2>
      <div className="list">
        {others.map(event => {
          const entry = find(event)
          return <button key={event.id} className="event-row" onClick={() => open(event)}>
            <Poster event={event}/>
            <span className="event-info">
              <small>{date(event.date)} · {event.time}</small>
              <strong>{event.title}</strong>
              {entry ? <span className="signup">{status(entry)}</span> : <small>
                {event.closed ? 'Запись закрыта' : event.format === 'team' ? 'Командная запись' : direction(event)?.label}
                {' · '}{event.place}
              </small>}
            </span>
            <ChevronRight className="muted" size={19}/>
          </button>
        })}
      </div>
    </section>}
  </div>
}

type DetailsProps = Pick<AgendaProps, 'busy' | 'register' | 'change' | 'data'> & {
  event: CampusEvent
  registration?: Registration
  profile: () => void
}

export function EventDetails({ event, registration, register, profile, busy, data, change }: DetailsProps) {
  return <>
    <h2 id="sheet-title">{event.title}</h2>
    <div className="row">
      <Poster event={event}/>
      <div className="event-info">
        <strong>{date(event.date)} · {event.time}</strong>
        <span>{event.place}</span>
        <small>{event.organizer} · {event.level} уровень</small>
      </div>
    </div>
    <p>{event.description}</p>
    <small>{event.category} · {event.group ? 'Группа ' + event.group : 'Все группы'}
      {event.format === 'team' ? ' · Команда до ' + event.maxTeamSize + ' чел.' : ' · Личная запись'}</small>
    {registration
      ? <>
        <span className="signup">{status(registration)}</span>
        {registration.teamName && <strong>{registration.teamName} · {registration.captain ? 'Капитан' : 'Участник'}</strong>}
        <button className="primary" onClick={profile}>Открыть профиль</button>
      </>
      : event.closed ? <strong>Мероприятие завершено. Запись закрыта.</strong>
      : event.format === 'team'
      ? <TeamForm data={data} event={event} change={change} profile={profile} busy={busy}/>
      : <button className="primary" disabled={busy} onClick={() => register(event)}><Ticket/>Записаться</button>}
  </>
}
