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
  })[String(v)] || String(v ?? 'Not recorded').replaceAll('_', ' ');
export const facilityDate = (v: number) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(v),
  );
