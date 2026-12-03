import { Dela_Gothic_One, Golos_Text, IBM_Plex_Mono } from 'next/font/google'
import '../web/src/styles/tokens.css'
import '../web/src/styles/studio.css'
import '../web/src/styles/sidebar.css'
import '../web/src/styles/workspace.css'
import '../web/src/styles/settings.css'

const delaGothicOne = Dela_Gothic_One({
  weight: '400',
  subsets: ['cyrillic', 'latin'],
  variable: '--font-dela',
  display: 'swap',
})

const golosText = Golos_Text({
  weight: ['400', '500', '600'],
  subsets: ['cyrillic', 'latin'],
  variable: '--font-golos',
  display: 'swap',
})

const ibmPlexMono = IBM_Plex_Mono({
  weight: ['400', '500'],
  subsets: ['cyrillic', 'latin'],
  variable: '--font-mono',
  display: 'swap',
})

export const metadata = {
  title: 'Nano Banana — Prompt Generator',
  description: 'Локальная студия промптов и референсов для Nano Banana Pro',
}

export default function RootLayout({ children }) {
  return (
    <html
      lang="ru"
      className={`${delaGothicOne.variable} ${golosText.variable} ${ibmPlexMono.variable}`}
    >
      <body>{children}</body>
    </html>
  )
}
