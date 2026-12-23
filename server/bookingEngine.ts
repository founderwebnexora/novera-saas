/**
 * Unified Booking Engine availability revalidation guard.
 * Supports Simple (1 shared Google Calendar) and Advanced (multi-staff, buffers).
 * Never confirms a booking before availability revalidation & calendar write succeed.
 */
export interface BookingSlot {
  calendarId: string;
  startsAtIso: string;
  endsAtIso: string;
  bufferBeforeMin?: number;
  bufferAfterMin?: number;
  status: 'pending' | 'confirmed' | 'rescheduled' | 'cancelled' | 'completed';
}

export function hasBookingConflict(candidate: BookingSlot, existingBookings: BookingSlot[]): boolean {
  const candStart = new Date(candidate.startsAtIso).getTime() - (candidate.bufferBeforeMin ?? 0) * 60_000;
  const candEnd = new Date(candidate.endsAtIso).getTime() + (candidate.bufferAfterMin ?? 0) * 60_000;

  return existingBookings.some((b) => {
    if (b.calendarId !== candidate.calendarId) return false;
    if (b.status === 'cancelled') return false;
    const existStart = new Date(b.startsAtIso).getTime() - (b.bufferBeforeMin ?? 0) * 60_000;
    const existEnd = new Date(b.endsAtIso).getTime() + (b.bufferAfterMin ?? 0) * 60_000;
    return candStart < existEnd && candEnd > existStart;
  });
}
