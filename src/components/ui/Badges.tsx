import React from 'react';
import { Bot, Sparkles, UserCheck } from 'lucide-react';
import type { ConversationMode, LeadPriority, LeadStage, SupportedLanguage } from '../../types/novera';

export const PriorityBadge: React.FC<{ priority: LeadPriority; compact?: boolean }> = ({ priority, compact }) => {
  const styles: Record<LeadPriority, string> = {
    urgent: 'bg-rose-50 text-rose-700 ring-rose-200',
    high: 'bg-amber-50 text-amber-700 ring-amber-200',
    medium: 'bg-sky-50 text-sky-700 ring-sky-200',
    low: 'bg-slate-100 text-slate-600 ring-slate-200',
  };
  const dots: Record<LeadPriority, string> = {
    urgent: 'bg-rose-500',
    high: 'bg-amber-500',
    medium: 'bg-sky-500',
    low: 'bg-slate-400',
  };
  return (
    <span
      title={`Lead Priority: ${priority}`}
      className={`inline-flex items-center gap-1 rounded-full ring-1 ring-inset font-medium capitalize whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${styles[priority]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dots[priority]}`} />
      {compact ? priority : `${priority} priority`}
    </span>
  );
};

export const StageBadge: React.FC<{ stage: LeadStage; compact?: boolean }> = ({ stage, compact }) => {
  const styles: Record<LeadStage, string> = {
    new: 'bg-slate-50 text-slate-600 border-slate-200',
    qualified: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    engaged: 'bg-violet-50 text-violet-700 border-violet-200',
    proposal: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
    booked: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    won: 'bg-green-50 text-green-700 border-green-200',
    lost: 'bg-slate-100 text-slate-500 border-slate-200',
  };
  return (
    <span
      title={`Lead Stage: ${stage}`}
      className={`inline-flex items-center rounded border font-medium capitalize whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${styles[stage]}`}
    >
      {stage}
    </span>
  );
};

export const ModePill: React.FC<{ mode: ConversationMode; compact?: boolean }> = ({ mode, compact }) => {
  if (mode === 'autopilot') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 font-medium whitespace-nowrap ${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
        }`}
      >
        <Bot className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
        Autopilot
      </span>
    );
  }
  if (mode === 'copilot') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200 font-medium whitespace-nowrap ${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
        }`}
      >
        <Sparkles className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
        Copilot
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200 font-medium whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      }`}
    >
      <UserCheck className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
      Human
    </span>
  );
};

export const LangChip: React.FC<{ lang: SupportedLanguage; codeSwitch?: boolean }> = ({ lang, codeSwitch }) => (
  <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
    {lang}
    {codeSwitch ? <span className="text-novera-violet">⇄</span> : null}
  </span>
);
