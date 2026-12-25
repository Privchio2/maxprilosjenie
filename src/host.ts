import { brand, tagline, type State } from '../shared/types.ts'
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
  if (state.actor === 'organizer') {
    guide(1)
  } else {
    guide(state.registrations.some(r => r.achievement) ? 2 : state.registrations.length ? 1 : 0)
  }
})
window.addEventListener('demo-export', () => guide(3))
guide(0)
