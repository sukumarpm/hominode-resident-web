import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { FacilityPayment } from '../FacilityPayment';
import { makeSession } from './fixtures';
const m = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('../firebase', () => ({ call: m.call }));
vi.mock('../actions', () => ({ currentAuthority: async (s: unknown) => s }));
vi.mock('../vehiclePhoto', () => ({ uploadVehiclePhoto: vi.fn() }));
it('uses trusted booking UPI details, launch/QR fallback and booking-scoped reporting', async () => {
  m.call.mockImplementation(async (name) =>
    name === 'prepareFacilityPayment'
      ? {
          amountMinor: 25000,
          vpa: 'community@upi',
          payeeName: 'Community',
          paymentReference: 'F-STABLE',
          paymentUri: 'upi://pay?pa=community%40upi&am=250.00&tr=F-STABLE',
        }
      : { paymentStatus: 'payment_reported' },
  );
  const reported = vi.fn();
  render(
    <FacilityPayment session={makeSession()} bookingId="booking" canPay onReported={reported} />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Pay' }));
  const launch = await screen.findByRole('link', { name: 'Open UPI app' });
  expect(launch).toHaveAttribute('href', expect.stringContaining('tr=F-STABLE'));
  expect(screen.getByText(/Payable: INR 250.00/)).toBeVisible();
  expect(m.call).toHaveBeenCalledWith('prepareFacilityPayment', { bookingId: 'booking' });
  fireEvent.change(screen.getByLabelText('Transaction reference / cash voucher'), {
    target: { value: 'UTR-123' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Report completed payment' }));
  await waitFor(() =>
    expect(m.call).toHaveBeenCalledWith('reportFacilityPayment', {
      bookingId: 'booking',
      transactionReference: 'UTR-123',paymentMethod:'upi',
    }),
  );
  expect(reported).toHaveBeenCalledOnce();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
it('late money can be reported without a Pay action and failures preserve reporting form', async () => {
  m.call.mockRejectedValueOnce(Error('Reference required'));
  render(
    <FacilityPayment
      session={makeSession()}
      bookingId="booking"
      canPay={false}
      onReported={vi.fn()}
    />,
  );
  expect(screen.queryByRole('button', { name: 'Pay' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'I Have Paid — Report payment' }));
  fireEvent.change(screen.getByLabelText('Transaction reference / cash voucher'), {
    target: { value: 'UTR-123' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Report completed payment' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Reference required');
  expect(screen.getByRole('dialog')).toBeVisible();
});
