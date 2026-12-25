import { useState } from 'react'
import { BadgeCheck, Camera, Check, CirclePlus, Drama, ShieldCheck, Trophy, UsersRound } from 'lucide-react'
import type { Change, Participation, State, Student } from '../shared/types'
import { levels } from '../shared/events'
import { clubActors, duties, creative, demoAwardPoints, photoLimit, photoSide, stages, type ClubNumber, type Stage } from '../shared/club'
import './club.css'

type Props = { data: State; busy: boolean; change: Change; switchTo: (id: string) => void }
const directors = clubActors.filter(person => person.id !== 'club')
const directorOptions = directors.map(person => <option key={person.id} value={person.id}>{person.name}</option>)
const date = (value: string) => value.split('-').reverse().join('.')
const beginning = '2026-09-01', end = '2026-12-31'

function People({ students, roles, setRoles, initial, busy, fixed }: {
  fixed?: boolean; students: Student[]; roles: Record<string, string>; setRoles: (roles: Record<string, string>) => void
  initial: (id: string) => string; busy: boolean
}) {
  return <div className="list">
    {students.map(person => {
      const checked = Object.hasOwn(roles, person.id)
      return <div className="participant" key={person.id}>
        <label className="row">
          <input type="checkbox" disabled={busy} checked={checked} onChange={() => {
            const next = { ...roles }
            if (checked) delete next[person.id]
            else next[person.id] = initial(person.id)
            setRoles(next)
          }}/>
          <span>{person.name}<small>{person.group}</small></span>
        </label>
        {checked && <input aria-label={'Функция — ' + person.name} disabled={busy} required
          readOnly={fixed} placeholder="Функция в номере" minLength={2} maxLength={48} value={roles[person.id]}
          onChange={e => setRoles({ ...roles, [person.id]: e.target.value })}/>}
      </div>
    })}
  </div>
}

function chosen(roles: Record<string, string>): Participation[] {
  return Object.entries(roles).map(([studentId, role]) => ({ studentId, role }))
}

export function Membership({ data, busy, change, switchTo }: Props) {
  const service = data.actor === 'reviewer'
  const [duty, setDuty] = useState(duties[0].role)
  const [roles, setRoles] = useState<Record<string, string>>({})
  const [from, setFrom] = useState(beginning)
  const [to, setTo] = useState(end)
  return <>
    <form className="stack" onSubmit={e => {
      e.preventDefault()
      change({ type: 'clubMembership', duty: service ? duty : undefined,
        participants: chosen(roles), from, to }, () => setRoles({}))
    }}>
      {service ? <label className="field">Функция и ответственный
        <select value={duty} onChange={e => { setDuty(e.target.value); setRoles({}) }}>
          {duties.map(d => <option value={d.role} key={d.role}>{d.role} · {d.organizer}</option>)}
        </select>
      </label> : <p>Укажите период работы в клубе и функцию каждого студента. Справка появится в его портфолио.</p>}
      <div className="club-dates">
        <label className="field">С
          <input type="date" min={beginning} max={end} required value={from} onChange={e => setFrom(e.target.value)}/>
        </label>
        <label className="field">По
          <input type="date" min={from} max={end} required value={to} onChange={e => setTo(e.target.value)}/>
        </label>
      </div>
      <People students={data.students} roles={roles} setRoles={setRoles} busy={busy} initial={() => service ? duty : 'Участник студии'} fixed={service}/>
      <button className="primary" disabled={busy || !chosen(roles).length}><BadgeCheck/>Подтвердить состав</button>
    </form>
    {data.club.members.length > 0 && <div className="list">
      {data.club.members.map(member => <button className="event-row" key={member.studentId + member.role + member.from}
        disabled={busy} onClick={() => switchTo(member.studentId)}>
        <BadgeCheck className="success"/>
        <span>{data.students.find(s => s.id === member.studentId)?.name} · {member.role}
          <small>{date(member.from)} – {date(member.to)} · В профиль</small>
        </span>
      </button>)}
    </div>}
  </>
}

