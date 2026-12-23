import React, { useState } from 'react';
import { AlertCircle, CalendarClock, CheckCircle2, Plus, RefreshCw, Users, XCircle } from 'lucide-react';
import { useNovera } from '../../context/NoveraContext';
import { formatRelativeTime } from '../../utils/format';

export const BookingsView: React.FC = () => {
  const {
    activeTenant,
    tenantBookings,
    calendars,
    services,
    staff,
    setTenantBookingMode,
    createBooking,
    updateBookingStatus,
    rescheduleBooking,
  } = useNovera();

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [serviceId, setServiceId] = useState(services[0].id);
  const [calendarId, setCalendarId] = useState(
    activeTenant.bookingMode === 'simple' ? calendars[0].id : calendars[1].id
  );
  const [startsAt, setStartsAt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(14, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  });
  const [notes, setNotes] = useState('');
  const [conflictError, setConflictError] = useState<string | null>(null);

  const visibleCalendars =
    activeTenant.bookingMode === 'simple'
      ? calendars.filter((c) => c.isSharedDefault)
      : calendars.filter((c) => !c.isSharedDefault);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setConflictError(null);
    if (!customerName.trim()) {
      setConflictError('Customer name is required.');
      return;
    }
    const result = createBooking({
      customerName: customerName.trim(),
      phone: phone.trim(),
      serviceId,
      calendarId: visibleCalendars.some((c) => c.id === calendarId) ? calendarId : visibleCalendars[0].id,
      startsAt: new Date(startsAt).toISOString(),
      notes,
    });
    if (!result.ok) {
      setConflictError(result.error ?? 'Booking slot conflict detected.');
    } else {
      setCustomerName('');
      setNotes('');
    }
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Unified Booking Engine</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            One architecture supporting Simple (shared calendar) & Advanced (multi-staff, buffers) · Double-booking prevention active.
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-white border border-novera-border p-1 shadow-card">
          {(['simple', 'advanced'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => {
                setTenantBookingMode(mode);
                const nextCal = mode === 'simple' ? calendars.find((c) => c.isSharedDefault) : calendars.find((c) => !c.isSharedDefault);
                if (nextCal) setCalendarId(nextCal.id);
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition-all ${
                activeTenant.bookingMode === mode ? 'novera-gradient text-white shadow-glow' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {mode} Mode
            </button>
          ))}
        </div>
      </div>

      {/* Connected Calendars Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {visibleCalendars.map((cal) => (
          <div key={cal.id} className="rounded-2xl border border-novera-border bg-white p-4 shadow-card">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">{cal.label}</div>
                <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">{cal.googleCalendarId}</div>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  cal.syncStatus === 'synced' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                }`}
              >
                <RefreshCw className="w-2.5 h-2.5" />
                {cal.syncStatus}
              </span>
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
              <span>{cal.workingHours}</span>
              <span>{formatRelativeTime(cal.lastSyncedAt)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Booking List */}
        <div className="xl:col-span-8 rounded-2xl border border-novera-border bg-white shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-novera-border flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-novera-indigo" />
              Upcoming Appointments (Google Calendar ↔ Supabase)
            </h2>
            <span className="text-[11px] text-slate-500">{tenantBookings.length} total</span>
          </div>
          <div className="divide-y divide-slate-100">
            {tenantBookings.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">No bookings for this tenant yet.</div>
            ) : (
              tenantBookings.map((b) => {
                const svc = services.find((s) => s.id === b.serviceId);
                const cal = calendars.find((c) => c.id === b.calendarId);
                const member = staff.find((s) => s.id === b.assignedStaffId);
                return (
                  <div key={b.id} className="p-4 flex items-start justify-between gap-4 flex-wrap hover:bg-slate-50/70">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900">{b.customerName}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            b.status === 'confirmed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : b.status === 'cancelled'
                              ? 'bg-rose-50 text-rose-700'
                              : b.status === 'rescheduled'
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {b.status}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          GCal: {b.syncState}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-slate-700">
                        {svc?.name} · {svc?.durationMinutes}m (buffers {svc?.bufferBeforeMinutes}/{svc?.bufferAfterMinutes}m)
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                        <span>
                          {new Date(b.startsAt).toLocaleString([], {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          {member?.name ?? cal?.label}
                        </span>
                      </div>
                      {b.notes && <p className="text-[11px] text-slate-500 italic">{b.notes}</p>}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {b.status === 'pending' && (
                        <button
                          onClick={() => updateBookingStatus(b.id, 'confirmed')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Confirm
                        </button>
                      )}
                      {b.status !== 'cancelled' && (
                        <>
                          <button
                            onClick={() => {
                              const next = new Date(new Date(b.startsAt).getTime() + 2 * 3_600_000).toISOString();
                              rescheduleBooking(b.id, next);
                            }}
                            className="rounded-lg border border-novera-border bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            +2h Reschedule
                          </button>
                          <button
                            onClick={() => updateBookingStatus(b.id, 'cancelled')}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <XCircle className="w-3 h-3" />
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Create Booking Form (with Revalidation Guard) */}
        <form onSubmit={handleCreate} className="xl:col-span-4 rounded-2xl border border-novera-border bg-white p-4 shadow-card space-y-3 h-fit">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-novera-indigo" />
            Create & Revalidate Booking
          </h2>
          <p className="text-[11px] text-slate-500">
            Revalidates calendar availability & appointment buffers before confirming. Try picking tomorrow at 14:00 on Ananya&rsquo;s calendar to test double-booking protection.
          </p>

          {conflictError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              {conflictError}
            </div>
          )}

          <div>
            <label className="text-[11px] font-semibold text-slate-700">Customer Name</label>
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g., Riya Deshmukh"
              className="mt-1 w-full rounded-lg border border-novera-border px-2.5 py-1.5 text-xs focus:border-novera-indigo focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-700">WhatsApp Phone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full rounded-lg border border-novera-border px-2.5 py-1.5 text-xs tabular-nums focus:border-novera-indigo focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-700">Service & Duration</label>
            <select
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-novera-border px-2.5 py-1.5 text-xs"
            >
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.durationMinutes}m · {s.priceLabel})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-700">Target Calendar</label>
            <select
              value={calendarId}
              onChange={(e) => setCalendarId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-novera-border px-2.5 py-1.5 text-xs"
            >
              {visibleCalendars.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-700">Start Date & Time</label>
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="mt-1 w-full rounded-lg border border-novera-border px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-700">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-novera-border p-2 text-xs"
            />
          </div>
          <button type="submit" className="w-full rounded-xl novera-gradient py-2.5 text-xs font-semibold text-white shadow-glow">
            Validate Slot & Confirm Booking
          </button>
        </form>
      </div>
    </div>
  );
};
