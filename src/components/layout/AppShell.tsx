import React from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  Info,
  MessageSquareText,
  PlugZap,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  Target,
  X,
  XCircle,
} from 'lucide-react';
import { useNovera } from '../../context/NoveraContext';
import type { NavTab, UserRole } from '../../types/novera';

interface NavItem {
  id: NavTab;
  label: string;
  icon: React.FC<{ className?: string }>;
  group: 'workspace' | 'platform';
  roles?: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'inbox', label: 'Inbox', icon: MessageSquareText, group: 'workspace' },
  { id: 'catalog', label: 'Catalog', icon: ShoppingBag, group: 'workspace' },
  { id: 'leads', label: 'Leads', icon: Target, group: 'workspace' },
  { id: 'bookings', label: 'Bookings', icon: CalendarClock, group: 'workspace' },
  { id: 'onboarding', label: 'Onboarding', icon: PlugZap, group: 'platform', roles: ['superadmin', 'owner', 'admin'] },
  { id: 'usage', label: 'Usage & Cost', icon: BarChart3, group: 'platform', roles: ['superadmin', 'owner', 'admin'] },
  { id: 'settings', label: 'Settings', icon: Settings2, group: 'platform', roles: ['superadmin', 'owner', 'admin'] },
  { id: 'admin', label: 'Admin & Health', icon: ShieldCheck, group: 'platform', roles: ['superadmin', 'owner', 'admin'] },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    tenants,
    activeTenant,
    activeTenantId,
    activeRole,
    activeTab,
    tenantConversations,
    tenantJobs,
    setActiveTab,
    setActiveTenantId,
    setActiveRole,
    toasts,
    dismissToast,
  } = useNovera();

  const unreadTotal = tenantConversations.reduce((sum, c) => sum + c.unreadCount, 0);
  const failedJobs = tenantJobs.filter((j) => j.status === 'failed').length;

  const visibleItems = NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(activeRole));

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-novera-surface">
      {/* Slim Left Sidebar */}
      <aside className="w-[228px] shrink-0 bg-white border-r border-novera-border flex flex-col">
        {/* Brand Logo Header */}
        <div className="px-4 h-16 border-b border-novera-border flex items-center justify-between">
          <button
            onClick={() => setActiveTab('inbox')}
            className="flex items-center gap-2 focus:outline-none group"
            title="novera Business Suite"
          >
            <img
              src="/novera-wordmark.jpg"
              alt="Novera"
              className="h-10 w-40 object-contain object-left logo-multiply transition-transform group-hover:scale-[1.02]"
            />
          </button>
        </div>

        {/* Tenant Isolation Switcher */}
        <div className="px-3 pt-3 pb-2">
          <label className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1 mb-1">
            <Building2 className="w-3 h-3" />
            Tenant Workspace
          </label>
          <select
            value={activeTenantId}
            onChange={(e) => setActiveTenantId(e.target.value)}
            className="w-full rounded-lg border border-novera-border bg-novera-surface px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-novera-indigo focus:outline-none focus:ring-2 focus:ring-novera-tint"
          >
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  activeTenant.integration.healthStatus === 'healthy'
                    ? 'bg-emerald-500'
                    : activeTenant.integration.healthStatus === 'degraded'
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
                }`}
              />
              {activeTenant.integration.healthStatus === 'healthy' ? 'Cloud API Live' : 'Setup Needs Action'}
            </span>
            <span className="font-mono text-[9px] text-slate-400">RLS</span>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-4">
          <div>
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Operations
            </div>
            <div className="space-y-0.5">
              {visibleItems
                .filter((i) => i.group === 'workspace')
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-all ${
                        active
                          ? 'novera-gradient text-white shadow-glow'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4" />
                        {item.label}
                      </span>
                      {item.id === 'inbox' && unreadTotal > 0 ? (
                        <span
                          className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${
                            active ? 'bg-white/25 text-white' : 'bg-novera-indigo text-white'
                          }`}
                        >
                          {unreadTotal}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
            </div>
          </div>

          {visibleItems.some((i) => i.group === 'platform') && (
            <div>
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Platform
              </div>
              <div className="space-y-0.5">
                {visibleItems
                  .filter((i) => i.group === 'platform')
                  .map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => setActiveTab(item.id)}
                        className={`w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-all ${
                          active
                            ? 'novera-gradient text-white shadow-glow'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="w-4 h-4" />
                          {item.label}
                        </span>
                        {item.id === 'admin' && failedJobs > 0 ? (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                              active ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {failedJobs}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        </nav>

        {/* Bottom Role Preview Switcher + User Chip */}
        <div className="p-3 border-t border-novera-border bg-slate-50/70">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <Activity className="w-3 h-3" />
              Role View
            </span>
            <select
              value={activeRole}
              onChange={(e) => {
                const next = e.target.value as UserRole;
                setActiveRole(next);
                if (next === 'agent' && ['onboarding', 'usage', 'settings', 'admin'].includes(activeTab)) {
                  setActiveTab('inbox');
                }
              }}
              className="rounded border border-novera-border bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700 focus:outline-none"
            >
              <option value="superadmin">Superadmin</option>
              <option value="owner">Owner</option>
              <option value="admin">Admin</option>
              <option value="agent">Agent</option>
            </select>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-full novera-gradient text-white text-xs font-bold flex items-center justify-center shrink-0">
              AR
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 truncate">Ananya Rao</div>
              <div className="text-[10px] text-slate-500 truncate">
                {activeTenant.defaultLanguage.toUpperCase()} · {activeTenant.timezone}
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 h-full overflow-hidden flex flex-col">{children}</main>

      {/* Toast Stack */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((toast) => {
          const Icon =
            toast.tone === 'success'
              ? CheckCircle2
              : toast.tone === 'warning'
              ? AlertTriangle
              : toast.tone === 'error'
              ? XCircle
              : Info;
          const colors =
            toast.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : toast.tone === 'warning'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : toast.tone === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : 'border-indigo-200 bg-white text-slate-800';
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-elevated max-w-sm ${colors}`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="flex-1">{toast.text}</span>
              <button onClick={() => dismissToast(toast.id)} className="opacity-60 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
