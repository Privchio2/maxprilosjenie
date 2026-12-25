import { ordered, parts, periods, section } from '../shared/pgas.ts'
import { DomainError } from './errors.ts'
import { createRequire } from 'node:module'
import PDFDocument from 'pdfkit'
import { brand, type Achievement, type Portfolio, type Roster, type Student } from '../shared/types.ts'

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
  font(doc, 10, true, accent).text('Демо — не для подачи', left, 552)
  font(doc, 10, false, muted).text('Все данные вымышлены. Документ не имеет официальной силы.', left + 153, 552)
  font(doc, 10, true).text(`Стр. ${page} из ${total}`, left, 552, { width, align: 'right' })
}

function date(value: string) {
  return value.split('-').reverse().join('.')
}

const columns = [
  ['№', 27], ['Пункт\nПоложения', 75], ['Достижение', 246],
  ['Уровень\nдостижения\n(если применимо)', 99],
  ['Уровень\nмероприятия\n(если применимо)', 105],
  ['Функция студента\n(если применимо)', 87],
  ['Вид деятельности', 131],
] as const

function row(doc: PDFKit.PDFDocument, y: number, cells: string[], header = false) {
  const size = header ? 8.2 : 9
  font(doc, size, header, '#151515')
  const heights = columns.map(([, w], i) => doc.heightOfString(cells[i], { width: w - 8 }))
  const height = Math.ceil(Math.max(...heights)) + 12
  if (y + height > 502) return 0
  let x = left
  columns.forEach(([, w], i) => {
    doc.rect(x, y, w, height).lineWidth(0.55).stroke('#333333')
    doc.text(cells[i], x + 4, y + (height - heights[i]) / 2, {
      width: w - 8, align: i === 2 && !header ? 'left' : 'center',
    })
    x += w
  })
  return height
}

function listPage(doc: PDFKit.PDFDocument, student: Student, { category, organizer }: Achievement['event']) {
  doc.addPage()
  const center = { width, align: 'center' } as const
  const kind = category.toLowerCase().replace(/ая$/, 'ой')
  font(doc, 14, true, '#151515').text('Перечень достижений по ' + kind + ' деятельности', left, 31, center)
  font(doc, 12, true, '#151515').text('Приложение к заявлению ' + student.code, left, 53, center)
  font(doc, 10, false, '#333333').text(
    [student.name, student.group, student.department].join('   ·   '), left, 77, center,
  )
  if (category === 'Общественная') fit(doc, 'Организатор · ' + organizer, left, 91, width, 13, 9, true, ink, 'center')
  font(doc, 9, false, '#333333').text(
    'Нажмите на строку для перехода к приложению. Пункты Положения приведены для примера и требуют проверки.',
    left, 515, { width },
  )
  return 106 + row(doc, 106, columns.map(([title]) => title), true)
}

function list(doc: PDFKit.PDFDocument, student: Student, items: Achievement[], offset: number) {
  let y = 0
  items.forEach(({ event, role, regulation }, i) => {
    const index = offset + i
    if (!i || section(items[i - 1]) !== section(items[i])) y = listPage(doc, student, event)
    // У справок о работе за период дата окончания уже указана в интервале.
    const when = event.proof === 'reference' && event.team.endsWith(date(event.date)) ? '' : date(event.date)
    const cells = [
      String(index + 1), regulation ? regulation + '\nпример' : 'Пример', [event.title, event.team, when].filter(Boolean).join(', '),
      event.proof ? '—' : event.award, event.level || '—', role || '—', event.category.toLowerCase(),
    ]
    let height = row(doc, y, cells)
    if (!height) {
      y = listPage(doc, student, event)
      height = row(doc, y, cells)
      if (!height) throw new Error('Строка перечня не помещается на странице.')
    }
    doc.addNamedDestination(`row-${index + 1}`, 'Fit')
    doc.goTo(left, y, width, height, `award-${index + 1}`)
    y += height
  })
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleString('ru-RU', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Moscow',
  }) + ' МСК'
}

type ReadPhoto = (id: string) => Buffer

function fit(doc: PDFKit.PDFDocument, text: string, x: number, y: number, w: number, h: number,
  size: number, heavy = false, color = ink, align: 'center' | 'left' = 'left') {
  while (font(doc, size, heavy, color).heightOfString(text, { width: w }) > h && size > 8) size -= .5
  doc.text(text, x, y, { width: w, align })
}

