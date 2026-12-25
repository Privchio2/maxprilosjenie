import { createRequire } from 'node:module'
import PDFDocument from 'pdfkit'
import { brand, type Achievement, type Portfolio, type Student } from '../shared/types.ts'

// Embedded fonts keep Cyrillic selectable even on a phone without these fonts.
const resolve = createRequire(import.meta.url).resolve
const regular = resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf')
const bold = resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf')
const ink = '#1B2041'
const accent = '#5146E5'
const muted = '#4F5977'
const pale = '#F2F4FF'
const line = '#D8DEEF'
const left = 36
const width = 770 // Landscape A4 less the two margins

function font(doc: PDFKit.PDFDocument, size: number, heavy = false, color = ink) {
  return doc.font(heavy ? 'Bold' : 'Regular').fontSize(size).fillColor(color)
}

function startPage(doc: PDFKit.PDFDocument, label: string) {
  doc.addPage()
  // Match the medal in public/art/brand.svg without rasterizing the logo.
  doc.save().translate(left, 21).scale(0.75)
  doc.roundedRect(0, 0, 40, 40, 13).fill(accent)
  doc.path('M13 21l6 3-4 9-2-4-5 1Z M27 21l-6 3 4 9 2-4 5 1Z').fill('#D2FF90')
  doc.circle(20, 16, 10).lineWidth(1.5).fillAndStroke('#FFFFFF', accent)
  doc.path('M20 9q1 6 7 7-6 1-7 7-1-6-7-7 6-1 7-7Z').fill(accent)
  doc.restore()
  font(doc, 18, true, accent).text(brand, left + 38, 25)
  font(doc, 10, true, muted).text(label, left, 32, { width, align: 'right' })
}

function footer(doc: PDFKit.PDFDocument, page: number, total: number) {
  doc.moveTo(left, 542).lineTo(left + width, 542).lineWidth(1).stroke(line)
  font(doc, 10, true, accent).text('ДЕМО', left, 552)
  font(doc, 10, false, muted).text('Все данные вымышлены. Документ не имеет официальной силы.', left + 47, 552)
  font(doc, 10, true).text(`Стр. ${page} из ${total}`, left, 552, { width, align: 'right' })
}

function date(value: string) {
  return value.split('-').reverse().join('.')
}

const columns = [
  ['№', 34], ['Пункт\nположения', 89], ['Достижение', 175], ['Уровень\nдостижения', 101],
  ['Уровень\nмероприятия', 117], ['Функция\nстудента', 103], ['Вид\nдеятельности', 151],
] as const

function listPage(doc: PDFKit.PDFDocument, student: Student) {
  startPage(doc, 'ПГАС  /  ОСЕННИЙ СЕМЕСТР 2026')
  font(doc, 24, true).text('Перечень достижений для ПГАС', left, 65)
  font(doc, 13, true).text(student.name, left, 110)
  font(doc, 11, false, muted).text(`Группа ${student.group}   ·   ${student.department}`, left, 132)

  doc.roundedRect(left, 164, width, 44, 6).fill(ink)
  let x = left
  for (const [label, w] of columns) {
    font(doc, 10, true, '#FFFFFF').text(label, x + 7, 173, { width: w - 14 })
    x += w
  }
  font(doc, 10, false, muted).text(
    'Нажмите на строку, чтобы открыть приложение с тем же номером. Пункт положения уточняет вуз.',
    left, 507, { width },
  )
  return 208
}