function Manager(props: Props) {
  const { data, busy, change, switchTo } = props
  const [members, setMembers] = useState(false)
  const [adding, setAdding] = useState(!data.club.numbers.length)
  const [title, setTitle] = useState('')
  const events = data.events.filter(event => event.category === creative)
  const [eventId, setEvent] = useState(events[0]?.id)
  const [director, setDirector] = useState(directors[0].id)
  return <div className="stack club">
    <h1>Студклуб</h1>
    <div className="club-tabs">
      <button aria-pressed={!members} disabled={busy} onClick={() => setMembers(false)}><Drama/>Номера</button>
      <button aria-pressed={members} disabled={busy} onClick={() => setMembers(true)}><UsersRound/>Состав</button>
    </div>
    {members ? <Membership {...props}/> : <>
      {adding ? <form className="card stack" onSubmit={e => {
        e.preventDefault()
        change({ type: 'clubCreate', title, eventId, director }, () => { setAdding(false); setTitle('') })
      }}>
        <h2>Новый номер</h2>
        <label className="field">Мероприятие
          <select value={eventId} onChange={e => setEvent(e.target.value)} disabled={busy}>
            {events.map(item => <option key={item.id} value={item.id}>{item.title} · {date(item.date)}</option>)}
          </select>
        </label>
        <label className="field">Название номера
          <input value={title} onChange={e => setTitle(e.target.value)} required minLength={2} maxLength={48}
            disabled={busy} placeholder="Например, Север"/>
        </label>
        <label className="field">Руководитель номера
          <select value={director} onChange={e => setDirector(e.target.value)} disabled={busy}>{directorOptions}</select>
        </label>
        <small>Руководитель сможет отметить участников и выдать награды только для своего номера.</small>
        <button className="primary" disabled={busy || !title.trim()}><ShieldCheck/>Назначить руководителя</button>
        {!!data.club.numbers.length && <button className="link" type="button" disabled={busy} onClick={() => setAdding(false)}>Отмена</button>}
      </form> : <button className="primary" disabled={busy} onClick={() => setAdding(true)}><CirclePlus/>Добавить номер</button>}
      {data.club.numbers.map(number => <section key={number.id} className="card stack">
        <div className="row">
          <span className="avatar"><Drama/></span>
          <div><small>{events.find(item => item.id === number.eventId)?.title}</small><h2>{number.title}</h2></div>
        </div>
        <label className="field">Руководитель номера
          <select value={number.director || ''} disabled={busy}
            onChange={e => change({ type: 'clubAssign', numberId: number.id, director: e.target.value }, () => {})}>
            <option value="" disabled>Выберите руководителя</option>{directorOptions}
          </select>
        </label>
        <History number={number} data={data}/>
        {number.director && <>
          <button className="secondary" disabled={busy} onClick={() => switchTo(number.director!)}>Перейти к руководителю</button>
          <button className="link" disabled={busy}
            onClick={() => change({ type: 'clubAssign', numberId: number.id, director: null }, () => {})}>Отозвать доступ</button>
        </>}
      </section>)}
    </>}
  </div>
}

function History({ number, data }: { number: ClubNumber; data: State }) {
  if (!number.entries.length) return null
  return <details className="club-history">
    <summary>История номера · {number.entries.length}</summary>
    {number.entries.map((entry, index) => <div className="row" key={index}>
      {entry.award ? <Trophy/> : <Check/>}
      <div><strong>{entry.award || stages[entry.stage]}</strong>
        <div>{data.students.find(s => s.id === entry.studentId)?.name} · {entry.role}</div>
        <small>{entry.stage !== 'selected' && date(entry.date) + ' · ' + entry.level + ' · '}{entry.confirmedBy}</small>
      </div>
    </div>)}
  </details>
}

