# Nano Banana Prompt Studio

Локальное приложение для подготовки двуязычных промптов и референсов для Nano Banana Pro. Готовый ZIP переносится вручную.

## Запуск на Windows

Установите Node.js 24 и войдите в Codex CLI через ChatGPT. Для проверки входа используйте `codex.exe login status`.

Из корня проекта в PowerShell выполните:

```powershell
npm.cmd ci
npm.cmd run setup:web
npm.cmd run build
npm.cmd start
```

Откройте http://127.0.0.1:4318. Для разработки запустите `npm.cmd run dev` из корня. Он поднимает API на порту 4318 и сервер разработки интерфейса с прокси API.

Сервер ищет `codex.exe` в PATH и в установленных Orca версиях Codex CLI. Для явного выбора укажите путь к исполняемому файлу перед запуском:

```powershell
$env:CODEX_BIN = 'C:\path\to\codex.exe'
```

## Данные и проверка

История и оригиналы хранятся в `.local-data\studio.sqlite`. Каталог можно задать через `STUDIO_DATA_DIR`. Загружайте статические PNG, JPEG и WebP до 10 МиБ и 25 Мп на изображение. Один запрос принимает до 12 файлов или выбранных референсов.

ZIP содержит оба текста, `manifest.json` с порядком и ролями и исходные изображения в `references/`.

Для серверных проверок запустите `npm.cmd run check`. Тесты используют временную SQLite и заглушку Codex.
