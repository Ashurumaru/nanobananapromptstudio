import '../web/src/styles/bento.css'

export const metadata = {
  title: 'Чёткий кадр',
  description: 'Локальная студия промптов для Nano Banana Pro',
}

const fontVariables = {
  '--font-cabinet-grotesk': '"Cabinet Grotesk", "Segoe UI", "Inter", system-ui, -apple-system, sans-serif',
  '--font-satoshi': '"Satoshi", "Segoe UI", "Inter", system-ui, -apple-system, sans-serif',
  '--font-mono': '"JetBrains Mono", "Cascadia Mono", Consolas, monospace',
}

export default function RootLayout({ children }) {
  return (
    <html lang="ru" style={fontVariables}>
      <body>{children}</body>
    </html>
  )
}
