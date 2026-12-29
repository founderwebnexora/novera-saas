'use client';
import { useState } from 'react';
import {
  LayoutDashboard,
  Store,
  ChartNoAxesCombined,
  Wallet,
  Activity,
  Users,
  ShieldCheck,
  ChevronDown,
  Menu,
  X,
  LogOut,
} from 'lucide-react';
import { Logo, ThemeSwitch } from './Site';
const groups = [
  { name: 'Company overview', icon: LayoutDashboard, paths: ['overview'] },
  { name: 'Businesses', icon: Store, paths: ['businesses', 'support'] },
  {
    name: 'Sales',
    icon: ChartNoAxesCombined,
    paths: [
      'sales',
      'sales/leads',
      'sales/demo',
      'sales/follow-ups',
      'sales/conversions',
      'sales/performance',
      'onboarding',
    ],
  },
  { name: 'Subscriptions & usage', icon: Wallet, paths: ['subscriptions', 'usage'] },
  { name: 'Integration health', icon: Activity, paths: ['integrations'] },
  { name: 'Employees & access', icon: Users, paths: ['employees', 'access'] },
  { name: 'Security & audit', icon: ShieldCheck, paths: ['security'] },
];
export const descriptions: Record<string, string> = {
  overview: 'Track active businesses, monthly revenue and sales progress.',
  businesses: 'Review customer workspaces and their current account status.',
  support: 'Manage requests submitted by customer workspaces.',
  subscriptions: 'Update plan records after payment is confirmed. Changes here do not charge customers.',
  usage: 'Review AI token counts and estimated costs, including sales demos.',
  integrations:
    'Check WhatsApp connectivity and incoming message delivery. A failed job is a past processing error, even if the connection is healthy now.',
  employees:
    'Review staff roles and pending requests. Founders have full access except for the restricted audit log.',
  access: 'Request an additional role from a founder.',
  security: 'Review staff actions and workspace changes. Only the designated founder can see this log.',
  sales: 'Track leads from the first conversation through to a signed business.',
  'sales/demo': 'Personalize an AI chat and share it by QR code. No WhatsApp connection needed.',
  'sales/leads': 'Open a lead to record a conversation, assign an owner or launch a demo.',
  'sales/follow-ups': 'Upcoming calls and meetings, ordered by follow-up time.',
  'sales/conversions': 'Review won leads and their onboarding progress.',
  'sales/performance': 'Compare closed sales and demo activity.',
  onboarding: 'Track client setup from business review to launch.',
  'onboarding/testing': 'Review projects waiting for testing.',
  'onboarding/approvals': 'Check projects waiting for owner approval.',
};
type Props = { page: string; nav: string[]; go: (p: string) => void; title: (p: string) => string };
export function HQNavigation({ page, nav, go, title, signOut }: { signOut: () => void } & Props) {
  const [open, toggle] = useState(false);
  const [expanded, expand] = useState<string | null>(null);
  const current = groups.find((g) => g.paths.includes(page.startsWith('onboarding') ? 'onboarding' : page));
  return (
    <aside
      className="hqRail"
      onKeyDown={(e) => {
        if (e.key === 'Escape') toggle(false);
      }}
    >
      <div className="hqBrand">
        <Logo href="/hq" />
        <span>HQ</span>
        <ThemeSwitch />
        <button
          type="button"
          className="hqMenu"
          aria-label="Toggle navigation"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
      <div className="hqLinks" data-open={open}>
        <nav aria-label="Administration">
          {groups.map(({ name, icon: Icon, paths }) => {
            const available = paths.filter((p) => nav.includes(p));
            if (!available.length) return null;
            const active = current?.name === name;
            const label =
              name === 'Sales' && !nav.includes('sales')
                ? 'Onboarding'
                : name === 'Employees & access' && !nav.includes('employees')
                  ? 'Access requests'
                  : name;
            const show = expanded === null ? active : expanded === name;
            const change = (key: string) => {
              go(key);
              toggle(false);
              expand(null);
            };
            return (
              <div key={name}>
                {available.length > 1 ? (
                  <button
                    className="hqGroup"
                    aria-expanded={show}
                    data-current={active}
                    onClick={() => expand(show ? '' : name)}
                  >
                    <Icon />
                    {label}
                    <ChevronDown />
                  </button>
                ) : (
                  <button
                    className="hqGroup"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => change(available[0])}
                  >
                    <Icon />
                    {label}
                  </button>
                )}
                {available.length > 1 && show && (
                  <div className="hqChildren">
                    {available.map((key) => (
                      <button
                        key={key}
                        aria-current={
                          page === key || (key === 'onboarding' && page.startsWith('onboarding/'))
                            ? 'page'
                            : undefined
                        }
                        onClick={() => change(key)}
                      >
                        {title(key)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <button className="hqGroup hqLogout" onClick={signOut}>
          <LogOut />
          Sign out
        </button>
      </div>
    </aside>
  );
}
