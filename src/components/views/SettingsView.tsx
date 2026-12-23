import React, { useState } from 'react';
import { Bot, Calendar, Globe2, RotateCcw, Settings2, Users } from 'lucide-react';
import { useNovera } from '../../context/NoveraContext';
import type { ConversationMode, SupportedLanguage } from '../../types/novera';
import { langLabel } from '../../utils/format';

export const SettingsView: React.FC = () => {
  const { activeTenant, services, staff, updateTenantSettings, resetDemoState } = useNovera();
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');

  const toggleLang = (lang: SupportedLanguage) => {
    const exists = activeTenant.supportedLanguages.includes(lang);
    const next = exists
      ? activeTenant.supportedLanguages.filter((l) => l !== lang)
      : [...activeTenant.supportedLanguages, lang];
    if (next.length === 0) return;
    updateTenantSettings({ supportedLanguages: next });
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Language, Timezone & Business Configuration</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tenant-level settings for <span className="font-semibold text-slate-700">{activeTenant.name}</span>.
          </p>
        </div>
        <button
          onClick={resetDemoState}
          className="inline-flex items-center gap-1.5 rounded-lg border border-novera-border bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Demo Data
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Language & Timezone */}
        <div className="rounded-2xl border border-novera-border bg-white p-5 shadow-card space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-novera-indigo" />
            Multilingual & Timezone Settings
          </h2>
          <div>
            <label className="text-[11px] font-semibold text-slate-700">Default Language</label>
            <select
              value={activeTenant.defaultLanguage}
              onChange={(e) => updateTenantSettings({ defaultLanguage: e.target.value as SupportedLanguage })}
              className="mt-1 w-full rounded-lg border border-novera-border px-3 py-2 text-xs"
            >
              {(['en', 'hi', 'te'] as SupportedLanguage[]).map((l) => (
                <option key={l} value={l}>
                  {langLabel(l)} ({l.toUpperCase()})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-700">Supported Languages (Auto-Detect & Code-Switch)</label>
            <div className="mt-1.5 flex gap-2 flex-wrap">
              {(['en', 'hi', 'te'] as SupportedLanguage[]).map((l) => {
                const active = activeTenant.supportedLanguages.includes(l);
                return (
                  <button
                    key={l}
                    onClick={() => toggleLang(l)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                      active ? 'bg-novera-soft border-novera-indigo text-novera-indigo' : 'bg-white border-novera-border text-slate-500'
                    }`}
                  >
                    {langLabel(l)}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-700">Timezone</label>
            <select
              value={activeTenant.timezone}
              onChange={(e) => updateTenantSettings({ timezone: e.target.value })}
              className="mt-1 w-full rounded-lg border border-novera-border px-3 py-2 text-xs font-mono"
            >
              <option value="Asia/Kolkata">Asia/Kolkata (IST +05:30)</option>
              <option value="Asia/Dubai">Asia/Dubai (GST +04:00)</option>
              <option value="Europe/London">Europe/London (GMT/BST)</option>
              <option value="America/New_York">America/New_York (EST/EDT)</option>
            </select>
          </div>
        </div>

        {/* AI Operating Mode & Handoff Rules */}
        <div className="rounded-2xl border border-novera-border bg-white p-5 shadow-card space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Bot className="w-4 h-4 text-novera-violet" />
            AI Operating Mode & Handoff Rules
          </h2>
          <div>
            <label className="text-[11px] font-semibold text-slate-700">Default Mode for New Conversations</label>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(['autopilot', 'copilot', 'human_only'] as ConversationMode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => updateTenantSettings({ defaultAiMode: m })}
                  className={`rounded-lg border py-2 text-xs font-semibold capitalize ${
                    activeTenant.defaultAiMode === m
                      ? 'novera-gradient text-white border-transparent shadow-glow'
                      : 'bg-white border-novera-border text-slate-600'
                  }`}
                >
                  {m.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2.5 text-xs">
            <label className="flex items-center justify-between gap-3 rounded-lg bg-novera-surface p-2.5 border border-novera-border cursor-pointer">
              <span>Auto-switch to Human Only on WhatsApp Mobile App Echo</span>
              <input
                type="checkbox"
                checked={activeTenant.handoffRules.onMobileAppEcho}
                onChange={(e) =>
                  updateTenantSettings({
                    handoffRules: { ...activeTenant.handoffRules, onMobileAppEcho: e.target.checked },
                  })
                }
                className="rounded text-novera-indigo"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg bg-novera-surface p-2.5 border border-novera-border cursor-pointer">
              <span>Handoff on negative customer sentiment</span>
              <input
                type="checkbox"
                checked={activeTenant.handoffRules.onNegativeSentiment}
                onChange={(e) =>
                  updateTenantSettings({
                    handoffRules: { ...activeTenant.handoffRules, onNegativeSentiment: e.target.checked },
                  })
                }
                className="rounded text-novera-indigo"
              />
            </label>
            <div className="flex items-center justify-between gap-3 rounded-lg bg-novera-surface p-2.5 border border-novera-border">
              <span>Escalate to staff when Lead Score exceeds</span>
              <span className="font-bold text-novera-indigo tabular-nums">
                {activeTenant.handoffRules.onHighPriorityAbove}
              </span>
            </div>
          </div>
        </div>

        {/* Business Hours & Holidays */}
        <div className="rounded-2xl border border-novera-border bg-white p-5 shadow-card space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-novera-indigo" />
            Business Hours & Holidays
          </h2>
          <div className="space-y-1.5">
            {activeTenant.businessHours.map((bh, idx) => (
              <div key={bh.day} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bh.enabled}
                    onChange={(e) => {
                      const next = activeTenant.businessHours.map((item, i) =>
                        i === idx ? { ...item, enabled: e.target.checked } : item
                      );
                      updateTenantSettings({ businessHours: next });
                    }}
                    className="rounded text-novera-indigo"
                  />
                  <span className="font-medium text-slate-800 w-24">{bh.day}</span>
                </label>
                <span className="font-mono text-[11px] text-slate-500">
                  {bh.enabled ? `${bh.open} – ${bh.close}` : 'Closed'}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="text-[11px] font-bold text-slate-700">Upcoming Holidays</div>
            <div className="flex flex-wrap gap-1.5">
              {activeTenant.holidays.map((h) => (
                <span key={h.date} className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[10px] font-medium text-rose-700">
                  {h.date} · {h.name}
                </span>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newHolidayDate || !newHolidayName.trim()) return;
                updateTenantSettings({
                  holidays: [...activeTenant.holidays, { date: newHolidayDate, name: newHolidayName.trim() }],
                });
                setNewHolidayDate('');
                setNewHolidayName('');
              }}
              className="flex gap-1.5"
            >
              <input
                type="date"
                value={newHolidayDate}
                onChange={(e) => setNewHolidayDate(e.target.value)}
                className="rounded-lg border border-novera-border px-2 py-1 text-xs"
              />
              <input
                value={newHolidayName}
                onChange={(e) => setNewHolidayName(e.target.value)}
                placeholder="Holiday name"
                className="flex-1 rounded-lg border border-novera-border px-2.5 py-1 text-xs"
              />
              <button type="submit" className="rounded-lg bg-novera-indigo px-3 py-1 text-xs font-semibold text-white">
                Add
              </button>
            </form>
          </div>
        </div>

        {/* Services & Staff Availability */}
        <div className="rounded-2xl border border-novera-border bg-white p-5 shadow-card space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-novera-indigo" />
            Services, Durations & Staff Availability
          </h2>
          <div className="space-y-2">
            {services.map((s) => (
              <div key={s.id} className="rounded-xl border border-novera-border bg-novera-surface p-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-800">{s.name}</div>
                  <div className="text-[10px] text-slate-500">
                    Duration {s.durationMinutes}m · Buffers {s.bufferBeforeMinutes}m / {s.bufferAfterMinutes}m
                  </div>
                </div>
                <span className="font-semibold text-novera-indigo">{s.priceLabel}</span>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Staff Schedules
            </div>
            {staff.map((m) => (
              <div key={m.id} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className={`h-6 w-6 rounded-full ${m.color} text-white text-[10px] font-bold flex items-center justify-center`}>
                    {m.initials}
                  </span>
                  <span className="font-medium text-slate-800">{m.name}</span>
                </div>
                <span className="text-[11px] text-slate-500">{m.workingHours}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
