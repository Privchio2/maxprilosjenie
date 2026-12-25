import { useState } from 'react'
import { ArrowLeft, CalendarPlus, Check, Pencil, UsersRound } from 'lucide-react'
import { categories, levels } from '../shared/events'
import type { CampusEvent, Change, State } from '../shared/types'
import './events.css'

type Props = { data: State, busy: boolean, change: Change }

export function ProfileEditor({ data, busy, change }: Props) {
  const [edit, setEdit] = useState(false)
  const [saved, setSaved] = useState(false)
  const person = data.students.find(p => p.id === data.actor)!
  if (!edit) return <button className="link profile-edit" disabled={busy} onClick={() => setEdit(true)}>
    {saved ? <Check/> : <Pencil/>}{saved ? 'Сохранено · Изменить данные' : 'Изменить данные студента'}
  </button>
  return <form autoComplete="off" className="stack card" onSubmit={e => {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    change({
      type: 'saveProfile', name: String(fields.get('name')), group: String(fields.get('group')),
      email: String(fields.get('email')),
    }, () => { setSaved(true); setEdit(false) })
  }}>
    <h2>Данные для записи</h2>
    <p>Используйте только вымышленные данные. В демо почта не проверяется, писем не будет.</p>
    <label className="field">ФИО
      <input name="name" required maxLength={70} defaultValue={person.name}/>
    </label>
    <label className="field">Группа
      <input name="group" required maxLength={24} defaultValue={person.group}/>
    </label>
    <label className="field">Почта ВятГУ
      <input name="email" type="email" required maxLength={74} defaultValue={person.email} placeholder="demo@vyatsu.ru"/>
    </label>
    <button className="primary" disabled={busy}>Сохранить профиль</button>
    <button type="button" className="link" disabled={busy} onClick={() => setEdit(false)}>Отмена</button>
  </form>
}

export function EventForm({ data, busy, change, cancel, onCreated }:
  Props & { cancel: () => void, onCreated: (id: string) => void }) {
  const [team, setTeam] = useState(false)
  const groups = Array.from(new Set(data.students.map(person => person.group)))
  return <form className="stack event-form" onSubmit={e => {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const get = (key: string) => String(fields.get(key))
    const id = 'evt-' + crypto.randomUUID()
    change({ type: 'createEvent', event: {
      id, title: get('title'), place: get('place'), date: get('date'), time: get('time'),
      category: get('category'), level: get('level'), description: get('description'), organizer: get('organizer'),
      group: get('group'), format: team ? 'team' : 'individual',
      maxTeamSize: team ? Number(get('maxTeamSize')) : undefined,
    } }, () => onCreated(id))
  }}>
    <button type="button" className="link" disabled={busy} onClick={cancel}><ArrowLeft/>К списку участников</button>
    <h1>Новое событие</h1>
    <small>Афиша осеннего семестра 2026. Используйте вымышленные данные.</small>
    <section className="stack card">
      <label className="field">Название мероприятия
        <input name="title" required minLength={2} maxLength={100} placeholder="Кубок факультета"/>
      </label>
      <label className="field">Организатор
        <input name="organizer" required minLength={2} maxLength={60} placeholder="Спортклуб «Темп»"/>
      </label>
      <label className="field">Направление
        <select name="category">{categories.map(c => <option key={c.name}>{c.name}</option>)}</select>
      </label>
      <label className="field">Уровень мероприятия
        <select name="level">{levels.map(level => <option key={level}>{level}</option>)}</select>
      </label>
      <label className="field">Описание
        <textarea name="description" required minLength={2} maxLength={600} rows={3} placeholder="Что ждёт участников?"/>
      </label>
    </section>
    <section className="stack card">
      <h2>Время и место</h2>
      <div className="event-time">
        <label className="field">Дата
          <input name="date" type="date" required min="2026-09-01" max="2026-12-31"/>
        </label>
        <label className="field">Начало, мск
          <input name="time" type="time" required defaultValue="15:00"/>
        </label>
      </div>
      <label className="field">Место проведения
        <input name="place" required minLength={2} maxLength={80} placeholder="Площадка или аудитория"/>
      </label>
    </section>
    <section className="stack card">
      <h2>Кто может записаться</h2>
      <label className="field">Формат записи
        <select value={team ? 'team' : 'individual'} onChange={e => setTeam(e.target.value === 'team')}>
          <option value="individual">Личная</option>
          <option value="team">Командная</option>
        </select>
      </label>
      {team && <label className="field">Максимум участников с капитаном
        <select name="maxTeamSize" defaultValue={data.students.length}>
          {data.students.slice(1).map((_, i) => <option key={i}>{i + 2}</option>)}
        </select>
      </label>}
      <label className="field">Доступ по группе
        <select name="group" key={String(team)}>
          <option value="">Все группы</option>
          {groups.map(group => {
            const isolated = team && data.students.filter(s => s.group === group).length < 2
            return <option key={group} value={group} disabled={isolated}>{group}{isolated ? ' · один студент' : ''}</option>
          })}
        </select>
      </label>
      <small>После публикации студенты увидят событие в афише. Получить подтверждение можно после завершения.</small>
    </section>
    <button className="primary" disabled={busy}><CalendarPlus/>Опубликовать событие</button>
    <button type="button" className="link" disabled={busy} onClick={cancel}>Отмена</button>
  </form>
}

export function TeamForm({ data, event, busy, change, profile }: Props & { event: CampusEvent, profile: () => void }) {
  const [ids, setIds] = useState<string[]>([])
  const captain = data.students.find(p => p.id === data.actor)!
  const choices = data.students.filter(person => data.teamCandidates[event.id]?.includes(person.id))
  const full = ids.length + 1 >= event.maxTeamSize!
  if (!choices.length) return <p>Нет свободных участников для команды. Минимальный состав — два студента.</p>
  return <form className="stack" onSubmit={e => {
    e.preventDefault()
    const teamName = String(new FormData(e.currentTarget).get('teamName'))
    change({ type: 'registerTeam', eventId: event.id, memberIds: ids, teamName }, profile)
  }}>
    <label className="field">Название команды
      <input name="teamName" required minLength={2} maxLength={42} placeholder="Например, «Север»"/>
    </label>
    <div className="row heading"><strong>Состав</strong><span>{ids.length + 1} из {event.maxTeamSize}</span></div>
    <div className="list team-list">
      <div className="row participant"><Check className="success" size={22}/>
        <span>{captain.name}<small>Вы капитан · {captain.group}</small></span>
      </div>
      {choices.map(person => <label className="row participant" key={person.id}>
        <input type="checkbox" disabled={busy || (full && !ids.includes(person.id))} checked={ids.includes(person.id)}
          onChange={e => setIds(e.target.checked ? [...ids, person.id] : ids.filter(id => id !== person.id))}/>
        <span>{person.name}<small>{person.group}</small></span>
      </label>)}
    </div>
    <small>Выберите хотя бы одного участника. Запись появится в профиле каждого члена команды.</small>
    <button className="primary" disabled={busy || !ids.length}><UsersRound/>Записать команду</button>
  </form>
}
