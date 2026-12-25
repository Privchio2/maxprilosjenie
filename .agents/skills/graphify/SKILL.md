---
name: graphify
description: Navigate the Заслуга codebase with the local Graphify AST graph. Use for structural questions about modules, call sites or dependency paths and for explicitly requested code-only reindexing.
---

# Graphify для Заслуги

Профиль проекта для Graphify 0.9.133. Выполняйте команды из корня. Используйте локальный исполняемый файл `.dev-tools/graphify/bin/graphify` (Windows — `.dev-tools/graphify/Scripts/graphify.exe`). Ниже для краткости указан `graphify`. Если инструмент отсутствует, см. [инструкцию](../../../docs/dev-tools.md).

- Если графа нет или исходники изменились, обновите его командой `graphify extract . --code-only --no-viz`. Правила исключения в `.graphifyignore` оставляют за пределами анализа данные, зависимости и навыки.
- Для точного поиска используйте `graphify def packagePdf`, `graphify callers packagePdf` или `graphify outline server/pdf.ts`. Замените символ или путь на нужный. Сверьте найденные места с исходниками перед выводами и изменениями.
- Содержимое `graphify-out/` локальное. Не включайте его в коммит. Этот профиль ограничен локальным AST без внешних моделей, фоновой индексации и хуков.
