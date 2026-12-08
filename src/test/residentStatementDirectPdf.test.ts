import { describe, expect, it, vi } from 'vitest';
import { makeSession } from './fixtures';
import type { ResidentBillingStatement } from '../residentBillingStatement';
import {
  assertStatementPdfScope, buildResidentStatementPdfDefinition,
  downloadResidentStatementDirectPdf, statementPdfFileName,
} from '../residentStatementDirectPdf';

function statement(): ResidentBillingStatement {
  return {
    success: true, schemaVersion: 1, communityId: 'community-1', residentId: 'resident-1',
    billingPeriod: '2026-10', generatedAtMs: 1790000000000,
    summary: {
      billsCount: 1, billedMinor: 190000, paidAllocationMinor: 190000,
      creditAppliedMinor: 0, outstandingMinor: 0, availableCreditMinor: 0,
      statusCounts: { paid: 1, pending: 0, partially_paid: 0, overdue: 0 },
    },
    bills: [{
      sourceVersion: 'billing_v2', billId: 'bill-1', billingPeriod: '2026-10',
      amountMinor: 190000, paidAllocationMinor: 190000, creditAppliedMinor: 0,
      outstandingMinor: 0, status: 'paid', dueDateKey: '2026-10-31',
      chargeLines: [{ lineId: 'maintenance', code: 'maintenance', label: 'Maintenance', amountMinor: 190000 }],
      settlements: [{ transactionId: 'tx-1', method: 'upi', reference: 'UPI-REF-123',
        receivedAt: 1792368000000, netAppliedMinor: 190000 }],
    }],
  };
}

describe('Resident Web direct statement PDF', () => {
  it('uses community-first branding, actual statement amounts and powered-by footer', () => {
    const definition = buildResidentStatementPdfDefinition(statement(), makeSession('resident'));
    const value = JSON.stringify(definition);
    expect(value).toContain('Green Valley');
    expect(value).toContain('Test Resident');
    expect(value).toContain('Tower A');
    expect(value).toContain('Monthly Account Statement');
    expect(value).toContain('October 2026');
    expect(value).toContain('₹1,900.00');
    expect(value).toContain('UPI-REF-123');
    expect(value).toContain('Powered by');
    expect(value).toContain('HOMINODE');
    expect(definition.pageSize).toBe('A4');
    expect(statementPdfFileName(statement())).toBe('monthly-statement-2026-10.pdf');
  });

  it('does not invent absent payment reference or empty-period bills', () => {
    const value = statement();
    value.bills[0].settlements[0].reference = null;
    expect(JSON.stringify(buildResidentStatementPdfDefinition(value, makeSession('resident')))).not.toContain('UPI-REF-123');
    value.bills = [];
    value.summary = { ...value.summary, billsCount: 0, billedMinor: 0, paidAllocationMinor: 0, outstandingMinor: 0,
      statusCounts: { paid: 0, pending: 0, partially_paid: 0, overdue: 0 } };
    expect(JSON.stringify(buildResidentStatementPdfDefinition(value, makeSession('resident'))))
      .toContain('No bills for the selected billing period.');
  });

  it('rejects cross-resident, cross-community and admin-scoped exports', () => {
    const value = statement();
    const session = makeSession('resident');
    value.residentId = 'foreign-resident';
    expect(() => assertStatementPdfScope(value, session)).toThrow();
    value.residentId = session.uid;
    value.communityId = 'different-community';
    expect(() => assertStatementPdfScope(value, session)).toThrow();
    value.communityId = session.community!.id;
    expect(() => assertStatementPdfScope(value, makeSession('admin'))).toThrow();
  });

  it('generates and saves one PDF with no new print tab', async () => {
    const generate = vi.fn(async () => new Blob(['%PDF-test'], { type: 'application/pdf' }));
    const save = vi.fn();
    const open = vi.spyOn(window, 'open');
    const print = vi.spyOn(window, 'print');
    await downloadResidentStatementDirectPdf(statement(), makeSession('resident'), {
      generate, loadLogo: async () => undefined, save,
    });
    expect(generate).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0][1]).toBe('monthly-statement-2026-10.pdf');
    expect(open).not.toHaveBeenCalled();
    expect(print).not.toHaveBeenCalled();
    open.mockRestore();
    print.mockRestore();
  });

  it('does not save an empty or failed PDF', async () => {
    const save = vi.fn();
    await expect(downloadResidentStatementDirectPdf(statement(), makeSession('resident'), {
      generate: async () => new Blob([]), loadLogo: async () => undefined, save,
    })).rejects.toThrow();
    expect(save).not.toHaveBeenCalled();
  });
});

it('exports gross, refunds and net without reducing original paid allocations twice',()=>{
 const value=statement();const refund={id:'r',billId:'bill-1',amountMinor:5000,payoutMethod:'cash',payoutAtMs:1792368000000};value.facilityRefundActivity={grossReceivedMinor:190000,facilityRefundsMinor:5000,netCollectionsMinor:185000,refunds:[refund]};value.bills[0].facilityRefunds=[refund];
 const output=JSON.stringify(buildResidentStatementPdfDefinition(value,makeSession('resident')));expect(output).toContain('Gross collections: INR 1900.00');expect(output).toContain('Exceptional refunds: INR 50.00');expect(output).toContain('Net collections: INR 1850.00');expect(output.match(/Exceptional refund(?: INR|: INR)/g)).toHaveLength(1);expect(value.bills[0].paidAllocationMinor).toBe(190000);expect(value.bills[0].outstandingMinor).toBe(0);
});
