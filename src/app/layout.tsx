import type { Metadata } from 'next';
import './globals.css';
import { DashboardApp } from '../components/auth/DashboardApp';

export const metadata: Metadata = {
  title: 'Novera Business Suite',
  description: 'Multi-tenant WhatsApp business operations suite',
  icons: {
    icon: '/novera-icon.png',
    shortcut: '/novera-icon.png',
    apple: '/novera-icon.png',
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><DashboardApp>{children}</DashboardApp></body>
    </html>
  );
}
