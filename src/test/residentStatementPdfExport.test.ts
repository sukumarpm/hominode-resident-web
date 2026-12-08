import { describe, expect, it, vi } from 'vitest';
import { makeSession } from './fixtures';
import type { ResidentBillingStatement } from '../residentBillingStatement';
import { buildResidentStatementPrintHtml, downloadResidentStatementPdf } from '../residentStatementPdfExport';

function statement(): ResidentBillingStatement {
  return {
    success: true,
    schemaVersion: 1,
    communityId: 'community-1',
    residentId: 'resident-1',
    billingPeriod: '2026-10',
    generatedAtMs: 1790000000000,
    summary: {
      billsCount: 1,
      billedMinor: 190000,
      paidAllocationMinor: 190000,
      creditAppliedMinor: 0,
      outstandingMinor: 0,
      availableCreditMinor: 0,
      statusCounts: { paid: 1, pending: 0, partially_paid: 0, overdue: 0 },
    },
    bills: [{
      sourceVersion: 'billing_v2',
      billId: 'bill-1',
      billingPeriod: '2026-10',
      amountMinor: 190000,
      paidAllocationMinor: 190000,
      creditAppliedMinor: 0,
      outstandingMinor: 0,
      status: 'paid',
      dueDateKey: '2026-10-31',
      chargeLines: [{
        lineId: 'maintenance', code: 'maintenance', label: 'Maintenance', amountMinor: 190000,
      }],
      settlements: [{
        transactionId: 'tx-1',
        method: 'upi',
        reference: 'UPI-REF-123',
        receivedAt: 1792368000000,
        netAppliedMinor: 190000,
      }],
    }],
  };
}

describe('resident web printable monthly statement', () => {
  it('prints verified source amounts, period, resident, logo and allocations', () => {
    const html = buildResidentStatementPrintHtml(statement(), makeSession('resident'));
    expect(html).toContain('October 2026');
    expect(html).toContain('Test Resident');
    expect(html).toContain('Tower A · 1203');
    expect(html).toContain('Green Valley');
    expect(html).toContain('hominode-report-logo.png');
    expect(html).toContain('₹1,900.00');
    expect(html).toContain('₹0.00');
    expect(html).toContain('Maintenance');
    expect(html).toContain('UPI-REF-123');
    expect(html).toContain('Print / Save PDF');
    expect(html).toContain('break-inside:avoid-page');
  });

  it('does not invent missing payment references', () => {
    const value = statement();
    value.bills[0].settlements[0].reference = null;
    const html = buildResidentStatementPrintHtml(value, makeSession('resident'));
    expect(html).not.toContain('UPI-REF-123');
    expect(html).not.toContain('<span>Reference</span>');
  });

  it('escapes untrusted free-text fields before adding them to printable HTML', () => {
    const value = statement();
    const session = makeSession('resident');
    session.profile.name = '<img src=x onerror=alert(1)>';
    value.bills[0].chargeLines[0].label = '<script>alert(1)</script>';
    const html = buildResidentStatementPrintHtml(value, session);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
  });

  it('refuses a foreign resident, community or billing period before opening a window', () => {
    const session = makeSession('resident');
    const value = statement();
    value.residentId = 'other';
    expect(() => buildResidentStatementPrintHtml(value, session)).toThrow(/do not match/);
    value.residentId = session.uid;
    value.communityId = 'other';
    expect(() => buildResidentStatementPrintHtml(value, session)).toThrow(/do not match/);
    value.communityId = session.community!.id;
    value.billingPeriod = '2026-13';
    expect(() => buildResidentStatementPrintHtml(value, session)).toThrow(/do not match/);
  });

  it('produces printable empty statements without manufacturing any bills', () => {
    const value = statement();
    value.bills = [];
    value.summary = {
      ...value.summary,
      billsCount: 0,
      billedMinor: 0,
      paidAllocationMinor: 0,
      outstandingMinor: 0,
      statusCounts: { paid: 0, pending: 0, partially_paid: 0, overdue: 0 },
    };
    const html = buildResidentStatementPrintHtml(value, makeSession('resident'));
    expect(html).toContain('No bills for the selected billing period.');
    expect(html).not.toContain('UPI-REF-123');
  });

  it('handles a blocked popup without falsely reporting a successful download', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    try {
      expect(downloadResidentStatementPdf(statement(), makeSession('resident'))).toBe(false);
    } finally {
      open.mockRestore();
    }
  });
});

it('exports gross, refunds and net without reducing original paid allocations twice',()=>{
 const value=statement();const refund={id:'r',billId:'bill-1',amountMinor:5000,payoutMethod:'cash',payoutAtMs:1792368000000};value.facilityRefundActivity={grossReceivedMinor:190000,facilityRefundsMinor:5000,netCollectionsMinor:185000,refunds:[refund]};value.bills[0].facilityRefunds=[refund];
 const output=buildResidentStatementPrintHtml(value,makeSession('resident'));expect(output).toContain('Gross collections: INR 1900.00');expect(output).toContain('Exceptional refunds: INR 50.00');expect(output).toContain('Net collections: INR 1850.00');expect(output.match(/Exceptional refund(?: INR|: INR)/g)).toHaveLength(1);expect(value.bills[0].paidAllocationMinor).toBe(190000);expect(value.bills[0].outstandingMinor).toBe(0);
});