function certificate(doc: PDFKit.PDFDocument, student: Student, item: Achievement, number?: number, photo?: ReadPhoto) {
  const { event, role, confirmedAt, confirmedBy } = item
  startPage(doc, number ? `ПРИЛОЖЕНИЕ № ${number}  /  ОБРАЗЕЦ` : 'ПОДТВЕРЖДЕНИЕ  /  ОБРАЗЕЦ')

  if (number) {
    doc.addNamedDestination(`award-${number}`, 'Fit')
    font(doc, 11, true, accent).text('← К перечню', left + 150, 31, { goTo: `row-${number}` })
  }

  if (item.evidenceId) {
    font(doc, 9, false, muted).text('Документ · ' + item.evidenceId, left, 524, { width, align: 'center' })
  }

  if (item.photoId) {
    if (!photo) throw new Error('Для награды требуется фотография')
    const column = 366
    doc.image(photo(item.photoId), left + 390, 79, { fit: [380, 420], align: 'center', valign: 'center' })
    fit(doc, event.award, left, 82, column, 65, 20, true, accent)
    fit(doc, student.name, left, 151, column, 44, 16, true)
    fit(doc, student.group + ' · ' + role, left, 202, column, 46, 12)
    fit(doc, [event.title, event.team, date(event.date), event.level].filter(Boolean).join(' · '),
      left, 259, column, 102, 13)
    fit(doc, 'Подтвердил(а) · ' + confirmedBy + '\n' + timeLabel(confirmedAt), left, 382, column, 62, 11, false, muted)
    if (item.points !== undefined) fit(doc, 'Баллы в демо · ' + item.points + '\nОценку по Положению определяет комиссия.',
      left, 450, column, 52, 11, true, accent)
    return
  }
  if (event.proof) {
    font(doc, 18, true, ink).text(event.award, left, 105, { width, align: 'center' })
    font(doc, 12, false, ink).text(
      [student.code, student.name, student.group, student.department].join(' · '), left, 158, { width },
    )
    fit(doc, event.title + ' (' + date(event.date) + ')', left, 212, width, 56, 14, true)
    fit(doc, [event.team, 'Функция студента — ' + role, 'Уровень — ' + event.level].filter(Boolean).join('\n'),
      left, 277, width, 95, 13)
    font(doc, 12, true).text(confirmedBy, left, 388)
    font(doc, 10, false, muted).text('Участие подтверждено · ' + timeLabel(confirmedAt), left, 414)
    return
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

  center(event.award, 115, 28, true, accent)
  center([event.title, event.team].filter(Boolean).join('  ·  '), 178, 16, true)
  center(`${date(event.date)}   ·   ${event.level} уровень`, 236, 12, false, muted)
  doc.moveTo(361, 269).lineTo(481, 269).lineWidth(1).stroke('#B6B7E2')
  fit(doc, student.name, left + 130, 282, width - 260, 49, 24, true, ink, 'center')
  center(`${role}   ·   Группа ${student.group}`, 338, 14)
  center('Участие подтверждено', 401, 12, true, '#15724E')
  center(confirmedBy + '   ·   ' + timeLabel(confirmedAt), 425, 11, false, muted)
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

function statement(doc: PDFKit.PDFDocument, portfolio: Portfolio) {
  const { student, achievements, period = 'autumn', previousId, correction } = portfolio
  startPage(doc, 'ЛИЧНОЕ ЗАЯВЛЕНИЕ  /  ' + student.code)
  font(doc, 13, true).text('В демонстрационную комиссию ПГАС', left, 84, { width, align: 'right' })
  fit(doc, [student.name, student.group, student.department].join('  ·  '), left, 122, width, 46, 14)
  font(doc, 22, true, accent).text('Заявление', left, 186)
  fit(doc, 'Прошу рассмотреть мою кандидатуру для участия в конкурсе на повышенную государственную академическую стипендию. Прилагаю перечни достижений и подтверждающие документы.',
    left, 230, width, 73, 14)
  const term = periods.find(p => p.id === period)!.label
  font(doc, 12, true).text(term + '   ·   Перечней — ' + parts(achievements).length + '   ·   Приложений — ' + achievements.length, left, 313)
  if (previousId) fit(doc, 'Исправления к заявке № ' + previousId + (correction ? ' · ' + correction : ''),
    left, 352, width, 106, 12)
  font(doc, 11, false, muted).text('Учебный образец. Нет подписи, регистрации в вузе и решения о назначении.', left, 488)
}

export async function packagePdf(portfolio: Portfolio, photo?: ReadPhoto, part?: string): Promise<Buffer> {
  const { student, achievements } = portfolio
  if (!achievements.length) throw new Error('Нет подтверждённых достижений')
  const items = ordered(achievements)
  const sections = parts(items)
  const group = sections.find((_, i) => String(i + 1) === part)
  if (part !== undefined && part !== 'statement' && !group) throw new DomainError(400, 'Выберите раздел пакета.')
  return render('Пакет ПГАС · Демо', doc => {
    if (!group) statement(doc, portfolio)
    if (part === 'statement') return
    const selected = group?.entries ?? items
    // Нумерация остаётся общей даже при скачивании только одного раздела.
    const offset = items.indexOf(selected[0])
    list(doc, student, selected, offset)
    selected.forEach((item, i) => certificate(doc, student, item, offset + i + 1, photo))
  })
}

export function evidencePdf(student: Student, achievement: Achievement, photo?: ReadPhoto): Promise<Buffer> {
  return render('Подтверждение участия · Демо', doc => certificate(doc, student, achievement, undefined, photo))
}

export function rosterPdf({ event, evidenceId, participants }: Roster): Promise<Buffer> {
  return render('Ведомость участников · Демо', doc => {
    for (let i = 0; i < participants.length; i += 5) {
      startPage(doc, 'ВЕДОМОСТЬ УЧАСТНИКОВ  /  ОБРАЗЕЦ')
      fit(doc, event.title, left, 76, width, 47, 18, true)
      fit(doc, [date(event.date), event.organizer, event.level].join('  ·  '), left, 126, width, 30, 12)
      font(doc, 10, false, muted).text('Документ · ' + evidenceId, left, 163)
      doc.roundedRect(left, 192, width, 32, 6).fill(pale)
      const cols = [32, 264, 100, 142, 105, 127]
      function lineOfText(values: string[], y: number, header = false) {
        let x = left
        cols.forEach((w, index) => {
          fit(doc, values[index], x + 6, y, w - 12, header ? 24 : 48, header ? 10 : 11, header, header ? accent : ink)
          x += w
        })
      }
      lineOfText(['№', 'ФИО', 'Группа', 'Команда / номер', 'Функция', 'Отметка'], 201, true)
      participants.slice(i, i + 5).forEach(({ student, role, team, confirmedAt }, index) => {
        const y = 230 + index * 60
        lineOfText([String(i + index + 1), student.name, student.group, team || '—', role, timeLabel(confirmedAt)], y)
        doc.moveTo(left, y + 51).lineTo(left + width, y + 51).lineWidth(.7).stroke(line)
      })
    }
  })
}
