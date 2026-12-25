import { useState } from 'react'
import { BadgeCheck, Camera, Eye, FileCheck, RotateCcw, Send } from 'lucide-react'
import { categories, levels } from '../shared/events'
import { documentTypes, returnedByCommission, type ExternalRequest } from '../shared/external'
import type { Change, Draft, State } from '../shared/types'
import { preparePhoto } from './club'
import './external.css'

type Props = { data: State; busy: boolean; change: Change; switchTo: (id: string) => void }
const date = (value: string) => value.split('-').reverse().join('.')
const status = { pending: 'На проверке', revision: 'Нужны исправления', approved: 'Принято' }

// Локальный вымышленный образец позволяет пройти демо без личных файлов.
function samplePhoto(form: HTMLFormElement, draft: Draft) {
  const fields = new FormData(form)
  const canvas = document.createElement('canvas')
  canvas.width = 1120
  canvas.height = 800
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#f5f4ff'
  ctx.fillRect(0, 0, 1120, 800)
  ctx.lineWidth = 6
  ctx.strokeStyle = '#5146e5'
  ctx.strokeRect(25, 25, 1070, 750)
  ctx.textAlign = 'center'
  function line(value: FormDataEntryValue | null, top: number, size: number, color = '#1b2041') {
    ctx!.font = 'bold ' + size + 'px sans-serif'
    ctx!.fillStyle = color
    ctx!.fillText(String(value), 560, top, 970)
  }
  line('ДЕМО  /  ВЫМЫШЛЕННЫЙ ДОКУМЕНТ', 115, 32, '#5146e5')
  line(fields.get('document'), 260, 88)
  line(fields.get('result'), 356, 56, '#5146e5')
  line(fields.get('title') ?? draft.title, 458, 44)
  line(fields.get('role'), 520, 36)
  line(fields.get('organizer'), 634, 36)
  line(date(String(fields.get('date') ?? draft.date)) + ' · ' + fields.get('level') + ' уровень', 700, 32)
  return canvas.toDataURL('image/jpeg', 0.88)
}

function SendForm({ draft, request, busy, change, close }: Pick<Props, 'busy' | 'change'> & {
  draft: Draft; request?: ExternalRequest; close: () => void
}) {
  const [photo, setPhoto] = useState<string>()
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')
  const preview = photo || request?.photo
  return <form className="stack" onSubmit={e => {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const get = (key: string) => String(fields.get(key) || '')
    change({
      type: 'submitExternal', previousId: request?.id, photo,
      draft: request ? { title: get('title'), date: get('date'), category: get('category') } : draft,
      documentType: get('document') as ExternalRequest['documentType'], level: get('level'),
      organizer: get('organizer'), result: get('result'), role: get('role'),
    }, close)
  }}>
    {request && <>
      <label className="field">Название события
        <input name="title" defaultValue={draft.title} required minLength={2} maxLength={100}/>
      </label>
      <label className="field">Дата события
        <input name="date" type="date" defaultValue={draft.date} min="2026-09-01" max="2026-12-31" required/>
      </label>
      <label className="field">Направление
        <select name="category" defaultValue={draft.category}>
          {categories.map(item => <option key={item.name}>{item.name}</option>)}
        </select>
      </label>
    </>}
    <label className="field">Тип документа
      <select name="document" defaultValue={request?.documentType}>
        {documentTypes.map(item => <option key={item}>{item}</option>)}
      </select>
    </label>
    <label className="field">Уровень события
      <select name="level" defaultValue={request?.level}>
        {levels.map(item => <option key={item}>{item}</option>)}
      </select>
    </label>
    <label className="field">Организатор
      <input name="organizer" placeholder="Клуб робототехники" defaultValue={request?.organizer} required minLength={2} maxLength={48}/>
    </label>
    <label className="field">Результат
      <input name="result" placeholder="Первое место" defaultValue={request?.result} required minLength={2} maxLength={48}/>
    </label>
    <label className="field">Ваша роль
      <input name="role" placeholder="Капитан команды" defaultValue={request?.role} required minLength={2} maxLength={48}/>
    </label>
    <small>Используйте только вымышленный документ без личных данных. Фото будет сжато до 1 МБ.</small>
    <button type="button" className="secondary" disabled={busy || processing} onClick={e => {
      const form = e.currentTarget.form!
      if (!form.reportValidity()) return
      const sample = samplePhoto(form, draft)
      if (!sample) return setError('Не удалось создать образец. Выберите фото.')
      setPhoto(sample)
      setError('')
    }}>Создать демо-образец</button>
    <label className="club-file"><Camera size={20}/>{preview ? 'Заменить фото' : 'Прикрепить фото'}
      <input type="file" disabled={busy || processing} accept="image/jpeg,image/png,image/webp" onChange={async e => {
        const file = e.target.files?.[0]
        if (!file) return
        e.target.value = ''
        setError('')
        setProcessing(true)
        try { setPhoto(await preparePhoto(file)) }
        catch { setError('Выберите читаемое изображение JPEG, PNG или WebP до 15 МБ.') }
        finally { setProcessing(false) }
      }}/>
    </label>
    {processing && <small role="status">Подготовка фото…</small>}
    {error && <small role="alert">{error}</small>}
    {preview && <img className="club-preview" alt="Предпросмотр документа" src={preview}/>}
    {request?.status === 'approved' && <small>До повторного подтверждения запись исчезнет из текущего пакета. Поданный ранее пакет сохранится.</small>}
    <button className="primary" disabled={busy || processing || !preview || !!error}><Send/>
      {request ? 'Отправить повторно' : 'Отправить ответственному'}
    </button>
    <button type="button" className="link" disabled={busy} onClick={close}>Отмена</button>
  </form>
}

