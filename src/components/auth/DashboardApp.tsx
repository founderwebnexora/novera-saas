'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { AuthGate, type DashboardPage } from './AuthGate';

const pageByPath: Record<string, DashboardPage> = {
  '/inbox': 'inbox',
  '/catalogue': 'catalogue',
  '/leads': 'leads',
  '/bookings': 'bookings',
  '/settings': 'settings',
  '/analytics': 'analytics',
};

export function DashboardApp({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const page = pageByPath[pathname];
  return page ? <AuthGate screen="workspace" page={page} /> : children;
}