function list(doc: PDFKit.PDFDocument, student: Student, items: Achievement[]) {
  let y = listPage(doc, student)
  items.forEach(({ event, role }, index) => {
    const cells = [
      String(index + 1), 'Уточнить', [event.title, event.team, date(event.date)].filter(Boolean).join('\n'),
      event.award, event.level, role, event.category,
    ]
    const heights = columns.map(([, w], i) =>
      font(doc, 10, i === 0).heightOfString(cells[i], { width: w - 14 }),
    )
    const height = Math.ceil(Math.max(...heights)) + 18
    if (y + height > 492) y = listPage(doc, student)
    doc.addNamedDestination(`row-${index + 1}`, 'Fit')
    doc.goTo(left, y, width, height, `award-${index + 1}`)
    if (index % 2 === 0) doc.rect(left, y, width, height).fill(pale)
    let x = left
    columns.forEach(([, w], i) => {
      font(doc, 10, i === 0, i === 0 ? accent : ink).text(cells[i], x + 7, y + 9, { width: w - 14 })
      x += w
    })
    y += height
    doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.5).stroke(line)
  })
}

function certificate(doc: PDFKit.PDFDocument, student: Student, item: Achievement, number?: number) {
  const { event, role, confirmedAt, confirmedBy } = item
  startPage(doc, number ? `ПРИЛОЖЕНИЕ № ${number}  /  ОБРАЗЕЦ` : 'ПОДТВЕРЖДЕНИЕ  /  ОБРАЗЕЦ')

  if (number) {
    doc.addNamedDestination(`award-${number}`, 'Fit')
    font(doc, 11, true, accent).text('← К перечню', left + 150, 31, { goTo: `row-${number}` })
  }

  // Vector ornament confined to the corners, leaving the text area clear.
  doc.save().roundedRect(left, 75, width, 444, 18).clip()
  doc.rect(left, 75, width, 444).fill(pale)
  for (const [x, y] of [[left, 75], [left + width, 519]]) {
    doc.circle(x, y, 132).fill(accent)
    doc.circle(x, y, 87).fill('#D2FF90')
    doc.circle(x, y, 47).fill(ink)
    doc.circle(x, y, 154).lineWidth(1).stroke(accent)
  }
  doc.restore()

  const center = (value: string, y: number, size: number, heavy = false, color = ink) =>
    font(doc, size, heavy, color).text(value, left + 140, y, { width: width - 280, align: 'center' })

  center(event.award, 126, 32, true, accent)
  center([event.title, event.team].filter(Boolean).join('  ·  '), 193, 18, true)
  center(`${date(event.date)}   ·   ${event.level} уровень`, 228, 12, false, muted)
  doc.moveTo(361, 269).lineTo(481, 269).lineWidth(1).stroke('#B6B7E2')
  center(student.name, 293, 24, true)
  center(`${role}   ·   Группа ${student.group}`, 338, 14)
  center('Участие подтверждено', 401, 12, true, '#15724E')
  const timestamp = new Date(confirmedAt).toLocaleString('ru-RU', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Moscow',
  })
  center(`${confirmedBy}   ·   ${timestamp} МСК`, 425, 11, false, muted)
}

function render(title: string, draw: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4', layout: 'landscape', margin: 0, lang: 'ru-RU',
      bufferPages: true, autoFirstPage: false, info: { Title: title, Author: brand },
    })
    const chunks: Buffer[] = []
    doc.on('data', chunk => chunks.push(chunk))
    doc.on('error', reject)
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.registerFont('Regular', regular).registerFont('Bold', bold)
    draw(doc)
    const { count } = doc.bufferedPageRange()
    for (let i = 0; i < count; i++) {
      doc.switchToPage(i)
      footer(doc, i + 1, count)
    }
    doc.end()
  })
}

export async function packagePdf({ student, achievements }: Portfolio): Promise<Buffer> {
  if (!achievements.length) throw new Error('Нет подтверждённых достижений')
  const items = [...achievements].sort((a, b) =>
    a.event.category.localeCompare(b.event.category, 'ru') || a.event.date.localeCompare(b.event.date),
  )
  return render('Пакет ПГАС · Демо', doc => {
    list(doc, student, items)
    items.forEach((item, index) => certificate(doc, student, item, index + 1))
  })
}

export function evidencePdf(student: Student, achievement: Achievement): Promise<Buffer> {
  return render('Подтверждение участия · Демо', doc => certificate(doc, student, achievement))
}
