import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUp, BadgeCheck, Bot, Building2, Check, ExternalLink, Send } from 'lucide-react'
import type { Change, State, Student } from '../shared/types'
import { routes, terms, type Application, type CertificateKind, type Term } from '../shared/requests'
import { faqUrl, formsUrl, identify, topics } from './certificates'
import './requests.css'

type Controls = {
  busy: boolean
  change: Change
  switchTo: (actor: string) => void
}

const labels = {
  pending: 'Ожидает приёма',
  received: 'Принято сотрудником',
  revision: 'Нужно исправить',
  ready: 'Готова к выдаче',
  issued: 'Справка выдана',
}

function stamp(value: string) {
  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Moscow',
  }) + ' МСК'
}

type StatementProps = Pick<Application, 'applicant' | 'kind' | 'copies' | 'term'>

function Statement({ applicant, kind, copies, term }: StatementProps) {
  return <div className="card stack statement">
    <small>Получатель</small>
    <strong className="row"><Building2 size={20}/>{routes[kind]}</strong>
    <small>Заявитель</small>
    <strong>{applicant.name} · {applicant.group}</strong>
    <span>{applicant.department}</span>
    <p>{term ? 'Прошу выдать справку о периоде обучения с перечнем дисциплин и оценками.'
      : 'Прошу выдать справку с места учёбы для предъявления по месту требования.'}</p>
    {term && <strong>{terms[term]}</strong>}
    <strong>Количество экземпляров — {copies}</strong>
  </div>
}

function Receipt({ item }: { item: Application }) {
  const { status, comment } = item
  const tone = status === 'pending' ? 'pending' : status === 'revision' ? 'issue' : ''
  return <div className="stack receipt">
    <strong>Заявление № {item.id}</strong>
    <span role="status" className={'status ' + tone}>
      {!tone && <BadgeCheck size={17}/>}{labels[status]}
    </span>
    <small>Отправлено в демо · {stamp(item.sentAt)}</small>
    {item.receivedAt && <small>Приём подтверждён · {stamp(item.receivedAt)}</small>}
    {item.readyAt && <small>Подготовлено · {stamp(item.readyAt)}</small>}
    {item.issuedAt && <small>Выдано · {stamp(item.issuedAt)}</small>}
    {comment && <div className="decision-comment">
      <small>{status === 'revision' ? 'Комментарий сотрудника' : 'Исправлено по замечанию'}</small>{comment}
    </div>}
    {item.document && <details className="certificate-document">
      <summary>Открыть справку</summary>
      <p>{item.document}</p>
      <a download={'demo-' + item.kind + '-' + item.id + '.txt'}
        href={'data:text/plain;charset=utf-8,' + encodeURIComponent(item.document)}>Скачать справку (TXT)</a>
    </details>}
  </div>
}

function Incoming({ item, busy, change, switchTo }: Controls & { item: Application }) {
  const [comment, setComment] = useState('')
  const { id, status } = item
  return <article className="card stack">
    <Receipt item={item}/>
    <Statement {...item}/>
    {status === 'pending' && <button className="primary" disabled={busy}
      onClick={() => change({ type: 'receive', id }, () => {})}>
      <Check/>Подтвердить приём
    </button>}
    {status === 'received' && <>
      <button className="primary" disabled={busy}
        onClick={() => change({ type: 'readyRequest', id }, () => {})}>Отметить готовность</button>
      <details className="request-return">
        <summary>Вернуть на исправление</summary>
        <div className="stack">
          <label className="field">Комментарий сотрудника
            <textarea rows={3} value={comment} maxLength={300} onChange={e => setComment(e.target.value)}
              placeholder="Например, уточните число экземпляров"/>
          </label>
          <small>Укажите, что нужно изменить. Не вводите личные данные.</small>
          <button className="secondary" disabled={busy || !comment.trim()}
            onClick={() => change({ type: 'returnRequest', id, comment }, () => setComment(''))}>Отправить замечание</button>
        </div>
      </details>
    </>}
    {status === 'ready' && <button className="primary" disabled={busy}
      onClick={() => change({ type: 'issueRequest', id }, () => {})}>Выдать справку</button>}
    <button className="secondary" disabled={busy} onClick={() => switchTo(item.studentId)}>
      <ArrowLeft/>Вернуться к студенту
    </button>
  </article>
}

export function Inbox({ data, ...controls }: Controls & { data: State }) {
  return <div className="stack">
    <h1>Входящие</h1>
    <p>Деканат и учебный отдел. Здесь вы принимаете заявления и выдаёте вымышленные справки в демо.</p>
    {!data.applications.length && <div className="empty"><Building2/><h2>Заявлений пока нет</h2>
      <p>Откройте «Справки» в роли студента.</p></div>}
    {data.applications.map(item => <Incoming key={item.id} item={item} {...controls}/>)}
  </div>
}

type Form = { kind: CertificateKind; previous?: Application }

