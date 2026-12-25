import '@fontsource/manrope/cyrillic-400.css'
import '@fontsource/manrope/latin-400.css'
import '@fontsource/manrope/cyrillic-500.css'
import '@fontsource/manrope/latin-500.css'
import '@fontsource/manrope/cyrillic-600.css'
import '@fontsource/manrope/latin-600.css'
import '@fontsource/manrope/cyrillic-700.css'
import '@fontsource/manrope/latin-700.css'
import '@fontsource/manrope/cyrillic-800.css'
import '@fontsource/manrope/latin-800.css'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BadgeCheck, Building2, CalendarDays, MessageCircle, Check, ChevronDown, CircleAlert, Files, RefreshCw,
  RotateCcw, UserRound, UsersRound, X, Drama, ClipboardCheck,
} from 'lucide-react'
import { brand, tagline, type Action, type CampusEvent, type State } from '../shared/types'
import { act, downloadPackage, downloadRoster, downloadSubmission, getState, viewEvidence } from './api'
import { clubActors } from '../shared/club'
import { ExternalPanel } from './external'
import { ClubPage, Membership } from './club'
import { Commission } from './commission'
import { Agenda, EventDetails } from './agenda'
import { Organizer } from './organizer'
import { DraftForm, PortfolioPage } from './portfolio'
import { Inbox, Requests } from './requests'
import './app.css'

type Tab = 'Афиша' | 'Профиль' | 'ПГАС' | 'Справки'
const tabs = [
  ['Афиша', CalendarDays],
  ['Профиль', UserRound],
  ['ПГАС', Files],
  ['Справки', MessageCircle],
] as const

type Overlay =
  | { kind: 'roles' | 'reset' | 'draft' }
  | { kind: 'details' | 'registered' | 'confirmed'; event: CampusEvent }

function Sheet({ children, close }: { children: ReactNode; close: () => void }) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const target = document.activeElement
    panel.current?.focus()
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('keydown', escape)
      if (target instanceof HTMLElement) target.focus({ preventScroll: true })
    }
  }, [close])

  return <div className="backdrop" onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div role="dialog" aria-modal="true" aria-labelledby="sheet-title" className="sheet stack" ref={panel} tabIndex={-1}>
      <button className="icon-btn close-sheet" aria-label="Закрыть" onClick={close}><X /></button>
      {children}
    </div>
  </div>
}

