import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ResidentFacilityBooking } from '../ResidentFacilityBooking';
import { facilityPriceMinor, bookingIsUpcoming, facilityRefundActivity } from '../facilityBooking';
import { makeSession } from './fixtures';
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
  timeSlots: ['10:00 AM - 11:00 AM'],
};
const booking = {
  userId: 'resident-1',
  communityId: 'community-1',
  amenityId: 'pool',
  bookingType: 'daily',
  status: 'pending',
  paymentStatus: 'awaiting_payment',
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
      ? { dates: { '2030-01-15': { slots: { '10:00 AM - 11:00 AM': { available: true } } } } }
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
it('cancels and reschedules through trusted callables without changing financial identity', async () => {
  render(<ResidentFacilityBooking session={makeSession()} bookingId="b" data={booking} />);
  await waitFor(() => expect(m.get).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
  await waitFor(() =>
    expect(m.call).toHaveBeenCalledWith('cancelAmenityBooking', { bookingId: 'b' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
  await screen.findByLabelText('Booking date (community time)');
  fireEvent.change(screen.getByLabelText('Booking date (community time)'), {
    target: { value: '2030-01-15' },
  });
  fireEvent.change(screen.getByLabelText('Time slot'), {
    target: { value: '10:00 AM - 11:00 AM' },
  });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm rescheduling' }));
  await waitFor(() =>
    expect(m.call).toHaveBeenCalledWith(
      'rescheduleAmenityBooking',
      expect.objectContaining({ bookingId: 'b', timeSlot: '10:00 AM - 11:00 AM' }),
    ),
  );
});
it('expired reservations disable changes', async () => {
  const expired = { ...booking, reservationExpiresAt: { toMillis: () => Date.now() - 1 } };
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
      ? { dates: { '2030-01-15': { slots: { '10:00 AM - 11:00 AM': { available: true } } } } }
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