export async function preparePhoto(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 15_000_000) {
    throw new Error('Выберите JPEG, PNG или WebP до 15 МБ.')
  }
  const bitmap = await createImageBitmap(file)
  try {
    const ratio = Math.min(1, photoSide / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Не удалось подготовить фото.')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.9, 0.77, 0.6, 0.45]) {
      const result = canvas.toDataURL('image/jpeg', quality)
      if (result.startsWith('data:image/jpeg;') && result.length * 0.75 <= photoLimit) return result
    }
    throw new Error('Не удалось уменьшить фото до 1 МБ. Выберите снимок поменьше.')
  } finally {
    bitmap.close()
  }
}

const hints = {
  cast: 'Отметьте тех, кто выступил в номере. У каждого появится подтверждение в портфолио.',
  selected: 'Кого отобрали на гала-концерт? Отбор не даёт отдельного достижения.',
  gala: 'Кто из прошедших отбор действительно выступил? Укажите дату концерта.',
  award: 'Выберите награждённых и укажите вклад каждого. Фото получат все отмеченные студенты.',
}
const actions = {
  cast: 'Подтвердить участие', selected: 'Отметить отбор', gala: 'Подтвердить выступление', award: 'Добавить награду',
}

function RecordStage({ data, busy, change, number, stage, saved }: Props & {
  number: ClubNumber; stage: Stage; saved: (id: string) => void
}) {
  const event = data.events.find(item => item.id === number.eventId)!
  const gala = number.entries.find(entry => entry.stage === 'gala')
  const [day, setDay] = useState(gala?.date ?? event.date)
  const [level, setLevel] = useState(stage === 'gala' && gala ? gala.level : event.level)
  const [roles, setRoles] = useState<Record<string, string>>({})
  const [award, setAward] = useState('')
  const [photo, setPhoto] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const students = data.students.filter(person => {
    if (event.group && person.group !== event.group) return false
    const history = number.entries.filter(entry => entry.studentId === person.id)
    if (stage !== 'award' && history.some(item => item.stage === stage)) return false
    return stage === 'cast' || history.some(item => item.stage === (stage === 'gala' ? 'selected' : 'cast'))
  })
  if (event.custom && !event.closed) return <div className="card">
    <p>Организатор пока не завершил мероприятие. После закрытия записи здесь можно будет отметить участников.</p>
  </div>
  if (!students.length) return <div className="card">
    <p>{stage === 'cast' ? 'Все доступные участники отмечены.' : stage === 'gala'
      ? 'Нет новых участников, прошедших отбор.' : 'Нет новых участников с подтверждённым выступлением.'}</p>
  </div>
  const people = chosen(roles)
  return <form className="stack" onSubmit={e => {
    e.preventDefault()
    const form = e.currentTarget
    change({ type: 'clubRecord', numberId: number.id, stage, participants: people, date: day, level, award, photo }, () => {
      form.reset()
      setRoles({}); setPhoto(''); setAward(''); saved(people[0].studentId)
    })
  }}>
    <p>{hints[stage]}</p>
    {stage !== 'selected' && <small>Пункт {stage === 'award' ? '5.9.1' : '5.9.3'} указан для ориентира. Применимость проверяет комиссия.</small>}
    {stage === 'award' && <div className="card stack">
      <label className="field">Награда
        <input disabled={busy} required value={award} minLength={2} maxLength={48}
          onChange={e => setAward(e.target.value)} placeholder="Диплом I степени"/>
      </label>
      <small>+{demoAwardPoints} демо-балл каждому. Итоговую оценку выставляет комиссия.</small>
      <label className="club-file">
        <Camera size={20}/>{photo ? 'Заменить фото' : 'Выбрать фото награды'}
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={loading || busy} onChange={async e => {
          const file = e.target.files?.[0]
          setError(''); setPhoto('')
          if (!file) return
          setLoading(true)
          try { setPhoto(await preparePhoto(file)) }
          catch (reason) { setError(reason instanceof Error && !(reason instanceof DOMException)
            ? reason.message : 'Не удалось прочитать снимок. Выберите другой файл.') }
          finally { setLoading(false) }
        }}/>
      </label>
      <small>Только учебный образец без личных данных. JPEG, PNG или WebP до 15 МБ.</small>
      {loading && <small role="status">Уменьшаем снимок…</small>}
      {error && <p role="alert">{error}</p>}
      {photo && <img className="club-preview" alt="Фото награды перед отправкой" src={photo}/>}
    </div>}
    {(stage === 'gala' || stage === 'award') && <label className="field">
      {stage === 'gala' ? 'Дата гала-концерта' : 'Дата награждения'}
      <input type="date" value={day} required min={event.date} max={end} disabled={busy || (stage === 'gala' && !!gala)}
        onChange={e => setDay(e.target.value)}/>
    </label>}
    {(stage === 'gala' || stage === 'award') && <label className="field">
      {stage === 'gala' ? 'Уровень гала-концерта' : 'Уровень награды'}
      <select value={level} disabled={busy || (stage === 'gala' && !!gala)} onChange={e => setLevel(e.target.value)}>
        {levels.map(item => <option key={item}>{item}</option>)}
      </select>
    </label>}
    <People students={students} roles={roles} setRoles={setRoles} busy={busy}
      initial={id => number.entries.find(entry => entry.studentId === id)?.role ?? 'Исполнитель'}/>
    <button className="primary" disabled={busy || !people.length || (stage === 'award' && !photo)}>
      <BadgeCheck/>{actions[stage]}
    </button>
  </form>
}

