import { periods, previewIds } from '../shared/pgas'
import { useState } from 'react'
import { Bell, Check, ClipboardCheck, Download, Send } from 'lucide-react'
import type { Achievement, Change, Decision, State, Submission } from '../shared/types'
import { date } from './agenda'

type Props = {
  data: State
  busy: boolean
  change: Change
  switchTo: (id: string) => void
  pdf: (id: number) => void
}

const names = {
  pending: 'На проверке', approved: 'ПГАС назначена (демо)', rejected: 'ПГАС не назначена (демо)',
  revision: 'Нужны исправления', reserve: 'В резерве',
}
const format = (time: string) => new Date(time).toLocaleString('ru-RU', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Moscow',
}) + ' МСК'

function Summary({ item }: { item: Submission }) {
  const pending = item.status === 'pending' || item.status === 'reserve'
  const target = item.achievements.find(a => a.id === item.targetId)
  const issue = item.status === 'rejected' || item.status === 'revision'
  return <>
    <span className={'status' + (pending ? ' pending' : issue ? ' issue' : '')}>
      {names[item.status]}
    </span>
    <small>Заявка № {item.id} · {format(item.sentAt)}<br/>Достижений в заявке · {item.achievements.length}</small>
    <small>{periods.find(p => p.id === (item.period ?? 'autumn'))?.label}</small>
    {item.previousId && <p>Исправление заявки № {item.previousId} · {item.correction || 'Обновлены данные'}</p>}
    {target && <strong>{item.targetType === 'evidence' ? 'Приложение' : 'Запись'} № {item.achievements.indexOf(target) + 1}
      {' · '}{target.event.title}{item.targetType === 'evidence' && ' · ' + target.event.award}</strong>}
    {item.comment && <p className="decision-comment">{item.comment}</p>}
    {item.decidedAt && <small>Решение демо-комиссии · {format(item.decidedAt)}</small>}
  </>
}

export function ApplicationPanel({ data, busy, change, switchTo, pdf, items, period, exclude }: Props & {
  items: Achievement[]; period: string; exclude?: string
}) {
  const [correction, setCorrection] = useState('')
  const [item, ...previous] = data.submissions
  const unread = item?.decidedAt && !item.readAt
  return <section className="card stack pgas-send">
    <h2 className="row">{unread ? <Bell size={21}/> : <ClipboardCheck size={21}/>}
      {unread ? 'Новое решение' : item ? 'Моя заявка' : 'Подача на ПГАС'}</h2>
    {item && <>
      <Summary item={item}/>
      {unread && <button className="secondary" disabled={busy}
        onClick={() => change({ type: 'readPgas', id: item.id }, () => {})}><Check/>Прочитано</button>}
      <button className="secondary" disabled={busy} onClick={() => pdf(item.id)}>
        <Download/>Отправленный пакет
      </button>
    </>}
    {!!items.length && (!item || item.status === 'revision') && <>
      {item && <label className="field">Что исправлено{item.targetId && ' (обязательно)'}
        <textarea rows={3} maxLength={500} placeholder="Уточните запись или опишите замену документа в профиле"
          value={correction} onChange={e => setCorrection(e.target.value)}/>
      </label>}
      <p>В демо-комиссию уйдут заявление и записи из состава выше. В ВятГУ документы не отправляются.</p>
      <button className="primary" disabled={busy || (!!item?.targetId && correction.trim().length < 3)}
        onClick={() => change({ type: 'submitPgas', expected: previewIds(items), period, exclude, correction }, () => setCorrection(''))}>
        <Send/>{item ? 'Подать повторно' : 'Отправить на проверку'}
      </button>
    </>}
    {item && (item.status === 'pending' || item.status === 'reserve') &&
      <button className="link" disabled={busy} onClick={() => switchTo('commission')}>
        Перейти в комиссию
      </button>}
    {!!previous.length && <details>
      <summary>Предыдущие заявки · {previous.length}</summary>
      {previous.map(old => <div className="stack review-line" key={old.id}>
        <Summary item={old}/>
        <button className="secondary" disabled={busy} onClick={() => pdf(old.id)}>Пакет № {old.id}</button>
      </div>)}
    </details>}
  </section>
}

