# Инструменты разработчика «Заслуги»

Для запуска MVP достаточно [команд в README](../README.md#запуск-из-чистого-клона). Ни один из инструментов ниже не входит в приложение. Всё устанавливается из корня репозитория без прав администратора. Проверено с Node.js 24 и Python 3.12.

## Навыки Codex

Навыки уже лежат в [`.agents/skills`](../.agents/skills). Откройте корень проекта в новой сессии Codex и наберите `$` для выбора навыка. Например, `$ponytail-review Проверь изменения в server/http.ts`.

| Источник и лицензия | Навыки |
| --- | --- |
| [Vercel Agent Skills, ревизия 18e8440](https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97/skills), MIT | `vercel-react-best-practices` 1.0.0, `vercel-composition-patterns` 1.0.0, `web-design-guidelines` 1.1.0 |
| [Ponytail 5.4.0, ревизия c018488](https://github.com/DietrichGebert/ponytail/tree/c01848810e995f356b91dfcf5d1d24fa8c5dda67/skills), MIT | `ponytail`, `ponytail-review`. В первом манифесте подсказка аргументов перенесена в metadata для совместимости с Codex |
| [Graphify](https://github.com/graphify-labs/graphify), Apache-2.0, отдельные части MIT | `graphify` — проектная инструкция для локальных команд CLI |

Исходные `max-messenger`, `pgas-review` и `pgas-mobile-pdf` сохранены. Хуки и фоновая индексация не установлены. При обновлении сверяйте манифесты, ссылки, лицензии и версии с указанными источниками.

## Локальный граф кода

В Linux и macOS выполните следующие команды. В Windows замените `python3` на `py -3.12`, а `.dev-tools/graphify/bin/` на `.dev-tools/graphify/Scripts/`.

```sh
python3 -m venv .dev-tools/graphify
.dev-tools/graphify/bin/python -m pip install --only-binary=:all: graphifyy==0.9.133
.dev-tools/graphify/bin/graphify --version
.dev-tools/graphify/bin/graphify extract . --code-only --no-viz
.dev-tools/graphify/bin/graphify def packagePdf
```

Последняя команда показывает место определения функции в `server/pdf.ts`. После изменений кода повторите `extract`. Анализ использует локальное синтаксическое дерево. Состав входных файлов ограничен [правилами исключения](../.graphifyignore). Результат в `graphify-out/` исключён из Git. Дополнительный `graphify install` не нужен — в этой версии он также добавляет хук и меняет инструкции проекта.

## OmniRoute по желанию

[OmniRoute](https://github.com/cheaper-inference/OmniRoute) 3.8.56, MIT. Для установки понадобится около 2,5 ГБ свободного места под пакет с зависимостями. Из корня проекта выполните

```sh
node -e "require('node:fs').mkdirSync('.dev-tools/omniroute', {recursive:true})"
npm install --prefix .dev-tools/omniroute --ignore-scripts --include=optional --no-save --no-audit --no-fund omniroute@3.8.56
node .dev-tools/omniroute/node_modules/omniroute/bin/omniroute.mjs --version
```

Проверка версии не запускает шлюз. Провайдер Astra/Codex остаётся прежним. Для реальных запросов потребуется отдельно выбрать и авторизовать провайдера, ограничить адрес шлюза `127.0.0.1` и включить аутентификацию. Секреты хранят вне репозитория.