function showConfirmation(panel: HTMLDivElement | null) {
  panel?.scrollIntoView({ block: 'nearest' })
}

function Director(props: Props) {
  const { data, busy, switchTo } = props
  const [id, setId] = useState('')
  const [stage, setStage] = useState<Stage>('cast')
  const [saved, setSaved] = useState('')
  const number = data.club.numbers.find(item => item.id === id) || data.club.numbers[0]
  const person = data.students.find(item => item.id === saved)
  return <div className="stack club">
    <h1>Мои номера</h1>
    {number ? <>
      <label className="field">Мероприятие и номер
        <select disabled={busy} value={number.id}
          onChange={e => { setId(e.target.value); setSaved(''); setStage('cast') }}>
          {data.club.numbers.map(item => <option key={item.id} value={item.id}>
            {item.title} · {data.events.find(event => event.id === item.eventId)?.title}
          </option>)}
        </select>
      </label>
      <div className="club-tabs">
        {(Object.keys(stages) as Stage[]).map(key => <button key={key} aria-pressed={key === stage}
          disabled={busy} onClick={() => { setStage(key); setSaved('') }}>
          {stages[key]} · {number.entries.filter(item => item.stage === key).length}
        </button>)}
      </div>
      {person && <div className="card stack" role="status" key={number.entries.length} ref={showConfirmation}>
        <strong className="success">{stage === 'selected' ? 'Отбор отмечен' : 'Добавлено в портфолио'}</strong>
        {stage !== 'selected' && <button className="secondary" disabled={busy}
          onClick={() => switchTo(person.id)}>В профиль · {person.name}</button>}
      </div>}
      <RecordStage {...props} key={number.id + stage} number={number} stage={stage} saved={setSaved}/>
      <History number={number} data={data}/>
    </> : <div className="empty"><Drama/><h2>Пока нет назначений</h2>
      <p>Руководитель студклуба может открыть вам доступ к конкретному номеру.</p></div>}
    <button className="link" disabled={busy} onClick={() => switchTo('club')}>К руководителю студклуба</button>
  </div>
}

export function ClubPage(props: Props) {
  return props.data.actor === 'club' ? <Manager {...props}/> : <Director key={props.data.actor} {...props}/>
}
