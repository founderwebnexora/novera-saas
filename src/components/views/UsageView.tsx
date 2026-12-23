import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Cloud, Cpu, CreditCard, Info, MessageSquare } from 'lucide-react';
import { useNovera } from '../../context/NoveraContext';
import { formatBytes, formatUsd } from '../../utils/format';

export const UsageView: React.FC = () => {
  const { activeTenant, usageDays, aiUsageRows } = useNovera();

  const totalAiCost = aiUsageRows.reduce((s, r) => s + r.estimatedCostUsd, 0);
  const totalInput = aiUsageRows.reduce((s, r) => s + r.inputTokens, 0);
  const totalOutput = aiUsageRows.reduce((s, r) => s + r.outputTokens, 0);
  const totalReasoning = aiUsageRows.reduce((s, r) => s + r.reasoningTokens, 0);
  const totalMetaCost = usageDays.reduce((s, d) => s + d.metaCostUsd, 0);
  const totalBillableMsgs = usageDays.reduce((s, d) => s + d.serviceBillable + d.utility + d.marketing, 0);

  const quotaPct = Math.min(100, Math.round((activeTenant.freeServiceQuotaUsed / activeTenant.freeServiceQuotaLimit) * 100));
  const cloudPct = Math.min(100, Math.round((activeTenant.cloudinaryBytesUsed / activeTenant.cloudinaryQuotaBytes) * 100));

  return (
    <div className="h-full overflow-y-auto p-6 space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Usage & Cost Metering</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tenant: <span className="font-semibold text-slate-700">{activeTenant.name}</span> · Subscription billing deferred; metering active for accurate reporting.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-3 py-1 text-[11px] font-semibold text-novera-indigo">
          <CreditCard className="w-3.5 h-3.5" />
          Billing Deferred · Metering Active
        </span>
      </div>

      {/* Explicit Pricing Separation Notice */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
        <Info className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
        <div>
          <strong>Per-Message Billing &amp; 24h Window Rule:</strong> Meta bills each delivered message individually across 5 categories (<code>marketing</code>, <code>utility</code>, <code>authentication</code>, <code>service</code>, <code>meta_business_agent</code>). Each business phone number receives <strong>1,000 free service messages/month</strong> inside the 24h customer service window; do <u>not</u> assume the window makes all messages free. Meta costs are paid directly by each client&rsquo;s Meta account; Novera separately meters AI tokens &amp; Cloudinary infrastructure.
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>AI Est. Cost (Novera Infra)</span>
            <Cpu className="w-4 h-4 text-novera-indigo" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">{formatUsd(totalAiCost, 2)}</div>
          <div className="text-[10px] text-slate-400 mt-1 tabular-nums">
            {((totalInput + totalOutput + totalReasoning) / 1_000_000).toFixed(2)}M total tokens
          </div>
        </div>
        <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Meta Messaging (Client Pays)</span>
            <MessageSquare className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">{formatUsd(totalMetaCost, 2)}</div>
          <div className="text-[10px] text-slate-400 mt-1 tabular-nums">
            {totalBillableMsgs} billable delivered msgs (7d)
          </div>
        </div>
        <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card">
          <div className="text-[11px] font-medium text-slate-500">Free Service-Message Quota</div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
            {activeTenant.freeServiceQuotaUsed}
            <span className="text-xs font-medium text-slate-400"> / {activeTenant.freeServiceQuotaLimit}</span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full rounded-full ${quotaPct > 85 ? 'bg-rose-500' : 'novera-gradient'}`}
              style={{ width: `${quotaPct}%` }}
            />
          </div>
        </div>
        <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Cloudinary Media Usage</span>
            <Cloud className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
            {formatBytes(activeTenant.cloudinaryBytesUsed)}
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
            <div className="h-full bg-sky-500 rounded-full" style={{ width: `${cloudPct}%` }} />
          </div>
          <div className="text-[10px] text-slate-400 mt-1 tabular-nums">
            {activeTenant.cloudinaryTransformations.toLocaleString()} transforms
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card">
          <h2 className="text-sm font-bold text-slate-900 mb-3">WhatsApp Messages by Meta Pricing Category</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={usageDays}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ fontSize: 11, borderRadius: 10, borderColor: '#e6e8f0' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="serviceFree" name="Service (Free Quota)" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                <Bar dataKey="serviceBillable" name="Service (Billable)" stackId="a" fill="#f59e0b" />
                <Bar dataKey="utility" name="Utility Template" stackId="a" fill="#5e56e6" />
                <Bar dataKey="marketing" name="Marketing Template" stackId="a" fill="#b254d2" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Novera AI Cost vs Client Meta Cost (USD)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={usageDays}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
                <Tooltip contentStyle={{ fontSize: 11, borderRadius: 10, borderColor: '#e6e8f0' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="aiCostUsd" name="AI Cost (Novera Infra)" stroke="#5e56e6" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="metaCostUsd" name="Meta Cost (Client Direct)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* AI Provider & Model Token Breakdown */}
      <div className="rounded-2xl border border-novera-border bg-white shadow-card overflow-hidden">
        <div className="px-4 py-3 border-b border-novera-border flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">AI Provider & Model Token Metering (incl. Reasoning Tokens)</h2>
          <span className="text-[11px] text-slate-500">Paid by Novera infrastructure account</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500 border-b border-novera-border">
                <th className="py-2.5 px-4">Provider</th>
                <th className="py-2.5 px-3">Model</th>
                <th className="py-2.5 px-3 text-right">Calls</th>
                <th className="py-2.5 px-3 text-right">Input Tokens</th>
                <th className="py-2.5 px-3 text-right">Output Tokens</th>
                <th className="py-2.5 px-3 text-right">Reasoning Tokens</th>
                <th className="py-2.5 px-4 text-right">Est. Cost (USD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {aiUsageRows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-semibold text-slate-800">{row.provider}</td>
                  <td className="py-2.5 px-3 font-mono text-novera-indigo">{row.model}</td>
                  <td className="py-2.5 px-3 text-right">{row.calls.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right">{row.inputTokens.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right">{row.outputTokens.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right text-violet-700 font-medium">
                    {row.reasoningTokens > 0 ? row.reasoningTokens.toLocaleString() : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold text-slate-900">{formatUsd(row.estimatedCostUsd, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
