import '../web/src/style.css'
import '../web/src/ux-review.css'
import '../web/src/creative/studio.css'

export const metadata = {
  title: 'Nano Banana Prompt Generator',
  description: 'Локальная студия промптов для Nano Banana Pro',
}

export default function RootLayout({ children }) {
  return <html lang="ru"><body>{children}</body></html>
}
