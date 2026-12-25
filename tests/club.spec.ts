import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test('Студклуб на телефоне → отбор и гала → фото награды в PDF', async ({ page }, info) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const mira = page.getByRole('checkbox', { name: /Мира Лесная/ })
  const fits = async () => expect(await page.getByRole('main').evaluate(main =>
    main.scrollWidth <= main.clientWidth + 1)).toBe(true)
  const errors: string[] = []
  page.on('pageerror', reason => errors.push(reason.message))
  await page.goto('/')
  await page.getByRole('button', { name: /Демо.*Студент/ }).click()
  await page.getByRole('button', { name: /Руководитель студклуба/ }).click()
  await page.getByLabel('Название номера').fill('Весенний этюд')
  await fits()
  await button('Назначить руководителя').click()
  await button('Перейти к руководителю').click()
  await mira.check()
  await page.getByLabel('Функция — Мира Лесная').fill('Вокал')
  await button('Подтвердить участие').click()
  await expect(button('Участие · 1')).toBeVisible()
  await button('Отбор на гала · 0').click()
  await mira.check()
  await button('Отметить отбор').click()
  await expect(button('Отбор на гала · 1')).toBeVisible()
  await button('Гала-концерт · 0').click()
  await page.getByLabel('Дата гала-концерта').fill('2026-10-20')
  await page.getByLabel('Уровень гала-концерта').selectOption('Городской')
  await mira.check()
  await button('Подтвердить выступление').click()
  await expect(button('Гала-концерт · 1')).toBeVisible()
  await button('Награда · 0').click()
  await page.setViewportSize({ width: 320, height: 640 })
  await page.getByLabel('Награда', { exact: true }).fill('Лауреат I степени')
  await page.getByLabel('Дата награждения').fill('2026-10-21')
  await page.getByLabel('Уровень награды').selectOption('Всероссийский')
  await mira.check()
  await expect(button('Добавить награду')).toBeDisabled()
  const file = page.locator('input[type=file]')
  await file.setInputFiles({ name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('invalid') })
  await expect(page.getByRole('alert')).toBeVisible()
  const png = await page.evaluate(() => {
    const sheet = document.createElement('canvas')
    sheet.width = 1850
    sheet.height = 1300
    const ctx = sheet.getContext('2d')!
    ctx.fillStyle = '#eeeaff'
    ctx.fillRect(0, 0, sheet.width, sheet.height)
    ctx.fillStyle = '#5146e5'
    ctx.font = 'bold 124px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Диплом · Образец', 925, 565)
    ctx.fillText('Лауреат I степени', 925, 745)
    return sheet.toDataURL().split(',')[1]
  })
  await file.setInputFiles({ name: 'award.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  const preview = page.getByRole('img', { name: /Фото награды/ })
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(1600)
  await preview.scrollIntoViewIfNeeded()
  await fits()
  await page.screenshot({ path: info.outputPath('club-photo-320.png') })
  await button('Добавить награду').click()
  await expect(button('Награда · 1')).toBeVisible()
  await button('В профиль · Мира Лесная').click()
  await expect(button('Профиль')).toBeVisible()
  const response = await page.request.get('/api/package', { headers: { 'X-Demo-Actor': 'mira' } })
  expect(response.status()).toBe(200)
  const pdf = await response.body()
  expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(4)
  expect(pdf.toString('latin1')).toContain('/DCTDecode')
  await writeFile(info.outputPath('club.pdf'), pdf)
  expect(errors).toEqual([])
})
