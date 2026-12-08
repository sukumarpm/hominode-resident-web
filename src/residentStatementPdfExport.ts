import {facilityActivityText,statementFacilityRefunds} from './facilityBooking';
import type { Session } from './models';
import type { ResidentBillingStatement } from './residentBillingStatement';
import { formatInrMinorUnits } from './models';

const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char,
  );

const monthName = (period: string): string => {
  const [year, month] = period.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
};

const money = (minor: number): string => escapeHtml(formatInrMinorUnits(minor));
const row = (label: string, value: string) =>
  '<div class="detail"><span>' + escapeHtml(label) + '</span><strong>' + value + '</strong></div>';
const date = (timestamp: number) =>
  new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(timestamp));

/**
 * Printable, standalone HTML for a resident's already-authorized monthly
 * statement. All figures are taken directly from the validated callable
 * response; this function never fetches, modifies, or recalculates money.
 */
export function buildResidentStatementPrintHtml(statement: ResidentBillingStatement, session: Session): string {
  if (session.role !== 'resident' || session.profile.role !== 'resident' ||
      !session.community || session.community.id !== statement.communityId ||
      session.uid !== statement.residentId ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(statement.billingPeriod)) {
    throw new Error('Statement and resident session do not match.');
  }

  const summary = statement.summary;
  const communityName = escapeHtml(session.community.name || 'Community');
  const residentName = escapeHtml(session.profile.name || 'Resident');
  const unit = escapeHtml(session.profile.flatLabel || session.profile.flatId || 'Not recorded');
  const period = escapeHtml(monthName(statement.billingPeriod));
  const billMarkup = statement.bills.map((bill) => {
    const chargeLines = bill.chargeLines.map((line) => row(line.label, money(line.amountMinor))).join('');
    const settlements = bill.settlements.length
      ? bill.settlements.map((settlement) =>
          '<div class="settlement">' +
          row('Payment method', escapeHtml(settlement.method.replaceAll('_', ' ').toUpperCase())) +
          row('Amount allocated', money(settlement.netAppliedMinor)) +
          row('Received', escapeHtml(date(settlement.receivedAt))) +
          (settlement.reference ? row('Reference', escapeHtml(settlement.reference)) : '') +
          '</div>',
        ).join('')
      : '<p class="muted">No payments applied to this bill yet.</p>';
    return '<section class="bill">' +
      '<div class="section-title"><h2>' + escapeHtml(monthName(bill.billingPeriod)) +
      '</h2><span class="status">' + escapeHtml(bill.status.replaceAll('_', ' ')) + '</span></div>' +
      row('Due date', escapeHtml(bill.dueDateKey)) +
      row('Total billed', money(bill.amountMinor)) +
      row('Payment allocations', money(bill.paidAllocationMinor)) +
      row('Credit applied', money(bill.creditAppliedMinor)) +
      row('Outstanding', money(bill.outstandingMinor)) +
      '<h3>Charge breakdown</h3>' + chargeLines +
      '<h3>Settlements</h3>' + settlements +
      '</section>';
  }).join('');

  const title = (session.community.name || 'Community') + ' - Monthly Statement - ' + period;
  return [
    '<!doctype html><html lang="en"><head><meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>', title, '</title>',
    '<style>',
    '@page{size:A4;margin:15mm 17mm}',
    'html,body{margin:0;padding:0;background:#fff;color:#233553;font:12px/1.55 Arial,Helvetica,sans-serif}',
    '.page{max-width:850px;margin:auto;padding:20px 24px}',
    '.brand{border-bottom:3px solid #173c66;padding-bottom:17px}',
    '.powered img{width:23px;height:23px;object-fit:contain}',
    '.brand-name{font-weight:800;font-size:24px;letter-spacing:.2px;color:#173c66}',
    '.sub{color:#677c96;font-size:11px}.powered{display:flex;align-items:center;gap:7px;justify-content:flex-end;margin-top:14px;color:#708199;font-size:10px}',
    'h1{font-size:23px;margin:22px 0 2px;color:#173c66}',
    'h2{font-size:15px;margin:0;color:#173c66}',
    'h3{font-size:12px;margin:16px 0 7px;color:#314968}',
    '.meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 24px;margin:20px 0}',
    '.meta div{border-bottom:1px solid #e0e7f0;padding:6px 0}',
    '.meta strong{display:block;color:#173c66}',
    '.summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:18px 0}',
    '.metric{border:1px solid #dce5f0;border-radius:8px;padding:11px}',
    '.metric span{display:block;font-size:10px;color:#6c7c91}',
    '.metric strong{display:block;font-size:17px;color:#173c66;white-space:nowrap}',
    '.bill{border:1px solid #dfe7f0;border-radius:10px;padding:16px 18px;margin:18px 0;break-inside:avoid-page}',
    '.section-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}',
    '.status{text-transform:capitalize;color:#2c684f;font-weight:700}',
    '.detail{display:flex;justify-content:space-between;gap:24px;border-bottom:1px solid #e9eef5;padding:5px 0}',
    '.detail span{color:#64758d}.detail strong{text-align:right;overflow-wrap:anywhere}',
    '.settlement{border:1px solid #e4ebf3;border-radius:7px;padding:9px 12px;margin:8px 0;break-inside:avoid-page}',
    '.muted{color:#75859a}.footer{border-top:1px solid #dce5f0;margin-top:25px;padding-top:10px;font-size:10px;color:#708199}',
    '.actions{margin:12px 0;text-align:right}.actions button{border:0;border-radius:7px;background:#173c66;color:white;padding:10px 18px;cursor:pointer}',
    '@media print{.page{padding:0}.actions{display:none}.bill{break-inside:auto}.settlement{break-inside:avoid-page}}',
    '</style></head><body><div class="page">',
    '<div class="actions"><button onclick="window.print()">Print / Save PDF</button></div>',
    '<header class="brand"><div class="brand-name">', communityName, '</div>',
    '<div class="sub">Monthly Account Statement &middot; ', period, '</div></header>',
    '<h1>Monthly Statement</h1>',
    '<section class="meta">',
    '<div><span class="sub">Community</span><strong>', communityName, '</strong></div>',
    '<div><span class="sub">Resident</span><strong>', residentName, '</strong></div>',
    '<div><span class="sub">Unit</span><strong>', unit, '</strong></div>',
    '<div><span class="sub">Billing period</span><strong>', period, '</strong></div>',
    '</section><section class="summary">',
    '<div class="metric"><span>Total billed</span><strong>', money(summary.billedMinor), '</strong></div>',
    '<div class="metric"><span>Payments applied</span><strong>', money(summary.paidAllocationMinor), '</strong></div>',
    '<div class="metric"><span>Outstanding</span><strong>', money(summary.outstandingMinor), '</strong></div>',
    '<div class="metric"><span>Credit applied</span><strong>', money(summary.creditAppliedMinor), '</strong></div>',
    '<div class="metric"><span>Available account credit</span><strong>', money(summary.availableCreditMinor), '</strong></div>',
    '<div class="metric"><span>Bill counts (paid / pending / partial / overdue)</span><strong>',
      [summary.statusCounts.paid, summary.statusCounts.pending, summary.statusCounts.partially_paid, summary.statusCounts.overdue].join(' / '),
      '</strong></div>',
    '</section>',
    `<p>${escapeHtml(facilityActivityText(statement.facilityRefundActivity))}</p>`,
    ...statementFacilityRefunds(statement).map(r=>`<p>Exceptional refund: INR ${(Number(r.amountMinor)/100).toFixed(2)} · ${escapeHtml(String(r.payoutMethod))} · Bill ${escapeHtml(String(r.billId))}</p>`),
    billMarkup || '<p class="muted">No bills for the selected billing period.</p>',
    '<footer class="footer">Generated from verified Hominode billing records. Values are shown in INR. ',
    'Available account credit is a current account balance, not a payment received during this period.',
    '<div class="powered"><span>Powered by</span><img src="/images/hominode-report-logo.png" alt="Hominode"><strong>HOMINODE</strong></div></footer>',
    '</div></body></html>',
  ].join('');
}

/** Opens a print-ready document. In Chrome choose Destination: Save as PDF. */
export function downloadResidentStatementPdf(statement: ResidentBillingStatement, session: Session): boolean {
  const markup = buildResidentStatementPrintHtml(statement, session);
  const popup = window.open('', '_blank', 'width=940,height=850');
  if (!popup) return false;
  popup.addEventListener('load', () => {
    popup.focus();
    // Keep a visible manual Print / Save PDF button for browser environments
    // that suppress an automatic print dialog.
    popup.setTimeout(() => popup.print(), 350);
  }, { once: true });
  popup.document.open();
  popup.document.write(markup);
  popup.document.close();
  return true;
}
