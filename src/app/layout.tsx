import type { Metadata } from 'next';
import '@fontsource-variable/plus-jakarta-sans/index.css';
import './globals.css';
import './novera.css';
import '@fontsource-variable/inter/index.css';
import './dashboard.css';
import './rules.css';
export const metadata: Metadata = {
  title: { default: 'Novera AI · Your WhatsApp business assistant', template: '%s · Novera AI' },
  description:
    'Help customers on WhatsApp with product questions, appointments and an inbox your team shares.',
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