function StudentCard({ draft, request, data, busy, change, switchTo }: Props & { draft: Draft; request?: ExternalRequest }) {
  const [editing, setEditing] = useState(false)
  const correction = request && returnedByCommission(data.submissions[0], request.id)
  if (request?.status === 'approved' && !correction) return null
  return <article className="card stack external">
    <small>{date(draft.date)} · {draft.category}</small>
    <strong>{draft.title}</strong>
    <span className={'status ' + (request && request.status !== 'pending' ? 'issue' : 'pending')}>
      {correction ? 'Пакет возвращён' : request ? status[request.status] : 'Черновик'}
    </span>
    {correction && <p className="decision-comment">{data.submissions[0].comment}</p>}
    {request?.comment && <p className="decision-comment">{request.comment}</p>}
    {request?.status === 'pending'
      ? <button className="secondary" disabled={busy} onClick={() => switchTo('reviewer')}>Перейти к ответственному</button>
      : editing
        ? <SendForm draft={draft} request={request} busy={busy} change={change} close={() => setEditing(false)}/>
        : <button className="secondary" disabled={busy} onClick={() => setEditing(true)}>
          <FileCheck/>{request ? 'Исправить документ' : 'Добавить документ'}
        </button>}
  </article>
}

function ReviewCard({ item, data, busy, change, switchTo }: Props & { item: ExternalRequest }) {
  const [comment, setComment] = useState('')
  const [image, setImage] = useState<'loading' | 'ok' | 'failed'>('loading')
  const pending = item.status === 'pending'
  const owner = data.students.find(person => person.id === item.studentId)
  const decide = (decision: 'approved' | 'revision') =>
    change({ type: 'reviewExternal', id: item.id, decision, comment }, () => setComment(''))
  return <article className="card stack external">
    <span className={'status ' + (pending ? 'pending' : item.status === 'revision' ? 'issue' : '')}>{status[item.status]}</span>
    <div><strong>{item.draft.title}</strong><small>{date(item.draft.date)} · {item.draft.category}</small></div>
    <div><strong>{owner?.name}</strong><small>{owner?.group} · {item.role}</small></div>
    <div>{item.documentType} · {item.result}<small>{item.organizer} · {item.level} уровень</small></div>
    {pending && !item.photo && <button className="secondary" disabled={busy}
      onClick={() => change({ type: 'viewExternal', id: item.id }, () => {})}><Eye/>Открыть фото</button>}
    {pending && item.photo && <>
      <img src={item.photo} alt="Фото внешнего документа" onLoad={() => setImage('ok')} onError={() => setImage('failed')}/>
      {image === 'failed' && <small role="alert">Фото не читается. Запросите замену.</small>}
      <label className="field">Комментарий студенту
        <textarea placeholder="При возврате укажите, что исправить" maxLength={500}
          value={comment} onChange={e => setComment(e.target.value)}/>
      </label>
      <button className="primary" disabled={busy || image !== 'ok'} onClick={() => decide('approved')}>
        <BadgeCheck/>Принять документ
      </button>
      <button className="secondary" disabled={busy || image === 'loading' || comment.trim().length < 3}
        onClick={() => decide('revision')}><RotateCcw/>Вернуть на доработку</button>
    </>}
    {item.comment && <p className="decision-comment">{item.comment}</p>}
    {!pending && <button className="secondary" disabled={busy} onClick={() => switchTo(item.studentId)}>
      В профиль · {owner?.name}
    </button>}
  </article>
}

export function ExternalPanel(props: Props) {
  const { data } = props
  if (data.actor === 'reviewer') return <div className="stack">
    <h1>Внешние достижения</h1>
    <p>Сверьте данные и результат с фотографией. Принятый документ появится в профиле студента.</p>
    {!data.external.length && <div className="empty">Студенты пока не прислали документы.</div>}
    {data.external.map(item => <ReviewCard key={item.id} {...props} item={item}/>)}
  </div>
  return <>{data.drafts.map(draft => {
    const request = data.external.find(item => item.draft.title === draft.title && item.draft.date === draft.date)
    return <StudentCard key={request?.id || draft.date + draft.title} {...props} draft={draft} request={request}/>
  })}</>
}
