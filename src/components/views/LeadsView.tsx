import React, { useState } from 'react';
import { History, Plus, SlidersHorizontal, Target } from 'lucide-react';
import { useNovera } from '../../context/NoveraContext';
import type { Conversation } from '../../types/novera';
import { formatRelativeTime } from '../../utils/format';
import { PriorityBadge, StageBadge } from '../ui/Badges';
import { LeadOverrideModal } from '../inbox/LeadOverrideModal';

export const LeadsView: React.FC = () => {
  const {
    activeTenant,
    tenantConversations,
    overrideLead,
    updateTenantSettings,
    setSelectedConversationId,
    setActiveTab,
  } = useNovera();

  const [overrideTarget, setOverrideTarget] = useState<Conversation | null>(null);
  const [newRuleLabel, setNewRuleLabel] = useState('');
  const [newRuleWeight, setNewRuleWeight] = useState(15);

  const avgScore = Math.round(
    tenantConversations.reduce((s, c) => s + c.leadScore, 0) / Math.max(1, tenantConversations.length)
  );
  const urgentCount = tenantConversations.filter((c) => c.leadPriority === 'urgent' || c.leadPriority === 'high').length;
  const bookedCount = tenantConversations.filter((c) => c.leadStage === 'booked').length;

  const addQualificationRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleLabel.trim()) return;
    updateTenantSettings({
      qualificationRules: [
        ...activeTenant.qualificationRules,
        {
          id: `qr-${Date.now()}`,
          label: newRuleLabel.trim(),
          category: 'custom',
          criteria: 'Business-defined tenant criterion extracted only when explicitly stated.',
          weight: Number(newRuleWeight) || 10,
          required: false,
        },
      ],
    });
    setNewRuleLabel('');
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Lead Qualification & Scoring</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            AI + business-defined rules · Distinct <span className="font-semibold text-slate-700">lead_stage</span> and{' '}
            <span className="font-semibold text-slate-700">lead_priority</span> · Missing facts remain explicit &ldquo;Not provided&rdquo;.
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card">
          <div className="text-[11px] font-medium text-slate-500">Tracked Leads</div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">{tenantConversations.length}</div>
        </div>
        <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card">
          <div className="text-[11px] font-medium text-slate-500">Average Lead Score</div>
          <div className="text-2xl font-extrabold text-novera-indigo tabular-nums mt-1">{avgScore} / 100</div>
        </div>
        <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card">
          <div className="text-[11px] font-medium text-slate-500">High / Urgent Priority</div>
          <div className="text-2xl font-extrabold text-rose-600 tabular-nums mt-1">{urgentCount}</div>
        </div>
        <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card">
          <div className="text-[11px] font-medium text-slate-500">Stage: Booked</div>
          <div className="text-2xl font-extrabold text-emerald-600 tabular-nums mt-1">{bookedCount}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Leads Table */}
        <div className="xl:col-span-8 rounded-2xl border border-novera-border bg-white shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-novera-border flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-novera-indigo" />
              Active Leads Matrix
            </h2>
            <span className="text-[11px] text-slate-500">Full override history retained</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500 border-b border-novera-border">
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-3">Score</th>
                  <th className="py-2.5 px-3">Priority (Urgency)</th>
                  <th className="py-2.5 px-3">Stage (Pipeline)</th>
                  <th className="py-2.5 px-3">Reason</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {tenantConversations.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <button
                        onClick={() => {
                          setSelectedConversationId(c.id);
                          setActiveTab('inbox');
                        }}
                        className="font-bold text-slate-900 hover:text-novera-indigo text-left"
                      >
                        {c.customerName}
                      </button>
                      <div className="text-[10px] text-slate-400 tabular-nums">{c.phone}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-slate-900 tabular-nums w-7">{c.leadScore}</span>
                        <div className="w-16 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div className="h-full novera-gradient rounded-full" style={{ width: `${c.leadScore}%` }} />
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <PriorityBadge priority={c.leadPriority} />
                    </td>
                    <td className="py-3 px-3">
                      <StageBadge stage={c.leadStage} />
                    </td>
                    <td className="py-3 px-3 max-w-[220px]">
                      <p className="text-[11px] text-slate-600 line-clamp-2">{c.qualificationReason}</p>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setOverrideTarget(c)}
                        className="inline-flex items-center gap-1 rounded-lg border border-novera-border bg-white px-2.5 py-1 text-[11px] font-semibold text-novera-indigo hover:bg-novera-soft"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        Override
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Business-Defined Rules + Recent History */}
        <div className="xl:col-span-4 space-y-4">
          <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Tenant Qualification Rules</h2>
            <div className="space-y-2">
              {activeTenant.qualificationRules.map((rule) => (
                <div key={rule.id} className="rounded-xl border border-novera-border bg-novera-surface p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">{rule.label}</span>
                    <span className="text-[10px] font-bold text-novera-indigo tabular-nums">{rule.weight}%</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">{rule.criteria}</p>
                </div>
              ))}
            </div>
            <form onSubmit={addQualificationRule} className="flex gap-1.5 pt-2 border-t border-slate-100">
              <input
                value={newRuleLabel}
                onChange={(e) => setNewRuleLabel(e.target.value)}
                placeholder="New business criterion..."
                className="flex-1 rounded-lg border border-novera-border px-2.5 py-1.5 text-xs focus:border-novera-indigo focus:outline-none"
              />
              <input
                type="number"
                value={newRuleWeight}
                onChange={(e) => setNewRuleWeight(Number(e.target.value))}
                className="w-14 rounded-lg border border-novera-border px-2 py-1.5 text-xs tabular-nums"
              />
              <button type="submit" className="rounded-lg bg-novera-indigo px-2.5 text-white">
                <Plus className="w-4 h-4" />
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card space-y-2.5">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <History className="w-4 h-4 text-novera-indigo" />
              Score & Stage Change Log
            </h2>
            <div className="space-y-2.5 max-h-60 overflow-y-auto">
              {tenantConversations
                .flatMap((c) => c.scoreHistory.map((h) => ({ ...h, customerName: c.customerName })))
                .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
                .map((h) => (
                  <div key={h.id} className="text-[11px] border-l-2 border-novera-indigo pl-2.5">
                    <div className="font-semibold text-slate-800">
                      {h.customerName}: {h.previousScore} → {h.newScore}
                      {h.isManualOverride ? (
                        <span className="ml-1.5 rounded bg-violet-100 px-1 py-0.2 text-[9px] font-bold text-violet-700 uppercase">
                          override
                        </span>
                      ) : null}
                    </div>
                    <div className="text-slate-600">{h.reason}</div>
                    <div className="text-[10px] text-slate-400">
                      {h.changedBy} · {formatRelativeTime(h.timestamp)}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>

      {overrideTarget && (
        <LeadOverrideModal
          open={Boolean(overrideTarget)}
          conversation={overrideTarget}
          onClose={() => setOverrideTarget(null)}
          onSave={(score, stage, priority, reason) => overrideLead(overrideTarget.id, score, stage, priority, reason)}
        />
      )}
    </div>
  );
};
