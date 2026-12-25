import { brand, tagline, type State } from '../shared/types.ts'
import { clubActors } from '../shared/club.ts'
import './host.css'

document.title = brand + ' · Пакет ПГАС'
document.getElementById('tagline')!.textContent = tagline
document.getElementById('brand')!.textContent = brand

const device = document.querySelector<HTMLSelectElement>('#device')!
device.addEventListener('change', () => {
  document.getElementById('device-frame')!.style.setProperty('--width', device.value + 'px')
})

const steps = document.querySelectorAll<HTMLElement>('.guide li')
function guide(active: number) {
  steps.forEach((step, index) => {
    step.classList.toggle('is-done', index < active)
    step.querySelector('span')!.textContent = index < active ? '✓' : String(index + 1)
    if (index === active) step.setAttribute('aria-current', 'step')
    else step.removeAttribute('aria-current')
  })
}

window.addEventListener('demo-state', event => {
  const state = (event as CustomEvent<State>).detail
  const last = state.submissions[0]
  if (state.actor === 'commission') {
    guide(3)
  } else if (state.actor === 'organizer' || clubActors.some(p => p.id === state.actor)) {
    guide(1)
  } else if (last && last.status !== 'revision') {
    guide(last.decidedAt ? 4 : 3)
  } else {
    guide(state.clubItems.length || state.registrations.some(r => r.achievement) ? 2 : state.registrations.length ? 1 : 0)
  }
})
guide(0)
