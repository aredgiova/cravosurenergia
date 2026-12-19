import type { Metadata } from 'next'
import './globals.css'
export const metadata: Metadata = {
  title: 'La Castellana · Cravo Sur Energía',
  description:
    'Portal de propietarios de La Castellana, Yopal. Consulte su inversión en infraestructura eléctrica, sus pagos y los avances del proyecto.',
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
