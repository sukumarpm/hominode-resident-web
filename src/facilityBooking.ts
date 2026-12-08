import type { Data, Session } from './models';
export function facilityPriceMinor(d: Data, s: Session, type = 'daily'): number {
  const resident = String(s.profile.data.residentType || s.profile.data.ownershipType || '')
    .trim()
    .toLowerCase();
  let price: unknown;
  if (type !== 'daily')
    price = (d.subscriptionPackages as Data | undefined)?.[type[0].toUpperCase() + type.slice(1)];
  else if (d.isFree === true) price = 0;
  else if (d.pricingMode === 'resident_type')
    price = d[resident === 'owner' ? 'ownerPricePerDay' : 'tenantPricePerDay'];
  else price = d.pricePerDay;
  if (
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price < 0 ||
    !Number.isSafeInteger(Math.round(price * 100)) ||
    Math.abs(price * 100 - Math.round(price * 100)) > 0.000001
  )
    throw Error('Facility price unavailable.');
  return Math.round(price * 100);
}
export function facilityRefundActivity(value: unknown) {
  if (value == null) return undefined;
  const v = value as Data;
  if (
    !Number.isSafeInteger(v.grossReceivedMinor) ||
    !Number.isSafeInteger(v.facilityRefundsMinor) ||
    !Number.isSafeInteger(v.netCollectionsMinor) ||
    Number(v.grossReceivedMinor) < 0 ||
    Number(v.facilityRefundsMinor) < 0 ||
    BigInt(Number(v.grossReceivedMinor)) - BigInt(Number(v.facilityRefundsMinor)) !==
      BigInt(Number(v.netCollectionsMinor))
  )
    throw Error('Invalid refund totals.');
  const rows = facilityRefundRows(v.refunds);
  if (
    rows.reduce((s, r) => s + BigInt(Number(r.amountMinor)), 0n) !==
    BigInt(Number(v.facilityRefundsMinor))
  )
    throw Error('Invalid refund details.');
  return v as {
    grossReceivedMinor: number;
    facilityRefundsMinor: number;
    netCollectionsMinor: number;
    refunds: Data[];
  };
}
export function facilityActivityText(v: ReturnType<typeof facilityRefundActivity>) {
  return v
    ? `Gross collections: INR ${(v.grossReceivedMinor / 100).toFixed(2)} · Exceptional refunds: INR ${(v.facilityRefundsMinor / 100).toFixed(2)} · Net collections: INR ${(v.netCollectionsMinor / 100).toFixed(2)}`
    : 'Refund information unavailable';
}

export function bookingIsUpcoming(b: Data, zone: unknown, now = Date.now()): boolean {
  const stored = (b.bookingStartAt as { toMillis?: () => number })?.toMillis?.();
  if (stored !== undefined) return Number.isFinite(stored) && stored > now;
  if (typeof zone !== 'string' || !zone) return false;
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const local = (d: Date) => {
      const p = Object.fromEntries(fmt.formatToParts(d).map((v) => [v.type, v.value]));
      return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
    };
    const date = (b.date as { toDate?: () => Date })?.toDate?.();
    const key = String(b.bookingDateKey || (date ? local(date).slice(0, 10) : ''));
    if (!key) return false;
    const m = /^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?\s*[-–—]/i.exec(String(b.timeSlot || ''));
    let h = m ? Number(m[1]) : 0;
    const minute = m ? Number(m[2] || 0) : 0;
    if (m?.[3]) h = (h % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0);
    return (
      `${key}T${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}` >
      local(new Date(now))
    );
  } catch {
    return false;
  }
}

export function facilityRefundRows(value: unknown): Data[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw Error('Invalid refund history.');
  const ids = new Set();
  for (const r of value) {
    if (
      !r ||
      typeof r !== 'object' ||
      typeof r.id !== 'string' ||
      !r.id ||
      ids.has(r.id) ||
      typeof r.billId !== 'string' ||
      !Number.isSafeInteger(r.amountMinor) ||
      r.amountMinor <= 0 ||
      !Number.isSafeInteger(r.payoutAtMs) ||
      r.payoutAtMs < 0 ||
      !['cash', 'bank_transfer', 'upi'].includes(r.payoutMethod)
    )
      throw Error('Invalid refund history.');
    ids.add(r.id);
  }
  return value;
}
export function statementFacilityRefunds(statement: {
  facilityRefundActivity?: ReturnType<typeof facilityRefundActivity>;
  bills: { facilityRefunds?: Data[] }[];
}): Data[] {
  const rows = new Map<string, Data>();
  for (const r of [
    ...facilityRefundRows(statement.facilityRefundActivity?.refunds),
    ...statement.bills.flatMap((b) => b.facilityRefunds ?? []),
  ])
    rows.set(String(r.id), r);
  return [...rows.values()];
}

export function bookingDateKey(b: Data, zone: unknown): string {
  if (typeof b.bookingDateKey === 'string') return b.bookingDateKey;
  const date = (b.date as { toDate?: () => Date })?.toDate?.();
  if (!date || typeof zone !== 'string') return '';
  try {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
        .formatToParts(date)
        .map((v) => [v.type, v.value]),
    );
    return `${p.year}-${p.month}-${p.day}`;
  } catch {
    return '';
  }
}
