/** Payment evidence remains independent of reservation expiration. */
export const facilityPaymentStatus = (booking: Record<string, unknown>, expired: boolean): string => {
  const payment = String(booking.paymentStatus ?? 'Not recorded');
  const report = booking.paymentReport as { status?: unknown } | undefined;
  if (payment === 'paid') return 'paid';
  if (payment === 'report_rejected' || report?.status === 'rejected') return 'report_rejected';
  if (report?.status === 'reported' || payment === 'payment_reported') return expired ? 'report_expired' : 'payment_reported';
  if (expired && ['awaiting_payment', 'expired'].includes(payment)) return 'payment_not_reported';
  return payment;
};
/** Display only: a requested cancellation is not a completed cancellation. */
export const facilityReservationExpired = (booking: Record<string, unknown>, now = Date.now()): boolean => {
  const status = String(booking.status ?? '').trim().toLowerCase();
  if (status === 'expired') return true;
  if (!['pending', 'approved', 'confirmed'].includes(status)) return false;
  if (!['awaiting_payment', 'payment_reported'].includes(String(booking.paymentStatus))) return false;
  const raw = booking.reservationExpiresAt as { toMillis?: () => number } | undefined;
  const deadline = raw?.toMillis?.();
  return typeof deadline === 'number' && Number.isFinite(deadline) && deadline <= now;
};
export const facilityBookingStatus = (booking: Record<string, unknown>, now = Date.now()): string => {
  if (facilityReservationExpired(booking, now)) return 'expired';
  const status = String(booking.status ?? 'pending').trim().toLowerCase();
  return booking.cancellationStatus === 'requested' &&
    ['pending', 'approved', 'confirmed'].includes(status)
    ? 'cancellation_requested'
    : status;
};
export const facilityStatus = (v: unknown) =>
  ({
    cancellation_requested: 'Cancellation requested',
    pending: 'Pending',
    confirmed: 'Confirmed',
    approved: 'Approved',
    cancelled: 'Cancelled',
    expired: 'Expired',
    payment_not_reported: 'Not reported',
    report_expired: 'Reported — not verified before expiry',
    awaiting_payment: 'Awaiting payment',
    payment_reported: 'Payment reported — awaiting Admin verification',
    report_rejected: 'Payment report rejected',
    paid: 'Payment verified',
    not_required: 'Not required',
    requested: 'Requested',
    reported: 'Reported — awaiting verification',
    rejected: 'Rejected',
    upi: 'UPI',
    bank_transfer: 'Bank transfer',
    cash: 'Cash',
  })[String(v)] || String(v ?? 'Not recorded').replaceAll('_', ' ');
const pad = (n: number) => String(n).padStart(2, '0');
/** DD/MM/YYYY h:mm AM, in the viewer's local time. */
export const facilityDate = (v: number) => {
  const d = new Date(v);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${d.getHours() % 12 || 12}:${pad(d.getMinutes())} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
};
export const facilityDayLabel = (value: unknown): string =>
  String(value ?? '').replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1');

export const facilityPeopleLabel = (value: unknown): string => {
  const count = Number(value ?? 1);
  return `${count} ${count === 1 ? 'person' : 'people'}`;
};

const clock = (text: string) => {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i.exec(text.trim());
  if (!m) return null;
  const hour = Number(m[1]),
    minute = Number(m[2] ?? '0'),
    period = m[3]?.toUpperCase();
  if (minute > 59 || (period && (hour < 1 || hour > 12)) || (!period && hour > 23)) return null;
  const h12 = period ? hour : hour % 12 || 12;
  return `${h12}:${pad(minute)} ${period ?? (hour >= 12 ? 'PM' : 'AM')}`;
};
/** "6:00 AM – 7:00 AM". Unrecognised slot labels are returned unchanged. */
export const facilityTimeSlot = (slot: unknown) => {
  const raw = String(slot ?? '').trim();
  const parts = raw.split(/\s*[-–—]\s*/);
  if (parts.length !== 2) return raw;
  const hasPeriod = parts.map((p) => /[AP]M$/i.test(p.trim()));
  if (hasPeriod[0] !== hasPeriod[1]) return raw;
  const start = clock(parts[0]),
    end = clock(parts[1]);
  return start && end ? `${start} – ${end}` : raw;
};
