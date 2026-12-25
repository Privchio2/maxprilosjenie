// Разобранные темы остаются на устройстве. Ссылки открываются только по нажатию.
export const formsUrl = 'https://www.vyatsu.ru/sotrudniku/otdel/otdel-koordinatsii-rabotyi-so-studentami-1/blanki-dokumentov-2.html?print=Y'
export const faqUrl = 'https://www.vyatsu.ru/studentu-1/pervokursniku/faq-dlya-pervokursnikov.html?print=Y'

export const topics = {
  enrollment: {
    kind: 'enrollment',
    name: 'Справка по месту требования',
    question: 'Зачем нужна справка по месту требования?',
    answer: 'Она подтверждает, что вы сейчас учитесь в университете. Закажите её, если организация попросила подтвердить статус студента. Сначала уточните, какую форму и печать примет получатель.',
    source: 'ВятГУ публикует бланк для этой справки. В памятке для первокурсников учебные справки описаны отдельно от специальных справок.',
    pattern: /мест[оуае]\s+требован|с\s+места\s+уч[её]бы|статус[а-яё]*\s+студент|учебн[а-яё]*\s+справк|я\s+учусь/i,
  },
  period: {
    kind: 'period',
    name: 'Справка о периоде обучения',
    question: 'А если нужны дисциплины и оценки?',
    answer: 'Для сведений о пройденных дисциплинах и оценках у действующих студентов есть отдельная справка о периоде обучения.',
    source: 'В разделе бланков ВятГУ для неё опубликовано отдельное заявление.',
    pattern: /период[а-яё]*\s+обучен|дисциплин|оценк/i,
  },
} as const

export function identify(question: string) {
  const value = question.trim().replace(/\s+/g, ' ')
  if (topics.period.pattern.test(value)) return topics.period
  if (topics.enrollment.pattern.test(value)) return topics.enrollment
}
