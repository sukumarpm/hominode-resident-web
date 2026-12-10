import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ResidentFacilityBooking } from '../ResidentFacilityBooking';
import { facilityPriceMinor, bookingIsUpcoming, facilityRefundActivity } from '../facilityBooking';
import { makeSession } from './fixtures';
import { facilityPaymentStatus, facilityReservationExpired, facilityBookingStatus } from '../facilityPresentation';
const m = vi.hoisted(() => ({ call: vi.fn(), get: vi.fn(), rows: vi.fn() }));
vi.mock('../firebase', () => ({ call: m.call, firebase: () => ({ db: {} }) }));
vi.mock('../actions', () => ({ currentAuthority: async (s: unknown) => s }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, c: string, id: string) => ({ c, id }),
  collection: () => ({}),
  query: () => ({}),
  where: () => ({}),
  getDocFromServer: m.get,
  getDocsFromServer: m.rows,
}));
const facility = {
  communityId: 'community-1',
  isFree: false,
  pricePerDay: 250,
  name: 'Swimming Pool',
  timeSlots: ['10:00 AM - 11:00 AM', '11:00 AM - 12:00 PM', '12:00 PM - 1:00 PM'],
};
const booking = {
  userId: 'resident-1',
  communityId: 'community-1',
  amenityId: 'pool',
  bookingTimeZone: 'Asia/Manila',
  bookingDateKey: '2030-01-15',
  timeSlot: '10:00 AM - 11:00 AM',
  numberOfPeople: 4,
  bookingType: 'daily',
  status: 'confirmed',
  paymentStatus: 'paid',
  amountMinor: 25000,
  bookingStartAt: { toMillis: () => Date.now() + 7200000 },
  reservationExpiresAt: { toMillis: () => Date.now() + 3600000 },
};
beforeEach(() => {
  vi.clearAllMocks();
  m.get.mockImplementation(async (ref) => ({
    exists: () => true,
    data: () =>
      ref.c === 'bookings'
        ? booking
        : ref.c === 'amenities'
          ? facility
          : { directUpi: { enabled: true, vpa: 'community@upi', payeeName: 'Community' } },
  }));
  m.rows.mockResolvedValue({ docs: [] });
  m.call.mockImplementation(async (name) =>
    name === 'getAmenityAvailability'
      ? {
          dates: {
            '2030-01-15': {
              slots: {
                '10:00 AM - 11:00 AM': { available: true },
                '11:00 AM - 12:00 PM': { available: true },
                '12:00 PM - 1:00 PM': { available: false },
              },
            },
          },
        }
      : {
          bookingId: 'new',
          status: 'pending',
          paymentStatus: 'awaiting_payment',
          amountMinor: 25000,
          reservationExpiresAtMs: Date.now() + 3600000,
        },
  );
});
it('prices free and paid daily/package bookings and checks community-local eligibility', () => {
  expect(facilityPriceMinor({ ...facility, isFree: true }, makeSession())).toBe(0);
  expect(facilityPriceMinor(facility, makeSession())).toBe(25000);
  expect(
    facilityPriceMinor(
      { ...facility, subscriptionPackages: { Weekly: 500 } },
      makeSession(),
      'weekly',
    ),
  ).toBe(50000);
  expect(
    bookingIsUpcoming(
      { bookingDateKey: '2030-01-15', timeSlot: '10:00 AM - 11:00 AM' },
      'Asia/Manila',
      Date.parse('2030-01-15T00:00:00Z'),
    ),
  ).toBe(true);
  expect(
    bookingIsUpcoming(
      { bookingDateKey: '2030-01-15', timeSlot: '10:00 AM - 11:00 AM' },
      'Asia/Manila',
      Date.parse('2030-01-15T02:00:00Z'),
    ),
  ).toBe(false);
  expect(
    facilityRefundActivity({
      grossReceivedMinor: 0,
      facilityRefundsMinor: 5000,
      netCollectionsMinor: -5000,
      refunds: [{ id: 'r', billId: 'b', amountMinor: 5000, payoutMethod: 'cash', payoutAtMs: 1 }],
    })?.netCollectionsMinor,
  ).toBe(-5000);
});
it('reviews payable amount, payment instructions and policy before reserving a paid facility', async () => {
  render(<ResidentFacilityBooking session={makeSession()} facilityId="pool" data={facility} />);
  fireEvent.click(screen.getByRole('button', { name: 'Book facility' }));
  await screen.findByLabelText('Booking date (community time)');
  expect(screen.getByText(/Community Direct UPI/)).toHaveTextContent('community@upi');
  expect(screen.getByText(/Payments are non-refundable/)).toBeVisible();
  fireEvent.change(screen.getByLabelText('Booking date (community time)'), {
    target: { value: '2030-01-15' },
  });
  fireEvent.change(screen.getByLabelText('Time slot'), {
    target: { value: '10:00 AM - 11:00 AM' },
  });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
  await waitFor(() =>
    expect(m.call).toHaveBeenCalledWith(
      'createAmenityBooking',
      expect.objectContaining({ amenityId: 'pool', timezoneOffsetMinutes: 0, numberOfPeople: 1 }),
    ),
  );
  expect(
    await screen.findByText(/Reservation awaiting Community Admin verification/),
  ).toBeVisible();
});
it('verified payment overrides historical report status without displaying internal receipt IDs', async () => {
  const paid = {
    ...booking,
    paymentMethod: 'upi',
    facilityTransactionId: 'payment_v2_internal_test_id',
    paymentReport: { status: 'reported', transactionReference: 'bank-reference' },
  };
  m.get.mockResolvedValue({ exists: () => true, data: () => paid });
  render(<ResidentFacilityBooking session={makeSession()} bookingId="b" data={paid} />);
  expect(await screen.findByText(/Payment: Payment verified/)).toBeVisible();
  expect(screen.getByText('Payment method: UPI')).toBeVisible();
  expect(screen.getByText('Reported transaction reference: bank-reference')).toBeVisible();
  expect(screen.queryByText(/awaiting verification/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/payment_v2_internal_test_id/)).not.toBeInTheDocument();
  await waitFor(() => expect(m.rows).toHaveBeenCalled());
});
it('cancels and reschedules through trusted callables without changing financial identity', async () => {
  render(<ResidentFacilityBooking session={makeSession()} bookingId="b" data={booking} />);
  await waitFor(() => expect(m.get).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
  fireEvent.change(screen.getByLabelText('Cancellation reason'), {
    target: { value: 'Unable to attend' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
  await waitFor(() =>
    expect(m.call).toHaveBeenCalledWith('cancelAmenityBooking', {
      bookingId: 'b',
      reason: 'Unable to attend',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
  await screen.findByLabelText('Booking date (community time)');
  fireEvent.change(screen.getByLabelText('Booking date (community time)'), {
    target: { value: '2030-01-15' },
  });
  const target = await screen.findByRole('button', { name: /11:00 AM - 12:00 PM Available/ });
  expect(
    screen.getByRole('button', { name: /10:00 AM - 11:00 AM Current reservation/ }),
  ).toBeDisabled();
  expect(screen.getByRole('button', { name: /12:00 PM - 1:00 PM Unavailable/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Confirm Rescheduling' })).toBeDisabled();
  fireEvent.click(target);
  expect(m.call).not.toHaveBeenCalledWith('rescheduleAmenityBooking', expect.anything());
  expect(screen.getByText(/Proposed: 15\/01\/2030/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm Rescheduling' }));
  await waitFor(() =>
    expect(m.call).toHaveBeenCalledWith(
      'rescheduleAmenityBooking',
      expect.objectContaining({ bookingId: 'b', timeSlot: '11:00 AM - 12:00 PM' }),
    ),
  );
});
it('expired reservations disable changes', async () => {
  const expired = {
    ...booking,
    paymentStatus: 'awaiting_payment',
    reservationExpiresAt: { toMillis: () => Date.now() - 1 },
  };
  m.get.mockResolvedValue({ exists: () => true, data: () => expired });
  render(<ResidentFacilityBooking session={makeSession()} bookingId="b" data={expired} />);
  await waitFor(() => expect(m.get).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: 'Reschedule' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument();
});

it('unavailable slots and trusted callable failures are surfaced without losing the form', async () => {
  render(<ResidentFacilityBooking session={makeSession()} facilityId="pool" data={facility} />);
  fireEvent.click(screen.getByRole('button', { name: 'Book facility' }));
  await screen.findByLabelText('Booking date (community time)');
  fireEvent.change(screen.getByLabelText('Booking date (community time)'), {
    target: { value: '2030-01-15' },
  });
  fireEvent.change(screen.getByLabelText('Time slot'), {
    target: { value: '10:00 AM - 11:00 AM' },
  });
  fireEvent.click(screen.getByRole('checkbox'));
  m.call.mockResolvedValueOnce({ dates: {} });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
  expect(await screen.findByText(/Selected slot is unavailable/)).toBeVisible();
  expect(m.call).not.toHaveBeenCalledWith('createAmenityBooking', expect.anything());
  m.call.mockRejectedValueOnce(Error('Reservation expired.'));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
  expect(await screen.findByText('Reservation expired.')).toBeVisible();
  expect(screen.getByLabelText('Booking date (community time)')).toHaveValue('2030-01-15');
});
it('free bookings require no payment policy acknowledgement', async () => {
  m.get.mockResolvedValue({ exists: () => true, data: () => ({ ...facility, isFree: true }) });
  m.call.mockImplementation(async (name) =>
    name === 'getAmenityAvailability'
      ? {
          dates: {
            '2030-01-15': {
              slots: {
                '10:00 AM - 11:00 AM': { available: true },
                '11:00 AM - 12:00 PM': { available: true },
                '12:00 PM - 1:00 PM': { available: false },
              },
            },
          },
        }
      : { status: 'confirmed', paymentStatus: 'not_required' },
  );
  render(
    <ResidentFacilityBooking
      session={makeSession()}
      facilityId="pool"
      data={{ ...facility, isFree: true }}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Book facility' }));
  await screen.findByLabelText('Booking date (community time)');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Booking date (community time)'), {
    target: { value: '2030-01-15' },
  });
  fireEvent.change(screen.getByLabelText('Time slot'), {
    target: { value: '10:00 AM - 11:00 AM' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
  expect(await screen.findByText('Free booking confirmed.')).toBeVisible();
});

it('requested cancellation takes precedence in display without altering the payment', async () => {
  const requested = { ...booking, cancellationStatus: 'requested' };
  m.get.mockResolvedValue({ exists: () => true, data: () => requested });
  expect(facilityBookingStatus(requested)).toBe('cancellation_requested');
  expect(facilityBookingStatus({ ...requested, status: 'cancelled' })).toBe('cancelled');
  render(<ResidentFacilityBooking session={makeSession()} bookingId="b" data={requested} />);
  expect(await screen.findByText(/Booking: Cancellation requested/)).toHaveTextContent('Payment: Payment verified');
  expect(screen.getByText('Awaiting Community Admin confirmation.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reschedule' })).not.toBeInTheDocument();
});
it('cancellation requires confirmation and reports success to close and refresh the parent', async () => {
  const completed = vi.fn(),
    updated = vi.fn();
  render(
    <ResidentFacilityBooking
      session={makeSession()}
      bookingId="b"
      data={booking}
      onUpdated={updated}
      onCompleted={completed}
    />,
  );
  await waitFor(() => expect(updated).toHaveBeenCalledWith(booking));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
  expect(m.call).not.toHaveBeenCalledWith('cancelAmenityBooking', expect.anything());
  expect(screen.getByText(/Cancel this booking.*non-refundable/)).toBeVisible();
  fireEvent.change(screen.getByLabelText('Cancellation reason'), {
    target: { value: '   ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
  expect(await screen.findByText('Please enter a cancellation reason.')).toBeVisible();
  expect(m.call).not.toHaveBeenCalledWith('cancelAmenityBooking', expect.anything());
  fireEvent.change(screen.getByLabelText('Cancellation reason'), {
    target: { value: 'Unable to attend' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
  await waitFor(() =>
    expect(completed).toHaveBeenCalledWith('Cancellation request sent to Community Admin.'),
  );
});
it('reschedule failures keep the original reservation and prevent duplicate submissions', async () => {
  let reject!: (e: Error) => void;
  const pending = new Promise((_, r) => {
    reject = r;
  });
  const completed = vi.fn();
  render(
    <ResidentFacilityBooking
      session={makeSession()}
      bookingId="b"
      data={booking}
      onCompleted={completed}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
  const target = await screen.findByRole('button', { name: /11:00 AM - 12:00 PM Available/ });
  fireEvent.click(target);
  m.call.mockImplementationOnce(() => pending);
  const confirm = screen.getByRole('button', { name: 'Confirm Rescheduling' });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() =>
    expect(m.call.mock.calls.filter((c) => c[0] === 'rescheduleAmenityBooking')).toHaveLength(1),
  );
  reject(Error('Not enough capacity'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Not enough capacity');
  expect(completed).not.toHaveBeenCalled();
  expect(screen.getByText(/Current: 15\/01\/2030/)).toBeVisible();
});
it('failed availability is not shown as occupied and retry restores verified slots', async () => {
  m.call.mockRejectedValueOnce(Error('UNAVAILABLE'));
  render(<ResidentFacilityBooking session={makeSession()} bookingId="b" data={booking} />);
  fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to check slot availability');
  expect(screen.getByRole('button', { name: /11:00 AM - 12:00 PM Not verified/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Confirm Rescheduling' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh availability' }));
  expect(await screen.findByRole('button', { name: /11:00 AM - 12:00 PM Available/ })).toBeEnabled();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(m.call).not.toHaveBeenCalledWith('rescheduleAmenityBooking', expect.anything());
});
it('a stale availability response cannot replace the latest date', async () => {
  let oldResolve!: (v: unknown) => void;
  const old = new Promise((r) => {
    oldResolve = r;
  });
  m.call.mockImplementationOnce(() => old);
  render(<ResidentFacilityBooking session={makeSession()} bookingId="b" data={booking} />);
  fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
  await screen.findByRole('dialog', { name: 'Reschedule booking' });
  m.call.mockResolvedValueOnce({
    dates: { '2030-01-16': { slots: { '11:00 AM - 12:00 PM': { available: true } } } },
  });
  fireEvent.change(screen.getByLabelText('Booking date (community time)'), {
    target: { value: '2030-01-16' },
  });
  const target = await screen.findByRole('button', { name: /11:00 AM - 12:00 PM Available/ });
  expect(target).toBeEnabled();
  oldResolve({
    dates: { '2030-01-15': { slots: { '11:00 AM - 12:00 PM': { available: false } } } },
  });
  await waitFor(() => expect(target).toBeEnabled());
  expect(screen.getByLabelText('Booking date (community time)')).toHaveValue('2030-01-16');
});

it('disables started slots even when availability reports remaining capacity', async () => {
  render(<ResidentFacilityBooking session={makeSession()} bookingId="b" data={booking} />);
  fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
  await screen.findByRole('dialog', { name: 'Reschedule booking' });
  m.call.mockResolvedValueOnce({
    dates: {
      '2020-01-15': {
        slots: {
          '11:00 AM - 12:00 PM': { available: true },
        },
      },
    },
  });
  fireEvent.change(screen.getByLabelText('Booking date (community time)'), {
    target: { value: '2020-01-15' },
  });
  await waitFor(() => expect(screen.queryByText('Checking availability…')).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: /11:00 AM - 12:00 PM Unavailable/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Confirm Rescheduling' })).toBeDisabled();
  expect(m.call).not.toHaveBeenCalledWith('rescheduleAmenityBooking', expect.anything());
});

it('classifies deadline expiry without mutating the stored booking', () => {
  const now = 1000;
  const b = { ...booking, status: 'pending', paymentStatus: 'awaiting_payment', reservationExpiresAt: { toMillis: () => now } };
  expect(facilityReservationExpired(b, now - 1)).toBe(false);
  expect(facilityBookingStatus(b, now)).toBe('expired');
  expect(facilityBookingStatus({ ...b, status: 'cancelled' }, now)).toBe('cancelled');
  expect(facilityBookingStatus({ ...b, status: 'confirmed', paymentStatus: 'paid' }, now)).toBe('confirmed');
  expect(facilityBookingStatus({ ...b, paymentStatus: 'payment_reported', bookingStartAt: { toMillis: () => now + 1 } }, now)).toBe('expired');
  expect(b.status).toBe('pending');
});
it('expired booking prohibits payment reporting and modification', async () => {
  const expired = { ...booking, status: 'pending', paymentStatus: 'awaiting_payment', reservationExpiresAt: { toMillis: () => Date.now() - 1000 } };
  m.get.mockResolvedValue({ exists: () => true, data: () => expired });
  render(<ResidentFacilityBooking session={makeSession()} bookingId="b" data={expired} />);
  expect(await screen.findByText(/Booking: Expired/)).toBeVisible();
  expect(screen.queryByRole('button', { name: /report payment|report previous payment/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Pay', exact: true })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reschedule' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument();
});

it('expired booking with late report preserves independent payment status', async () => {
  const late = { ...booking, status: 'expired', paymentStatus: 'awaiting_payment', paymentReport: { status: 'reported', transactionReference: 'late-reference' } };
  expect(facilityPaymentStatus(late, true)).toBe('report_expired');
  expect(facilityPaymentStatus({ ...late, paymentStatus: 'paid' }, true)).toBe('paid');
  expect(facilityPaymentStatus({ ...late, paymentStatus: 'report_rejected' }, true)).toBe('report_rejected');
  expect(facilityPaymentStatus({ ...late, paymentReport: undefined }, true)).toBe('payment_not_reported');
  m.get.mockResolvedValue({ exists: () => true, data: () => late });
  render(<ResidentFacilityBooking session={makeSession()} bookingId="b" data={late} />);
  expect(await screen.findByText(/Booking: Expired/)).toHaveTextContent('Payment: Reported — not verified before expiry');
  expect(screen.getByText('Reported transaction reference: late-reference')).toBeVisible();
  expect(screen.queryByText(/Payment: Expired/)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Report previous payment' })).not.toBeInTheDocument();
});