function App() {
  const [data, setData] = useState<State>()
  const [tab, setTab] = useState<Tab>('Афиша')
  const [overlay, show] = useState<Overlay | null>(null)
  const [eventId, select] = useState('')
  const [error, setError] = useState('')
  const [exported, setExported] = useState(false)
  const [busy, setBusy] = useState(false)
  const content = useRef<HTMLElement>(null)
  const previous = useRef('')

  const go = (next: Tab) => {
    setExported(false)
    setTab(next)
    show(null)
    setError('')
    content.current?.scrollTo(0, 0)
  }

  async function run(task: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось выполнить действие')
    } finally {
      setBusy(false)
    }
  }
  function load() {
    void run(async () => {
      const state = await getState()
      setData(state)
      go(state.submissions[0]?.decidedAt && !state.submissions[0]?.readAt ? 'ПГАС' : 'Афиша')
    })
  }
  useEffect(load, [])

  const notice = error && <div role="alert" className="notice">
    <CircleAlert />
    <span>{error}</span>
    <button className="icon-btn" title="Обновить данные" aria-label="Обновить данные" onClick={load}><RefreshCw /></button>
    {data && <button className="icon-btn" aria-label="Скрыть ошибку" onClick={() => setError('')}><X /></button>}
  </div>
  if (!data) return <div className="splash stack">
    <img alt="" src="/art/brand.svg" width="56" height="56"/>
    <h1>{brand}</h1>
    <p>{tagline}</p>
    {notice || <span role="status">Загружаем афишу…</span>}
  </div>

  const { actor, students, events, registrations } = data
  const organizer = actor === 'organizer'
  const office = actor === 'office'
  const reviewer = actor === 'reviewer'
  const commission = actor === 'commission'
  const club = clubActors.some(person => person.id === actor)
  const label = reviewer ? 'Ответственный' : organizer ? 'Организатор' : office ? 'Сотрудник' : commission ? 'Комиссия'
    : actor === 'club' ? 'Студклуб' : club ? 'Номер' : 'Студент'
  const unread = data.submissions[0]?.decidedAt && !data.submissions[0]?.readAt
  const submittedPdf = (id: number) => void run(() => downloadSubmission(actor, id))
  const student = students.find(item => item.id === actor)
  const returnId = previous.current || students[0].id
  const activeEvent = events.find(item => item.id === eventId) || events[0]
  const currentStudent = students.find(item => item.id === returnId)!
  const close = () => { if (!busy) { show(null); setError('') } }
  function change(action: Action, done: () => void) {
    void run(async () => {
      setData(await act(actor, action))
      done()
    })
  }
  function switchTo(next: string, from?: CampusEvent) {
    if (actor === next) return close()
    change({ type: 'switch', actor: next }, () => {
      if (student) previous.current = actor
      select(from?.id || '')
      go(next === 'organizer' ? 'Афиша' : commission ? 'ПГАС' : office || next === 'office' ? 'Справки' : 'Профиль')
    })
  }
  function register(event: CampusEvent) {
    change({ type: 'register', eventId: event.id }, () => show({ kind: 'registered', event }))
  }
  const actionAfterSignup = (event: CampusEvent) => switchTo('organizer', event)
  const initials = (name: string) => name.split(' ').slice(0, 2).map(part => part[0]).join('')

  return <>
    <div className="app" inert={!!overlay} aria-busy={busy}>
      <header className="app-bar">
        <div className="brand"><img alt="" src="/art/brand.svg" width="34" height="34"/>{brand}</div>
        <button className="role-btn" onClick={() => show({ kind: 'roles' })} aria-haspopup="dialog">
          Демо · {label} <ChevronDown size={16}/>
        </button>
      </header>
      <main className="content" ref={content}>
        {club ? <ClubPage key={actor} data={data} busy={busy} change={change} switchTo={switchTo}/>
          : reviewer ? <div className="stack">
            <ExternalPanel data={data} busy={busy} change={change} switchTo={switchTo}/>
            <details className="card">
              <summary>Подтвердить работу за период</summary>
              <Membership data={data} busy={busy} change={change} switchTo={switchTo}/>
            </details>
          </div>
          : commission ? <Commission data={data} busy={busy} change={change} switchTo={switchTo} pdf={submittedPdf}/>
          : office ? <Inbox data={data} busy={busy} change={change} switchTo={switchTo}/>
          : organizer
          ? <Organizer key={activeEvent.id} event={activeEvent} data={data} busy={busy}
              change={change} roster={() => void run(() => downloadRoster(actor, activeEvent.id))}
              onCreated={id => { select(id); content.current?.scrollTo(0, 0) }}
              select={id => { select(id); content.current?.scrollTo(0, 0) }}
              confirm={participants => change({
                type: 'confirm', eventId: activeEvent.id, participants, evidence: 'sample',
              }, () => {
                if (!participants.some(person => person.studentId === returnId)) {
                  previous.current = participants[0].studentId
                }
                show({ kind: 'confirmed', event: activeEvent })
              })}
              returnToStudent={() => switchTo(returnId)}/>
          : tab === 'Справки'
            ? <Requests key={actor} data={data} busy={busy} student={student!} change={change} switchTo={switchTo}/>
          : tab === 'Афиша'
            ? <Agenda data={data} register={register} busy={busy} change={change}
                open={event => show({ kind: 'details', event })}/>
            : <PortfolioPage key={actor + tab} data={data} student={student!} pack={tab === 'ПГАС'}
                change={change} switchTo={switchTo} pdf={submittedPdf}
                go={go} busy={busy} addDraft={() => show({ kind: 'draft' })}
                confirm={actionAfterSignup}
                evidence={id => void run(() => viewEvidence(actor, id))}
                exported={exported} download={(period, part, exclude) => run(async () => {
                  setExported(false)
                  await downloadPackage(actor, period, part, exclude)
                  setExported(true)
                })}/>}
      </main>
      {student && <nav aria-label="Разделы">
        {tabs.map(([name, Icon]) =>
          <button key={name} onClick={() => go(name)} aria-current={tab === name ? 'page' : undefined}>
            <Icon size={22} />{name}{name === 'ПГАС' && unread && <i className="unread" title="Новое решение"/>}
          </button>)}
      </nav>}
    </div>
    {overlay && <Sheet key={overlay.kind} close={close}>
      {overlay.kind === 'roles' && <>
        <h2 id="sheet-title">Демо-роль</h2>
        <p>Все данные вымышлены. Переключайтесь между участниками одного семестра.</p>
        <div className="roles">
          {students.map(person =>
            <button key={person.id} onClick={() => switchTo(person.id)} disabled={busy}>
              <span className="avatar">{initials(person.name)}</span>
              <span>{person.name}<small>Студент · {person.group}</small></span>
              {actor === person.id && <Check aria-label="Выбрано"/>}
            </button>)}
          <button onClick={() => switchTo('organizer')} disabled={busy}>
            <span className="avatar"><UsersRound /></span>
            <span>Организатор<small>Мероприятия и посещаемость</small></span>
            {organizer && <Check aria-label="Выбрано"/>}
          </button>
          {clubActors.map(person =>
            <button key={person.id} disabled={busy} onClick={() => switchTo(person.id)}>
              <span className="avatar"><Drama/></span>
              <span>{person.name}<small>{person.id === 'club' ? 'Состав и назначение руководителей' : 'Руководитель номера'}</small></span>
              {actor === person.id && <Check aria-label="Выбрано"/>}
            </button>)}
          <button onClick={() => switchTo('reviewer')} disabled={busy}>
            <span className="avatar"><ClipboardCheck/></span>
            <span>Ответственный<small>Внешние достижения и общественная работа</small></span>
            {reviewer && <Check aria-label="Выбрано"/>}
          </button>
          <button onClick={() => switchTo('commission')} disabled={busy}>
            <span className="avatar"><ClipboardCheck/></span>
            <span>Комиссия ПГАС<small>Проверка пакетов и решения</small></span>
            {commission && <Check aria-label="Выбрано"/>}
          </button>
          <button onClick={() => switchTo('office')} disabled={busy}>
            <span className="avatar"><Building2/></span>
            <span>Сотрудник<small>Входящие заявления</small></span>
            {office && <Check aria-label="Выбрано"/>}
          </button>
        </div>
        <button className="link" onClick={() => show({ kind: 'reset' })}><RotateCcw/>Сбросить демо</button>
      </>}
      {overlay.kind === 'reset' && <>
        <h2 id="sheet-title">Сбросить демо?</h2>
        <p>Все записи, подтверждения, заявления и черновики в этом демо вернутся к исходному состоянию.</p>
        <button className="primary danger" disabled={busy} onClick={() => change({ type: 'reset' }, () => {
          previous.current = ''
          select('')
          go('Афиша')
        })}>Да, сбросить</button>
        <button className="link" onClick={close}>Отмена</button>
      </>}
      {overlay.kind === 'details' && <EventDetails event={overlay.event} busy={busy} register={register} data={data} change={change}
        registration={registrations.find(row => row.eventId === overlay.event.id)} profile={() => go('Профиль')}/>}
      {overlay.kind === 'registered' && <>
        <BadgeCheck className="success-icon"/>
        <h2 id="sheet-title">Вы записаны</h2>
        <p>{overlay.event.title} · {student?.name}</p>
        <p>Достижение появится в профиле, когда организатор подтвердит участие. В демо можно сразу перейти к этому шагу.</p>
        <button className="primary" disabled={busy} onClick={() => actionAfterSignup(overlay.event)}>Перейти к организатору</button>
        <button className="link" onClick={close}>Остаться на афише</button>
      </>}
      {overlay.kind === 'confirmed' && <>
        <BadgeCheck className="success-icon"/>
        <h2 id="sheet-title">Участие подтверждено</h2>
        <p>Документ добавлен в профили отмеченных участников.</p>
        <button className="primary" disabled={busy} onClick={() => switchTo(returnId)}>Вернуться в профиль</button>
        <small className="center">{currentStudent.name} · {currentStudent.group}</small>
        <button className="link" onClick={close}>Остаться организатором</button>
      </>}
      {overlay.kind === 'draft' && <DraftForm busy={busy}
        save={draft => change({ type: 'draft', draft }, () => show(null))}/>}
    </Sheet>}
    {notice}
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
