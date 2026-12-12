import '../web/src/styles/generations.css'
﻿import { Source_Serif_4, Golos_Text, IBM_Plex_Mono } from 'next/font/google'
import '../web/src/styles/tokens.css'
import '../web/src/styles/studio.css'
import '../web/src/styles/sidebar.css'
import '../web/src/styles/workspace.css'
import '../web/src/styles/settings.css'

const sourceSerif = Source_Serif_4({
  weight: '400',
  subsets: ['cyrillic', 'latin'],
  variable: '--font-serif',
  display: 'swap',
})

const golosText = Golos_Text({
  weight: ['400', '500'],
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
      className={`${sourceSerif.variable} ${golosText.variable} ${ibmPlexMono.variable}`}
    >
      <body>{children}</body>
    </html>
  )
}
