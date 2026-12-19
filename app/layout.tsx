import type { Metadata } from 'next'
import './globals.css'
export const metadata: Metadata = {
  title: 'Cravo Sur Energía · La Castellana en Yopal',
  description:
    'Ingeniería eléctrica en Yopal, Casanare. Conozca la urbanización La Castellana, su entorno y el trabajo de Cravo Sur Energía.',
  icons: { icon: '/media/simbolo.svg' },
  robots: { index: false, follow: false },
}
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO">
      <body>{children}</body>
    </html>
  )
}
