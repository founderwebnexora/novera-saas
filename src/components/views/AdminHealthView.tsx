import React, { useState } from 'react';
import {
  Activity,
  Building2,
  Database,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
  AlertTriangle,
} from 'lucide-react';
import { useNovera } from '../../context/NoveraContext';
import type { UserRole } from '../../types/novera';
import { formatRelativeTime } from '../../utils/format';

export const AdminHealthView: React.FC = () => {
  const {
    tenants,
    activeTenantId,
    setActiveTenantId,
    staff,
    tenantAuditLogs,
    tenantJobs,
    tenantRetention,
    retryBackgroundJob,
    createRetentionRequest,
    updateStaffRole,
    addStaffMember,
  } = useNovera();

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('agent');

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    const initials = newName
      .trim()
      .split(' ')
      .map((s) => s[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    addStaffMember({
      name: newName.trim(),
      email: newEmail.trim(),
      role: newRole,
      initials,
      color: 'bg-indigo-600',
      online: false,
      workingHours: 'Mon–Fri · 10:00–19:00 IST',
      specialties: ['General Support'],
    });
    setNewName('');
    setNewEmail('');
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Superadmin, Team RBAC & Platform Health</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Tenant isolation (Supabase RLS), integration health, background job retries, audit logs, and data retention controls.
        </p>
      </div>

      {/* Superadmin Tenant Management */}
      <div className="rounded-2xl border border-novera-border bg-white shadow-card overflow-hidden">
        <div className="px-4 py-3 border-b border-novera-border flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-novera-indigo" />
            Tenants & Integration Health
          </h2>
          <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
            Strict Tenant Isolation Active
          </span>
        </div>
        <div className="divide-y divide-slate-100">
          {tenants.map((t) => (
            <div key={t.id} className="p-4 flex items-center justify-between gap-4 flex-wrap">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{t.name}</span>
                  <span className="text-[10px] font-mono text-slate-400">{t.slug}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      t.integration.healthStatus === 'healthy'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {t.integration.healthStatus}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {t.industry} · {t.integration.displayPhone} · Coexistence:{' '}
                  <strong>{t.integration.coexistenceEnabled ? 'Active' : t.integration.coexistenceStatus}</strong>
                </div>
              </div>
              <button
                onClick={() => setActiveTenantId(t.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold border ${
                  t.id === activeTenantId
                    ? 'bg-novera-soft border-novera-indigo text-novera-indigo'
                    : 'bg-white border-novera-border text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.id === activeTenantId ? 'Active Workspace' : 'Switch Tenant'}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Background Jobs & Retries */}
        <div className="rounded-2xl border border-novera-border bg-white shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-novera-border flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-novera-indigo" />
              Background Jobs & Error Monitor
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {tenantJobs.map((job) => (
              <div key={job.id} className="p-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-800">{job.jobType}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        job.status === 'succeeded'
                          ? 'bg-emerald-50 text-emerald-700'
                          : job.status === 'failed'
                          ? 'bg-rose-50 text-rose-700'
                          : job.status === 'retrying'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {job.status}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Attempts {job.attempts}/{job.maxAttempts} · Updated {formatRelativeTime(job.updatedAt)}
                  </div>
                  {job.lastError && (
                    <div className="mt-1 text-[11px] text-rose-700 bg-rose-50 rounded px-2 py-1 border border-rose-100">
                      {job.lastError}
                    </div>
                  )}
                </div>
                {(job.status === 'failed' || job.status === 'retrying') && (
                  <button
                    onClick={() => retryBackgroundJob(job.id)}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-novera-border bg-white px-2.5 py-1 text-[11px] font-semibold text-novera-indigo hover:bg-novera-soft"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Team RBAC Management */}
        <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-novera-indigo" />
            Role-Based Access Control (Owner / Admin / Agent)
          </h2>
          <div className="space-y-2">
            {staff.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-novera-border p-2.5 bg-novera-surface">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`h-8 w-8 rounded-full ${m.color} text-white text-xs font-bold flex items-center justify-center shrink-0`}>
                    {m.initials}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{m.name}</div>
                    <div className="text-[10px] text-slate-500 truncate">{m.email}</div>
                  </div>
                </div>
                <select
                  value={m.role}
                  onChange={(e) => updateStaffRole(m.id, e.target.value as UserRole)}
                  className="rounded-lg border border-novera-border bg-white px-2 py-1 text-[11px] font-semibold capitalize"
                >
                  <option value="owner">Owner</option>
                  <option value="admin">Admin</option>
                  <option value="agent">Agent</option>
                </select>
              </div>
            ))}
          </div>
          <form onSubmit={handleInvite} className="flex gap-1.5 pt-2 border-t border-slate-100 flex-wrap">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Name"
              className="flex-1 min-w-[100px] rounded-lg border border-novera-border px-2.5 py-1.5 text-xs"
            />
            <input
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="email@company.com"
              className="flex-1 min-w-[130px] rounded-lg border border-novera-border px-2.5 py-1.5 text-xs"
            />
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="rounded-lg border border-novera-border px-2 py-1.5 text-xs capitalize"
            >
              <option value="agent">Agent</option>
              <option value="admin">Admin</option>
              <option value="owner">Owner</option>
            </select>
            <button type="submit" className="rounded-lg novera-gradient px-3 py-1.5 text-xs font-semibold text-white">
              Add
            </button>
          </form>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Audit Logs */}
        <div className="xl:col-span-8 rounded-2xl border border-novera-border bg-white shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-novera-border">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-novera-indigo" />
              Immutable Audit Logs
            </h2>
          </div>
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {tenantAuditLogs.map((log) => (
              <div key={log.id} className="px-4 py-3 flex items-start justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        log.severity === 'critical'
                          ? 'bg-rose-500'
                          : log.severity === 'warning'
                          ? 'bg-amber-500'
                          : 'bg-indigo-500'
                      }`}
                    />
                    <span className="font-mono font-bold text-slate-800">{log.action}</span>
                    <span className="text-[10px] text-slate-400">{log.actor}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 pl-4">{log.summary}</p>
                </div>
                <span className="text-[10px] text-slate-400 shrink-0">{formatRelativeTime(log.timestamp)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Data Retention & Account Deletion */}
        <div className="xl:col-span-4 rounded-2xl border border-novera-border bg-white p-4 shadow-card space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Database className="w-4 h-4 text-novera-indigo" />
            Data Retention & Deletion
          </h2>
          <p className="text-[11px] text-slate-500">
            Schedule compliant tenant exports, retention purges, or full account deletion workflows.
          </p>
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => createRetentionRequest('export')}
              className="rounded-lg border border-novera-border bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              Export Data
            </button>
            <button
              onClick={() => createRetentionRequest('retention_purge')}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
            >
              <AlertTriangle className="w-3 h-3" />
              Purge Old Logs
            </button>
            <button
              onClick={() => createRetentionRequest('account_deletion')}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="w-3 h-3" />
              Delete Account
            </button>
          </div>
          <div className="space-y-1.5 pt-2 border-t border-slate-100">
            {tenantRetention.map((r) => (
              <div key={r.id} className="flex items-center justify-between text-[11px] rounded-lg bg-novera-surface p-2 border border-novera-border">
                <span className="font-semibold text-slate-800 capitalize">{r.requestType.replace('_', ' ')}</span>
                <span className="uppercase font-mono text-[10px] text-slate-500">{r.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