function ApplicationForm({ kind, previous, student, change, busy, close }:
  Form & Pick<Controls, 'change' | 'busy'> & { student: Student; close: () => void }) {
  const [copies, setCopies] = useState(previous?.copies ?? 1)
  const [term, setTerm] = useState<Term>(previous?.term ?? 'autumn')
  const [preview, setPreview] = useState(false)
  const top = useRef<HTMLHeadingElement>(null)
  useEffect(() => { top.current?.closest('main')?.scrollTo(0, 0) }, [preview])
  const period = kind === 'period' ? term : undefined

  function send() {
    if (previous) change({ type: 'resubmit', id: previous.id, copies, term: period }, close)
    else change({ type: 'submit', kind, copies, term: period }, close)
  }

  if (preview) return <section className="stack">
    <h1 ref={top}>Предпросмотр</h1>
    <Statement applicant={student} kind={kind} copies={copies} term={period ?? null}/>
    <p>Заявление появится только в демо-кабинете сотрудника. В университет ничего не поступит.</p>
    <button className="primary" disabled={busy} onClick={send}><Send/>{previous ? 'Отправить повторно' : 'Отправить'}</button>
    <button className="link" disabled={busy} onClick={() => setPreview(false)}>Изменить</button>
  </section>

  return <section className="stack">
    <h1 ref={top}>{previous ? 'Исправить заявление № ' + previous.id : 'Новое заявление'}</h1>
    <h2>{topics[kind].name}</h2>
    {previous && <div className="decision-comment"><small>Комментарий сотрудника</small>{previous.comment}</div>}
    <div className="card stack">
      <small>Из демо-профиля</small>
      <strong>{student.name}</strong>
      <span>{student.group} · {student.department}</span>
    </div>
    {period && <label className="field">Период обучения
      <select value={period} onChange={e => setTerm(e.target.value as Term)}>
        {Object.entries(terms).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>}
    <label className="field">Количество экземпляров
      <select value={copies} onChange={e => setCopies(Number(e.target.value))}>
        {[1, 2, 3].map(n => <option key={n}>{n}</option>)}
      </select>
    </label>
    <p>Получатель — {routes[kind]}. Реальный маршрут и состав полей уточните в вузе.</p>
    <button className="primary" onClick={() => setPreview(true)}>Предпросмотр</button>
    <button className="link" onClick={close}>Назад к справкам</button>
  </section>
}

export function Requests({ data, student, change, switchTo, busy }: Controls & { data: State; student: Student }) {
  const [question, setQuestion] = useState('')
  const [input, setInput] = useState('')
  const [form, setForm] = useState<Form>()
  const top = useRef<HTMLHeadingElement>(null)
  useEffect(() => { top.current?.closest('main')?.scrollTo(0, 0) }, [form, question])
  const topic = identify(question)
  const active = data.applications.some(item => item.kind === topic?.kind && item.status !== 'issued')

  function ask(value: string) {
    setQuestion(value.trim())
    setInput('')
  }

  if (form) return <ApplicationForm {...form} student={student} change={change} busy={busy}
    close={() => { setForm(undefined); ask('') }}/>

  return <section className="stack">
    <h1 ref={top}>Справки</h1>
    {!question && data.applications.length > 0 && <section className="stack" aria-label="Мои заявления">
      {data.applications.map((item, i) => <article className="card stack" key={item.id}>
        <Receipt item={item}/>
        <span>{topics[item.kind].name} · {item.copies} экз.</span>
        {item.term && <small>{terms[item.term]}</small>}
        <small>{routes[item.kind]}. В университет не отправлено.</small>
        {item.status === 'revision' && <button className="primary" disabled={busy}
          onClick={() => setForm({ kind: item.kind, previous: item })}>Исправить заявление</button>}
        {i === 0 && <button className="secondary" disabled={busy} onClick={() => switchTo('office')}>
          <Building2/>Кабинет сотрудника
        </button>}
      </article>)}
    </section>}
    <div className="row"><span className="bot-avatar"><Bot size={24}/></span>
      <div><strong>Помощник</strong><small>Локальный чат · Демо</small></div>
    </div>
    {!question ? <>
      <div className="bubble">Подскажу, какую справку выбрать, и помогу заполнить заявление. Что хотите узнать?</div>
      {Object.values(topics).map(item => <button key={item.name} className="suggest"
        onClick={() => ask(item.question)}>{item.question}</button>)}
    </> : <>
      <div className="bubble mine">{question}</div>
      <div className="bubble stack" aria-live="polite">
        {topic ? <>
          <strong>{topic.name}</strong>
          <span>{topic.answer}</span>
          <span>{active ? 'По этой справке уже есть открытое заявление.'
            : 'Имя, группу и подразделение возьму из демо-профиля. Выберите число экземпляров'
              + (topic.kind === 'period' ? ' и семестр.' : '.')}</span>
          <div className="source">
            <small>{topic.source}</small>
            <a href={formsUrl} target="_blank" rel="noreferrer">Бланки ВятГУ <ExternalLink size={14}/></a>
            {topic.kind === 'enrollment' && <a href={faqUrl} target="_blank" rel="noreferrer">Памятка ВятГУ <ExternalLink size={14}/></a>}
          </div>
        </> : <span>Я знаю две темы — справка по месту требования и справка о периоде обучения. Выберите вопрос из списка.</span>}
      </div>
      {topic && !active && <button className="primary" onClick={() => setForm({ kind: topic.kind })}>Заполнить заявление</button>}
      <button className="secondary" onClick={() => ask('')}>{active ? 'К заявлению' : 'К списку вопросов'}</button>
    </>}
    <form className="row ask" onSubmit={e => { e.preventDefault(); if (input.trim()) ask(input) }}>
      <input aria-label="Вопрос помощнику" maxLength={200} placeholder="Задайте вопрос" value={input}
        autoComplete="off" onChange={e => setInput(e.target.value)}/>
      <button className="primary" type="submit" aria-label="Задать вопрос" disabled={!input.trim()}><ArrowUp/></button>
    </form>
    <small>Не вводите личные данные. Вопрос обрабатывается на устройстве и не сохраняется.</small>
  </section>
}
