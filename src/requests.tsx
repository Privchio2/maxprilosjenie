import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUp, BadgeCheck, Bot, Building2, Check, ExternalLink, Send } from 'lucide-react'
import type { Action, Application, State, Student } from '../shared/types'
import { faqUrl, formsUrl, identify, topics } from './certificates'

const office = 'Деканат · Демо'
type Props = {
  data: State
  busy: boolean
  change: (action: Action, done: () => void) => void
  switchTo: (actor: string) => void
}

function stamp(value: string) {
  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Moscow',
  }) + ' МСК'
}

function Statement({ student, copies }: { student: Student; copies: number }) {
  return <div className="card stack statement">
    <small>Получатель</small>
    <strong className="row"><Building2 size={20}/>{office}</strong>
    <small>Заявитель</small>
    <strong>{student.name} · {student.group}</strong>
    <span>{student.department}</span>
    <p>Прошу выдать справку с места учёбы для предъявления по месту требования.</p>
    <strong>Количество экземпляров — {copies}</strong>
  </div>
}

function Receipt({ item }: { item: Application }) {
  return <div className="stack receipt">
    <strong>Заявление № {item.id}</strong>
    <span className={item.receivedAt ? 'status' : 'status pending'}>
      {item.receivedAt ? <><BadgeCheck size={17}/>Принято сотрудником</> : 'Ожидает приёма'}
    </span>
    <small>Отправлено в демо · {stamp(item.sentAt)}</small>
    {item.receivedAt && <small>Приём подтверждён · {stamp(item.receivedAt)}</small>}
  </div>
}

export function Inbox({ data, busy, change, switchTo }: Props) {
  return <div className="stack">
    <h1>Входящие</h1>
    <p>{office}. Приём заявления здесь не означает выдачу справки.</p>
    {!data.applications.length && <div className="empty"><Building2/><h2>Заявлений пока нет</h2>
      <p>Откройте «Справки» в роли студента.</p></div>}
    {data.applications.map(item => {
      const student = data.students.find(s => s.id === item.studentId)!
      return <article className="card stack" key={item.id}>
        <Receipt item={item}/>
        <Statement student={student} copies={item.copies}/>
        {!item.receivedAt && <button className="primary" disabled={busy}
          onClick={() => change({ type: 'receive', id: item.id }, () => {})}>
          <Check/>Подтвердить приём
        </button>}
        <button className="secondary" disabled={busy} onClick={() => switchTo(student.id)}>
          <ArrowLeft/>Вернуться к студенту
        </button>
      </article>
    })}
  </div>
}

export function Requests({ data, student, change, switchTo, busy }: Props & { student: Student }) {
  const [question, setQuestion] = useState('')
  const [input, setInput] = useState('')
  const [copies, setCopies] = useState(1)
  const [step, setStep] = useState<'chat' | 'form' | 'preview'>('chat')
  const top = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    top.current?.closest('main')?.scrollTo(0, 0)
  }, [step, question])
  const topic = identify(question)
  const pending = data.applications.some(item => !item.receivedAt)

  function ask(value: string) {
    setQuestion(value.trim())
    setInput('')
  }

  if (step === 'form') return <section className="stack">
    <h1 ref={top}>Новое заявление</h1>
    <h2>{topics.enrollment.name}</h2>
    <div className="card stack">
      <small>Из демо-профиля</small>
      <strong>{student.name}</strong>
      <span>{student.group} · {student.department}</span>
    </div>
    <label className="field">Количество экземпляров
      <select value={copies} onChange={e => setCopies(Number(e.target.value))}>
        {[1, 2, 3].map(n => <option key={n}>{n}</option>)}
      </select>
    </label>
    <p>Получатель в демо — деканат. Реальный маршрут и состав полей уточните в вузе.</p>
    <button className="primary" onClick={() => setStep('preview')}>Предпросмотр</button>
    <button className="link" onClick={() => setStep('chat')}>Назад в чат</button>
  </section>

  if (step === 'preview') return <section className="stack">
    <h1 ref={top}>Предпросмотр</h1>
    <Statement student={student} copies={copies}/>
    <p>Заявление появится только в демо-кабинете сотрудника. В университет ничего не поступит.</p>
    <button className="primary" disabled={busy} onClick={() =>
      change({ type: 'submit', kind: 'enrollment', copies }, () => {
        setQuestion('')
        setCopies(1)
        setStep('chat')
      })}><Send/>Отправить</button>
    <button className="link" disabled={busy} onClick={() => setStep('form')}>Изменить</button>
  </section>

  return <section className="stack">
    <h1 ref={top}>Справки</h1>
    {!question && data.applications.length > 0 && <section className="stack" aria-label="Мои заявления">
      {data.applications.map((item, i) => <article className="card stack" key={item.id}>
        <Receipt item={item}/>
        <span>{topics[item.kind].name} · {item.copies} экз.</span>
        <small>{office}. В университет не отправлено.</small>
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
          {topic === topics.enrollment && <span>Для демо понадобятся имя, группа, подразделение и число экземпляров. Данные возьму из вымышленного профиля.</span>}
          <div className="source">
            <small>{topic.source}</small>
            <a href={formsUrl} target="_blank" rel="noreferrer">Бланки ВятГУ <ExternalLink size={14}/></a>
            {topic === topics.enrollment && <a href={faqUrl} target="_blank" rel="noreferrer">Памятка ВятГУ <ExternalLink size={14}/></a>}
          </div>
        </> : <span>Я знаю две темы — справка по месту требования и справка о периоде обучения. Выберите вопрос из списка.</span>}
      </div>
      {topic === topics.enrollment && !pending && <button className="primary" onClick={() => setStep('form')}>Заполнить заявление</button>}
      <button className="secondary" onClick={() => ask('')}>{pending ? 'К заявлению' : 'К списку вопросов'}</button>
    </>}
    <form className="row ask" onSubmit={e => { e.preventDefault(); if (input.trim()) ask(input) }}>
      <input aria-label="Вопрос помощнику" maxLength={200} placeholder="Задайте вопрос" value={input}
        autoComplete="off" onChange={e => setInput(e.target.value)}/>
      <button className="primary" type="submit" aria-label="Задать вопрос" disabled={!input.trim()}><ArrowUp/></button>
    </form>
    <small>Не вводите личные данные. Вопрос обрабатывается на устройстве и не сохраняется.</small>
  </section>
}
