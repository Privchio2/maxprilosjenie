import { Award, BadgeCheck, Clock3, Download, FileCheck2, FileText, FolderOpen, Plus } from 'lucide-react'
import { confirmedItems, type CampusEvent, type Change, type Draft, type State, type Student } from '../shared/types'
import { categories } from '../shared/events'
import { ProfileEditor } from './events'
import { ApplicationPanel } from './commission'
import { date, Poster } from './agenda'

type Props = {
  switchTo: (id: string) => void
  pdf: (id: number) => void
  change: Change
  data: State
  student: Student
  pack: boolean
  busy: boolean
  go: (next: 'Афиша' | 'ПГАС') => void
  confirm: (event: CampusEvent) => void
  evidence: (id: string) => void
  exported: boolean
  download: () => Promise<void>
}

export function PortfolioPage({ data, student, pack, busy, go, addDraft, confirm, evidence, download, exported, change, switchTo, pdf }:
  Props & { addDraft: () => void }) {
  const items = confirmedItems(data)
    .sort((a, b) => a.event.category.localeCompare(b.event.category, 'ru') || a.event.date.localeCompare(b.event.date))
  const pending = data.events.filter(event => data.registrations.some(row => row.eventId === event.id && !row.achievement))

  return <div className="stack">
    <h1>{pack ? 'Пакет ПГАС' : 'Профиль'}</h1>
    <div className="identity row">
      <span className="avatar">{student.name.split(' ').slice(0, 2).map(part => part[0]).join('')}</span>
      <div><h2>{student.name}</h2><small>{student.group} · {student.department}</small></div>
    </div>
    {!pack && <ProfileEditor data={data} busy={busy} change={change}/>}
    {pack && <div className="package row">
      <FolderOpen/><span><strong>Осенний семестр 2026</strong><small>Подтверждённых записей · {items.length}</small></span>
    </div>}
    {items.length > 0
      ? <>
        {pack && <ApplicationPanel data={data} busy={busy} change={change} switchTo={switchTo} pdf={pdf}/>}
        <h2>{pack ? 'Перечень и приложения' : 'Мои достижения'}</h2>
        {items.map(({ event, id, role, confirmedAt, confirmedBy, points, regulation, photoId }, index) =>
          <article key={id} className="card achievement stack">
            {pack
              ? <small>Приложение {index + 1} · {event.category}</small>
              : <span className="status"><BadgeCheck size={17}/>Подтверждено</span>}
            <div className="row">
              <Poster event={event}/>
              <div className="event-info"><strong>{event.title}</strong>
                <small>{date(event.date)} · {role}</small>{event.team && <small>{event.team}</small>}
              </div>
            </div>
            <div className="row"><Award size={20}/>{event.award}</div>
            {regulation && <small>Пример основания · п. {regulation} Положения</small>}
            {points && <small>Демо-баллы за награду · {points}. Итоговую оценку даёт комиссия.</small>}
            {!event.proof && !photoId && <small>Образец из демо. Баллы за него не начисляются.</small>}
            {!pack && <>
              <small>{confirmedBy} · {new Date(confirmedAt).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Moscow' })} МСК</small>
              <button className="secondary" disabled={busy} onClick={() => evidence(id)}><FileText/>{event.proof ? 'Открыть документ' : 'Открыть грамоту'}</button>
            </>}
          </article>)}
        {pack
          ? <>
            <small>PDF содержит текущие подтверждения и приложения. Для официальной подачи используйте личный кабинет ВятГУ.</small>
            <button className="secondary" disabled={busy} onClick={download}><Download/>Скачать PDF</button>
            {exported && <span role="status" className="signup"><FileCheck2/>PDF сформирован</span>}
          </>
          : <button className="primary" onClick={() => go('ПГАС')}><FolderOpen/>Собрать пакет</button>}
      </>
      : (pack || !pending.length) && <div className="empty">
        <Award/><h2>Пока нет достижений</h2>
        <p>В пакет войдут только подтверждённые записи с документами. Начните с афиши.</p>
        <button className="primary" onClick={() => go('Афиша')}>Перейти на афишу</button>
      </div>}
    {!pack && <>
      {pending.map(event => <div key={event.id} className="card stack">
        <span className="status pending"><Clock3 size={16}/>Ждёт подтверждения</span>
        <strong>{event.title} · {date(event.date)}</strong>
        {data.registrations.find(r => r.eventId === event.id)?.teamName &&
          <small>Команда · {data.registrations.find(r => r.eventId === event.id)?.teamName}</small>}
        <p>Участие должен подтвердить организатор.</p>
        <button className="secondary" disabled={busy} onClick={() => confirm(event)}>Перейти к организатору</button>
      </div>)}
      <h2>Внешние достижения</h2>
      <p>Если события нет в афише, создайте черновик. В пакет ПГАС он не попадёт.</p>
      <button className="secondary" onClick={addDraft}><Plus/>Добавить черновик</button>
      {data.drafts.map(item =>
        <article className="card stack" key={item.date + item.title}>
          <small>Черновик · {date(item.date)}</small>
          <strong>{item.title}</strong>
          <small>{item.category}</small>
        </article>)}
    </>}
  </div>
}

export function DraftForm({ save, busy }: { save: (draft: Draft) => void; busy: boolean }) {
  return <form className="stack" onSubmit={e => {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    save({
      title: String(fields.get('title')).trim(),
      date: String(fields.get('date')),
      category: String(fields.get('category')),
    })
  }}>
    <h2 id="sheet-title">Новый черновик</h2>
    <p>Только вымышленные события осени 2026 года. Не вводите личные данные.</p>
    <label className="field">Название события
      <input name="title" placeholder="Например, конкурс роботов" required minLength={2} maxLength={100}/>
    </label>
    <label className="field">Дата события
      <input name="date" type="date" required min="2026-09-01" max="2026-12-31"/>
    </label>
    <label className="field">Направление
      <select name="category">{categories.map(c => <option key={c.name}>{c.name}</option>)}</select>
    </label>
    <button className="primary" disabled={busy}>Сохранить черновик</button>
  </form>
}
