import type { Action, State } from '../shared/types.ts'

async function request(path: string, actor?: string, action?: Action) {
  const headers = new Headers()
  if (actor) headers.set('X-Demo-Actor', actor)
  if (action) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch('/api/' + path, {
      headers,
      method: action ? 'POST' : 'GET',
      body: action ? JSON.stringify(action) : undefined,
    })
  } catch {
    throw new Error('Нет связи с демо-сервером. Проверьте подключение и повторите попытку.')
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error || 'Не удалось выполнить действие.')
  }
  return response
}

async function stateFrom(response: Response): Promise<State> {
  const state: State = await response.json()
  window.dispatchEvent(new CustomEvent('demo-state', { detail: state }))
  return state
}

export async function getState(): Promise<State> {
  return stateFrom(await request('state'))
}

export async function act(actor: string, action: Action): Promise<State> {
  return stateFrom(await request('actions', actor, action))
}

function temporaryUrl(file: Blob) {
  const url = URL.createObjectURL(file)
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return url
}

function saveFile(file: Blob, filename: string) {
  const link = document.createElement('a')
  link.href = temporaryUrl(file)
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
}

export async function downloadPackage(actor: string, period: string, part?: string, exclude?: string): Promise<void> {
  const params = new URLSearchParams({ period })
  if (part) params.set('part', part)
  if (exclude) params.set('exclude', exclude)
  const file = await (await request('package?' + params, actor)).blob()
  saveFile(file, part ? 'pgas-' + part + '.pdf' : 'pgas.pdf')
  window.dispatchEvent(new Event('demo-export'))
}

export async function downloadRoster(actor: string, eventId: string) {
  saveFile(await (await request('roster/' + encodeURIComponent(eventId), actor)).blob(), 'roster.pdf')
}

export async function downloadSubmission(actor: string, id: number) {
  saveFile(await (await request('pgas/' + id, actor)).blob(), 'pgas-' + id + '.pdf')
}

export async function viewEvidence(actor: string, achievementId: string): Promise<void> {
  const path = 'evidence/' + encodeURIComponent(achievementId)
  if (navigator.pdfViewerEnabled === false) {
    saveFile(await (await request(path, actor)).blob(), 'evidence.pdf')
    return
  }
  // Open before the first await so the browser still recognises a user gesture.
  const tab = window.open('about:blank', '_blank')
  if (!tab) throw new Error('Разрешите открывать новые вкладки для просмотра грамоты.')
  tab.opener = null
  try {
    const file = await (await request(path, actor)).blob()
    tab.location.replace(temporaryUrl(file))
  } catch (error) {
    tab.close()
    throw error
  }
}
