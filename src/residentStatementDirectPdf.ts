import {facilityActivityText,statementFacilityRefunds} from './facilityBooking';
import type { TDocumentDefinitions, Content } from 'pdfmake/interfaces';
import { formatInrMinorUnits, type Session } from './models';
import type { ResidentBillingStatement } from './residentBillingStatement';

export function assertStatementPdfScope(statement: ResidentBillingStatement, session: Session): void {
  if (session.role !== 'resident' || session.profile.role !== 'resident' ||
    !session.community || session.uid !== statement.residentId ||
    session.community.id !== statement.communityId ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(statement.billingPeriod) ||
    !statement.success || statement.schemaVersion !== 1) {
    throw new Error('Statement does not belong to the signed-in resident.');
  }
}

function monthName(period: string): string {
  const [year, month] = period.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, 1)));
}

function dateFromMs(ms: number): string {
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(ms));
}

function field(label: string, value: string): Content {
  return {
    columns: [
      { text: label, color: '#65758c', width: '*' },
      { text: value, bold: true, color: '#213b5c', alignment: 'right', width: 'auto' },
    ],
    margin: [0, 4, 0, 4],
  };
}

function money(value: number): string {
  return formatInrMinorUnits(value);
}

/** Builds the PDF from the same already-validated server statement shown on screen. */
export function buildResidentStatementPdfDefinition(
  statement: ResidentBillingStatement,
  session: Session,
  logoDataUrl?: string,
): TDocumentDefinitions {
  assertStatementPdfScope(statement, session);

  const period = monthName(statement.billingPeriod);
  const communityName = session.community!.name || 'Community';
  const summary = statement.summary;
  const content: Content[] = [
    { text: communityName, fontSize: 20, bold: true, color: '#173c66', margin: [0, 0, 0, 3] },
    { text: 'Monthly Account Statement · ' + period, fontSize: 10, color: '#687c96', margin: [0, 0, 0, 16] },
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 506, y2: 0, lineWidth: 2, lineColor: '#173c66' }] },
    { text: 'Monthly Statement', fontSize: 17, bold: true, color: '#173c66', margin: [0, 15, 0, 10] },
    { columns: [
      { stack: [{ text: 'Community', color: '#697c94', fontSize: 9 }, { text: communityName, bold: true, color: '#173c66' }] },
      { stack: [{ text: 'Resident', color: '#697c94', fontSize: 9 }, { text: session.profile.name || 'Resident', bold: true, color: '#173c66' }] },
    ], columnGap: 16, margin: [0, 0, 0, 12] },
    { columns: [
      { stack: [{ text: 'Unit', color: '#697c94', fontSize: 9 }, { text: session.profile.flatLabel || session.profile.flatId || 'Not recorded', bold: true, color: '#173c66' }] },
      { stack: [{ text: 'Billing period', color: '#697c94', fontSize: 9 }, { text: period, bold: true, color: '#173c66' }] },
    ], columnGap: 16, margin: [0, 0, 0, 15] },
    { table: {
      widths: ['*', '*', '*'],
      body: [
        ['Total billed', 'Payments applied', 'Outstanding'].map(text => ({ text, color: '#697c94', fontSize: 9 })),
        [money(summary.billedMinor), money(summary.paidAllocationMinor), money(summary.outstandingMinor)]
          .map(text => ({ text, bold: true, fontSize: 15, color: '#173c66' })),
        ['Credit applied', 'Available account credit', 'Paid / Pending / Partial / Overdue']
          .map(text => ({ text, color: '#697c94', fontSize: 9 })),
        [money(summary.creditAppliedMinor), money(summary.availableCreditMinor),
          [summary.statusCounts.paid, summary.statusCounts.pending, summary.statusCounts.partially_paid,
            summary.statusCounts.overdue].join(' / ')]
          .map(text => ({ text, bold: true, color: '#173c66', fontSize: 12 })),
      ],
    }, layout: 'lightHorizontalLines', margin: [0, 0, 0, 20] },
  ];

  content.push({text:facilityActivityText(statement.facilityRefundActivity)});
  for(const r of statementFacilityRefunds(statement)) content.push({text:`Exceptional refund INR ${(Number(r.amountMinor)/100).toFixed(2)} · ${r.payoutMethod} · Bill ${r.billId} · ${new Date(Number(r.payoutAtMs)).toISOString()}`});
  if (statement.bills.length === 0) {
    content.push({ text: 'No bills for the selected billing period.', color: '#697c94' });
  }

  for (const bill of statement.bills) {
    content.push({
      stack: [
        { columns: [
          { text: monthName(bill.billingPeriod), bold: true, fontSize: 13, color: '#173c66' },
          { text: bill.status.replaceAll('_', ' ').toUpperCase(), bold: true, alignment: 'right', color: '#287454', fontSize: 10 },
        ], margin: [0, 0, 0, 8] },
        field('Due date', bill.dueDateKey),
        field('Total billed', money(bill.amountMinor)),
        field('Payment allocations', money(bill.paidAllocationMinor)),
        field('Credit applied', money(bill.creditAppliedMinor)),
        field('Outstanding', money(bill.outstandingMinor)),
        { text: 'Charge breakdown', bold: true, color: '#254465', margin: [0, 13, 0, 4] },
        ...bill.chargeLines.map(line => field(line.label, money(line.amountMinor))),
        { text: 'Settlements', bold: true, color: '#254465', margin: [0, 13, 0, 4] },
        ...(bill.settlements.length
          ? bill.settlements.flatMap(settlement => [
            field('Payment method', settlement.method.replaceAll('_', ' ').toUpperCase()),
            field('Amount allocated', money(settlement.netAppliedMinor)),
            field('Received', dateFromMs(settlement.receivedAt)),
            ...(settlement.reference ? [field('Reference', settlement.reference)] : []),
          ])
          : [{ text: 'No payments applied to this bill yet.', color: '#697c94' } as Content]),
      ],
      margin: [0, 0, 0, 15],
    });
  }

  const poweredBy: Content[] = [
    { text: 'Powered by', color: '#697c94', fontSize: 8, margin: [0, 4, 5, 0] },
    ...(logoDataUrl ? [{ image: logoDataUrl, width: 20, height: 20 } as Content] : []),
    { text: 'HOMINODE', bold: true, color: '#173c66', fontSize: 9, margin: [5, 4, 0, 0] },
  ];
  content.push(
    { text: 'Generated from verified billing records. Values are shown in INR. Available account credit is a current account balance, not a payment received during the selected period.',
      color: '#697c94', fontSize: 8, margin: [0, 15, 0, 5] },
    { columns: [{ width: '*', text: '' }, ...poweredBy], columnGap: 3, margin: [0, 8, 0, 0] },
  );
  return {
    pageSize: 'A4',
    pageMargins: [42, 42, 42, 42],
    info: { title: communityName + ' - Monthly Statement - ' + period, author: communityName, subject: 'Resident monthly billing statement' },
    content,
    defaultStyle: { font: 'Roboto', fontSize: 10, color: '#233553' },
  };
}

