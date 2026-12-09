export const facilityStatus = (v: unknown) =>
  ({
    pending: 'Pending',
    confirmed: 'Confirmed',
    approved: 'Approved',
    cancelled: 'Cancelled',
    expired: 'Expired',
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
export const facilityDate = (v: number) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(v),
  );

export const facilityDayLabel = (value: unknown): string =>
  String(value ?? '').replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1');

export const facilityPeopleLabel = (value: unknown): string => {
  const count = Number(value ?? 1);
  return `${count} ${count === 1 ? 'person' : 'people'}`;
};
