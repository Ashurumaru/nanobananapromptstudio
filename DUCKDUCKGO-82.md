# Item 82 — DuckDuckGo

MSIX 0.183.3.0, C:\Program Files\WindowsApps\DuckDuckGo.DesktopBrowser_0.183.3.0_x64__ya2fgkz3nks94\WindowsBrowser\DuckDuckGo.exe. Манифест поддерживает HTTPS. DuckDuckGo.WebView загружает libcef.dll. У браузера и WebView не обнаружены слушающие TCP-порты или параметры remote-debugging. [DuckDuckGo о CEF](https://duckduckgo.com/duckduckgo-help-pages/passwords-autofill/adding-third-party-extensions). [Playwright connectOverCDP](https://playwright.dev/docs/api/class-browsertype#browser-type-connect-over-cdp) требует доступного интерфейса CDP. UIA свёрнутого окна показывает адресную строку и документ без содержимого. Проверка настроек и вложений в параллельных вкладках не подтверждена.

Запуск с URL отклонён CreateProcess (blocked by policy). Владелец может открыть новую вкладку DuckDuckGo, вставить https://aistudio.google.com/prompts/new_chat и самостоятельно войти. Вход и генерация не проверены.

Generations.jsx поясняет ручной режим и даёт ссылку для текущего браузера. Очередь остаётся в отдельном Chrome/Edge. node --test server/generations.test.mjs 3/3, npm run build в .next успешно. GET localhost:4319 вернул 200 и qDes1pKjz2Wr6Y--TYSRu до правки. Новый UI туда не разворачивал, CORE не менял.
