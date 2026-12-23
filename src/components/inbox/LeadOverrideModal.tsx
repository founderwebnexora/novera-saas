import React, { useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import type { Conversation, LeadPriority, LeadStage } from '../../types/novera';

interface LeadOverrideModalProps {
  open: boolean;
  conversation: Conversation;
  onClose: () => void;
  onSave: (score: number, stage: LeadStage, priority: LeadPriority, reason: string) => void;
}

const STAGES: LeadStage[] = ['new', 'qualified', 'engaged', 'proposal', 'booked', 'won', 'lost'];
const PRIORITIES: LeadPriority[] = ['urgent', 'high', 'medium', 'low'];

export const LeadOverrideModal: React.FC<LeadOverrideModalProps> = ({
  open,
  conversation,
  onClose,
  onSave,
}) => {
  const [score, setScore] = useState(conversation.leadScore);
  const [stage, setStage] = useState<LeadStage>(conversation.leadStage);
  const [priority, setPriority] = useState<LeadPriority>(conversation.leadPriority);
  const [reason, setReason] = useState('');

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-novera-border shadow-elevated overflow-hidden">
        <div className="px-5 py-4 border-b border-novera-border flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-novera-indigo" />
              Override Lead Qualification
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{conversation.customerName} · Audited change history retained</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5">
              <span>Lead Score (0–100)</span>
              <span className="tabular-nums text-novera-indigo text-sm">{score}</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={score}
              onChange={(e) => setScore(Number(e.target.value))}
              className="w-full accent-novera-indigo"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-700">Lead Stage (Pipeline)</label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as LeadStage)}
                className="mt-1 w-full rounded-lg border border-novera-border px-2.5 py-2 text-xs capitalize focus:border-novera-indigo focus:outline-none"
              >
                {STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-700">Lead Priority (Urgency)</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as LeadPriority)}
                className="mt-1 w-full rounded-lg border border-novera-border px-2.5 py-2 text-xs capitalize focus:border-novera-indigo focus:outline-none"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-600">
            Stage tracks pipeline progression; Priority tracks response urgency. Updating either never alters the other automatically.
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-700">Reason for override *</label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Confirmed 25-box wedding order budget on call"
              className="mt-1 w-full rounded-lg border border-novera-border p-2.5 text-xs focus:border-novera-indigo focus:outline-none"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-novera-border bg-slate-50 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70">
            Cancel
          </button>
          <button
            onClick={() => {
              onSave(score, stage, priority, reason.trim() || 'Authorized staff override');
              onClose();
            }}
            className="rounded-lg novera-gradient px-4 py-1.5 text-xs font-semibold text-white shadow-glow"
          >
            Save Override
          </button>
        </div>
      </div>
    </div>
  );
};
