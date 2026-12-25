import { useState } from 'react'
import { inPeriod, ordered, parts, periods } from '../shared/pgas'
import { ExternalPanel } from './external'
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
  download: (period: string, part?: string, exclude?: string) => Promise<void>
}

export function PortfolioPage({ data, student, pack, busy, go, addDraft, confirm, evidence, download, exported, change, switchTo, pdf }:
  Props & { addDraft: () => void }) {
  const latest = data.submissions[0]
  const [period, setPeriod] = useState(latest?.period ?? 'autumn')
  const [omit, setOmit] = useState(false)
  const target = latest?.status === 'revision' ? latest.targetId : undefined
  const exclude = omit ? target : undefined
  const all = ordered(confirmedItems(data))
  const eligible = all.filter(a => inPeriod(a.event.date, period))
  const items = pack ? eligible.filter(item => item.id !== exclude) : all
  const sections = parts(items)
  const pending = data.events.filter(event => data.registrations.some(row => row.eventId === event.id && !row.achievement))
  const missing = pending.filter(e => inPeriod(e.date, period)).map(e => e.title + ' · нет подтверждения организатора')
  for (const draft of data.drafts.filter(d => inPeriod(d.date, period))) {
    const request = data.external.find(r => r.draft.title === draft.title && r.draft.date === draft.date)
    if (request?.status !== 'approved') missing.push(draft.title + ' · ' +
      (!request ? 'нет документа' : request.status === 'pending' ? 'на проверке' : 'нужны исправления'))
  }

  return <div className="stack">
    <h1>{pack ? 'Пакет ПГАС' : 'Профиль'}</h1>
    <div className="identity row">
      <span className="avatar">{student.name.split(' ').slice(0, 2).map(part => part[0]).join('')}</span>
      <div><h2>{student.name}</h2><small>{student.group} · {student.department}</small></div>
    </div>
    {!pack && <ProfileEditor data={data} busy={busy} change={change}/>}
    {pack && <>
      <label className="field">Осенняя кампания · период достижений
        <select value={period} onChange={e => { setPeriod(e.target.value); setOmit(false) }}>
          {periods.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </label>
      <small>Для работы за период учитывается дата окончания. За пределами периода · {all.length - eligible.length}</small>
      {!!missing.length && <div className="card stack">
        <strong>Не войдут в пакет · {missing.length}</strong>
        {missing.map((reason, i) => <small key={i}>{reason}</small>)}
        <small>Проверить документы и запросить справку можно в профиле.</small>
      </div>}
      {target && eligible.some(a => a.id === target) && <label className="row">
        <input type="checkbox" checked={omit} onChange={e => setOmit(e.target.checked)}/>
        Исключить запись с замечанием · {eligible.find(a => a.id === target)?.event.title}
      </label>}
      {!!items.length && <div className="card stack">
        <h2>Состав пакета</h2>
        <small>Личное заявление · перечней {sections.length} · приложений {items.length}</small>
        <button className="secondary" disabled={busy} onClick={() => download(period, 'statement', exclude)}>
          <Download/>Заявление PDF
        </button>
        {sections.map(({ label, entries }, i) => <div key={label}>
          <strong>{label}</strong>
          {entries.map(entry => <small key={entry.id}>№ {items.indexOf(entry) + 1} · {entry.event.title} · {entry.event.award}</small>)}
          <button className="link" disabled={busy} onClick={() => download(period, String(i + 1), exclude)}>
            Скачать раздел {i + 1} с приложениями
          </button>
        </div>)}
      </div>}
      {(!!items.length || latest) && <ApplicationPanel data={data} busy={busy} change={change}
        switchTo={switchTo} pdf={pdf} items={items} period={period} exclude={exclude}/>}
    </>}
    {items.length > 0
      ? <>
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
            <small>Единый PDF содержит заявление, перечни и приложения. Демо — не для подачи.</small>
            <button className="secondary" disabled={busy} onClick={() => download(period, undefined, exclude)}><Download/>Скачать PDF</button>
            {exported && <span role="status" className="signup"><FileCheck2/>PDF сформирован</span>}
          </>
          : <button className="primary" onClick={() => go('ПГАС')}><FolderOpen/>Собрать пакет</button>}
      </>
      : (pack || !pending.length) && <div className="empty">
        <Award/><h2>{pack && all.length ? 'Нет записей в этом составе' : 'Пока нет достижений'}</h2>
        <p>В пакет войдут только подтверждённые записи с документами. Начните с афиши.</p>
        <button className="primary" onClick={() => go('Афиша')}>Перейти на афишу</button>
      </div>}
    {!pack && <>
      {pending.map(event => <div key={event.id} className="card stack">
        <span className="status pending"><Clock3 size={16}/>Ждёт подтверждения</span>
        <strong>{event.title} · {date(event.date)}</strong>
        {data.registrations.find(r => r.eventId === event.id)?.teamName &&
          <small>Команда · {data.registrations.find(r => r.eventId === event.id)?.teamName}</small>}
        {data.registrations.find(r => r.eventId === event.id)?.requested
          ? <p>Запрос на справку передан организатору в демо.</p>
          : <button className="secondary" disabled={busy}
              onClick={() => change({ type: 'requestProof', eventId: event.id }, () => {})}>Запросить справку</button>}
        <button className="secondary" disabled={busy} onClick={() => confirm(event)}>Перейти к организатору</button>
      </div>)}
      <h2>Внешние достижения</h2>
      <p>Создайте черновик и отправьте документ ответственному. После проверки достижение войдёт в пакет.</p>
      <button className="secondary" onClick={addDraft}><Plus/>Добавить черновик</button>
      <ExternalPanel data={data} busy={busy} change={change} switchTo={switchTo}/>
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
