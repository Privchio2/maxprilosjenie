import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { evidencePdf, packagePdf } from '../server/pdf.ts'
import { events, students } from '../server/seed.ts'
import type { Achievement } from '../shared/types.ts'

const student = students[0]
const achievements: Achievement[] = events.map(event => ({
  id: event.id + '-' + student.id,
  event,
  confirmedBy: event.organizer,
  confirmedAt: '2026-12-24T11:15:00Z',
  role: event.roles[0],
}))

function checkPdf(pdf: Buffer, pages: number) {
  const data = pdf.toString('latin1')
  assert.match(data, /^%PDF-/)
  assert.match(data, /%%EOF\s*$/)
  assert.equal(data.match(/\/Type \/Page\b/g)?.length, pages)
  assert.equal(data.match(/\/FontFile2\b/g)?.length, 2)
  assert.equal(data.match(/\/ToUnicode\b/g)?.length, 2)
  return data
}

test('Пустой перечень нельзя скачать', async () => {
  await assert.rejects(packagePdf({ student, achievements: [] }), /Нет подтверждённых достижений/)
})

test('Отдельное подтверждение занимает одну страницу с двумя встроенными шрифтами', async () => {
  const data = checkPdf(await evidencePdf(student, achievements[0]), 1)
  assert.doesNotMatch(data, /\/GoTo/)
})

test('Длинный перечень занимает две страницы, для каждого приложения есть обратная ссылка', async () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ ...achievements[0], id: String(i) }))
  const data = checkPdf(await packagePdf({ student, achievements: items }), 3 + items.length)
  assert.equal(data.match(/\/S \/GoTo\b/g)?.length, 2 * items.length)
})

test('Кириллица, семь граф, нумерация и персональные доказательства читаются в PDF', async t => {
  const pdf = await packagePdf({ student, achievements: [...achievements].reverse() })
  checkPdf(pdf, 1 + 2 * achievements.length)
  // В Windows утилита Xpdf из комплекта Git принимает на вход только путь к файлу.
  const dir = mkdtempSync(join(tmpdir(), 'pgas-'))
  writeFileSync(join(dir, 'test.pdf'), pdf)
  t.after(() => { unlinkSync(join(dir, 'test.pdf')); rmdirSync(dir) })
  const result = spawnSync('pdftotext', ['-raw', '-enc', 'UTF-8', 'test.pdf', '-'], { cwd: dir, encoding: 'utf8' })
  if (result.error && 'code' in result.error && result.error.code === 'ENOENT') {
    return t.skip('Для извлечения текста установите pdftotext из Poppler')
  }
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  const pages = result.stdout.trim().split('\f').map(text => text.replace(/\s+/gu, ' '))
  assert.equal(pages.length, 1 + 2 * achievements.length)
  pages.forEach((text, i) => {
    assert.ok(text.includes(student.name) && text.includes(student.group))
    assert.ok(text.includes('Демо — не для подачи'))
    assert.ok(text.includes(`Стр. ${i + 1} из ${pages.length}`))
    assert.ok(students.slice(1).every(other => !text.includes(other.name)))
  })
  assert.ok(pages[0].includes('Заявление'))
  const awards = pages.slice(1 + achievements.length)
  const sorted = [...achievements].sort((a, b) => a.event.category.localeCompare(b.event.category, 'ru'))
  sorted.forEach(({ event, role }, i) => {
    const list = pages[i + 1]
    assert.ok(list.includes('Приложение к заявлению ' + student.code))
    assert.ok(list.includes(student.department))
    assert.ok(list.includes('Перечень достижений по ' + event.category.toLowerCase().replace(/ая$/, 'ой') + ' деятельности'))
    assert.ok(list.includes('№ Пункт Положения Достижение Уровень достижения (если применимо) Уровень мероприятия (если применимо) Функция студента (если применимо) Вид деятельности'))
    assert.ok(list.includes(`${i + 1} Пример ${event.title}`))
    for (const text of [`ПРИЛОЖЕНИЕ № ${i + 1}`, event.title, event.award, event.team, role, event.organizer, '14:15 МСК']) {
      assert.ok(awards[i].includes(text), `Приложение ${i + 1} не содержит «${text}»`)
    }
  })
})