async function loadLogoAsDataUrl(): Promise<string | undefined> {
  try {
    const response = await fetch('/images/hominode-report-logo.png', { credentials: 'same-origin' });
    if (!response.ok) return undefined;
    const blob = await response.blob();
    if (blob.type && !blob.type.startsWith('image/')) return undefined;
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export type PdfBlobGenerator = (definition: TDocumentDefinitions) => Promise<Blob>;

async function generatePdfBlob(definition: TDocumentDefinitions): Promise<Blob> {
  const pdfMakeModule = await import('pdfmake/build/pdfmake');
  const fontsModule = await import('pdfmake/build/vfs_fonts');
  const pdfMake = pdfMakeModule.default;
  // pdfmake 0.2 provides the Roboto VFS as a plain exported map.
  pdfMake.vfs = (fontsModule as unknown as { pdfMake?: { vfs: Record<string, string> }; default?: Record<string, string> }).pdfMake?.vfs
    ?? fontsModule.default
    ?? (fontsModule as unknown as Record<string, string>);
  return await new Promise<Blob>((resolve, reject) => {
    try {
      pdfMake.createPdf(definition).getBlob(resolve);
    } catch (error) {
      reject(error);
    }
  });
}

export function statementPdfFileName(statement: ResidentBillingStatement): string {
  return 'monthly-statement-' + statement.billingPeriod + '.pdf';
}

/** Produces an actual PDF blob and downloads it in the current tab without opening a print page. */
export async function downloadResidentStatementDirectPdf(
  statement: ResidentBillingStatement,
  session: Session,
  options: { generate?: PdfBlobGenerator; loadLogo?: () => Promise<string | undefined>; save?: (blob: Blob, filename: string) => void } = {},
): Promise<void> {
  assertStatementPdfScope(statement, session);
  const logoDataUrl = await (options.loadLogo ?? loadLogoAsDataUrl)();
  const definition = buildResidentStatementPdfDefinition(statement, session, logoDataUrl);
  const blob = await (options.generate ?? generatePdfBlob)(definition);
  if (!blob || blob.size === 0) throw new Error('PDF was not generated.');
  const filename = statementPdfFileName(statement);
  if (options.save) {
    options.save(blob, filename);
    return;
  }
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    try { anchor.click(); } finally { anchor.remove(); }
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