function Review({ item, busy, change, pdf, switchTo }: Props & { item: Submission }) {
  const [decision, setDecision] = useState<Decision | ''>('')
  const [targetId, setTargetId] = useState('')
  const [targetType, setTargetType] = useState<'record' | 'evidence'>('record')
  const [comment, setComment] = useState('')
  const needsComment = decision === 'revision' || decision === 'rejected'
  const canReview = item.status === 'pending' || item.status === 'reserve'
  const score = item.achievements.reduce((n, entry) => n + (entry.points || 0), 0)
  return <article className="card stack">
    <div>
      <h2>{item.student.name}</h2>
      <small>{item.student.group} · {item.student.department}</small>
    </div>
    <Summary item={item}/>
    <details open={canReview}>
      <summary>Состав заявки</summary>
      {item.achievements.map(entry => <div className="review-line" key={entry.id}>
        <strong>{entry.event.title}</strong>
        <small>{[date(entry.event.date), entry.event.level, entry.event.team].filter(Boolean).join(' · ')}</small>
        <p>{entry.role} · {entry.event.award}</p>
        <small>Подтвердил(а) · {entry.confirmedBy}</small>
        {entry.regulation && <small>Пример основания · п. {entry.regulation}</small>}
      </div>)}
    </details>
    {score > 0 && <small>Демо-баллы за награды · {score}. Для решения проверьте документы по Положению.</small>}
    <button className="secondary" disabled={busy} onClick={() => pdf(item.id)}><Download/>Пакет с приложениями</button>
    {canReview && <form className="stack" onSubmit={e => {
      e.preventDefault()
      if (decision) change({ type: 'reviewPgas', id: item.id, decision, comment,
        ...(decision === 'revision' && targetId ? { targetId, targetType } : {}) }, () => {
        setDecision('')
        setComment('')
      })
    }}>
      <label className="field">Решение
        <select value={decision} required disabled={busy} onChange={e => setDecision(e.target.value as Decision)}>
          <option value="">Выберите решение</option>
          {item.status === 'pending' && <>
            <option value="revision">Вернуть на доработку</option>
            <option value="reserve">Включить в резерв</option>
          </>}
          <option value="approved">Назначить ПГАС</option>
          <option value="rejected">Отказать</option>
        </select>
      </label>
      {decision === 'revision' && <>
        <label className="field">Замечание к записи
          <select value={targetId} onChange={e => setTargetId(e.target.value)}>
            <option value="">Заявление или профиль</option>
            {item.achievements.map((a, i) => <option key={a.id} value={a.id}>№ {i + 1} · {a.event.title}</option>)}
          </select>
        </label>
        {targetId && <label className="field">Что исправить
          <select value={targetType} onChange={e => setTargetType(e.target.value as 'record' | 'evidence')}>
            <option value="record">Сведения о достижении</option>
            <option value="evidence">Подтверждающий документ</option>
          </select>
        </label>}
      </>}
      <label className="field">Комментарий студенту{needsComment ? ' (обязательно)' : ''}
        <textarea rows={3} maxLength={500} value={comment} required={needsComment}
          placeholder={needsComment ? 'Объясните причину решения' : 'Текст уведомления'}
          onChange={e => setComment(e.target.value)}/>
      </label>
      <button className="primary" disabled={busy || !decision || (needsComment && comment.trim().length < 3)}>
        <Send/>Сообщить решение
      </button>
    </form>}
    {item.decidedAt && <button className="link" disabled={busy} onClick={() => switchTo(item.student.id)}>
      Открыть уведомление студента
    </button>}
  </article>
}

export function Commission(props: Props) {
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const { submissions } = props.data
  const rows = submissions.filter(item => (filter === 'all' || item.status === filter) &&
    [item.student.name, item.student.group, String(item.id)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <div className="stack">
    <h1>Комиссия ПГАС</h1>
    <p>Осень 2026 · Учебная проверка. Решение увидит только заявитель в демо.</p>
    <input type="search" aria-label="Поиск заявок" placeholder="Фамилия, группа или номер"
      value={query} onChange={e => setQuery(e.target.value)}/>
    <select value={filter} aria-label="Статус заявки" onChange={e => setFilter(e.target.value)}>
      <option value="all">Все заявки · {submissions.length}</option>
      {Object.entries(names).map(([key, name]) =>
        <option value={key} key={key}>{name} · {submissions.filter(s => s.status === key).length}</option>)}
    </select>
    {!rows.length && <div className="empty">
      <ClipboardCheck/><h2>{submissions.length ? 'Заявки не найдены' : 'Заявок пока нет'}</h2>
      <p>{submissions.length ? 'Измените поиск или статус.' : 'Отправьте пакет из раздела «ПГАС» в профиле студента.'}</p>
    </div>}
    {rows.map(item => <Review {...props} item={item} key={item.id}/>)}
  </div>
}
