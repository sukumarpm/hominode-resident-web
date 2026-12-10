import { useEffect, useRef, useState } from 'react';
import { Modal } from './components';
import { call } from './firebase';
import { currentAuthority } from './actions';
import { bookingDateKey, bookingIsUpcoming } from './facilityBooking';
import { facilityDayLabel, facilityPeopleLabel } from './facilityPresentation';
import type { Data, Session } from './models';
export function ResidentBookingReschedule({
  session,
  bookingId,
  booking,
  facility,
  onClose,
  onSaved,
}: {
  session: Session;
  bookingId: string;
  booking: Data;
  facility: Data;
  onClose: () => void;
  onSaved: () => void;
}) {
  const originalDay = bookingDateKey(booking, session.community?.data.timeZone);
  const [date, setDate] = useState(originalDay),
    [slot, setSlot] = useState(''),
    [slots, setSlots] = useState<Record<string, Data>>({}),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [revision, reload] = useState(0);
  const request = useRef(0),
    lock = useRef(false);
  useEffect(() => {
    const id = ++request.current;
    setSlot('');
    setSlots({});
    setError('');
    if (!date) return;
    setLoading(true);
    const ms = Date.parse(date + 'T00:00:00Z');
    void call<Data>('getAmenityAvailability', {
      amenityId: booking.amenityId,
      startDateMs: ms,
      endDateMs: ms,
      timezoneOffsetMinutes: 0,
      numberOfPeople: Number(booking.numberOfPeople || 1),
    })
      .then((result) => {
        if (id !== request.current) return;
        const day = (result.dates as Record<string, { slots: Record<string, Data> }>)?.[date];
        if (!day?.slots) throw Error('Availability could not be verified. Please retry.');
        setSlots(day.slots);
      })
      .catch(() => {
        if (id === request.current)
          setError('Unable to check slot availability. Please retry.');
      })
      .finally(() => {
        if (id === request.current) setLoading(false);
      });
    return () => {
      request.current++;
    };
  }, [date, booking.amenityId, booking.numberOfPeople, revision]);
  const current = (s: string) => date === originalDay && s === booking.timeSlot;
  const available = (s: string) =>
    slots[s]?.available === true &&
    (Number(booking.amountMinor ?? Number(booking.price || 0) * 100) === 0 || /^\d/.test(s)) &&
    bookingIsUpcoming(
      { bookingDateKey: date, timeSlot: s },
      booking.bookingTimeZone || session.community?.data.timeZone,
    );
  async function save() {
    if (lock.current || loading || !slot || current(slot) || !available(slot)) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await currentAuthority(session);
      await call('rescheduleAmenityBooking', {
        bookingId,
        dateMs: Date.parse(date + 'T00:00:00Z'),
        timeSlot: slot,
        timezoneOffsetMinutes: 0,
      });
      onSaved();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'The slot could not be reserved. Your original booking is unchanged.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const amount = Number(booking.amountMinor ?? Number(booking.price || 0) * 100),
    expiry = (booking.reservationExpiresAt as { toMillis?: () => number })?.toMillis?.();
  return (
    <Modal
      title="Reschedule booking"
      className="resident-reschedule-dialog"
      onClose={() => {
        if (!lock.current) onClose();
      }}
      onCancel={(e) => {
        if (lock.current) e.preventDefault();
        else onClose();
      }}
    >
      <div className="resident-reschedule-content">
        <div>
          <h3>{String(facility.name || booking.amenityName || 'Facility')}</h3>
          <p>
            Current: {facilityDayLabel(originalDay)} · {String(booking.timeSlot || '')}
          </p>
          <p>{facilityPeopleLabel(booking.numberOfPeople)}</p>
        </div>
        <label>
          Booking date (community time)
          <input
            disabled={busy}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <div>
          <h3>Time slots</h3>
          {loading && <p role="status">Checking availability…</p>}
          <div className="resident-slot-grid">
            {((facility.timeSlots as string[]) || []).map((s) => (
              <button
                type="button"
                key={s}
                disabled={busy || loading || current(s) || !available(s)}
                aria-pressed={slot === s}
                onClick={() => setSlot(s)}
              >
                <strong>{s}</strong>
                <small>
                  {current(s)
                    ? 'Current reservation'
                    : loading
                      ? 'Checking…'
                      : typeof slots[s]?.available !== 'boolean'
                        ? 'Not verified'
                        : slot === s
                        ? 'Selected'
                        : available(s)
                          ? 'Available'
                          : 'Unavailable'}
                </small>
              </button>
            ))}
          </div>
        </div>
        {slot && (
          <p>
            <strong>
              Proposed: {facilityDayLabel(date)} · {slot}
            </strong>
          </p>
        )}
        {amount > 0 && (
          <p>
            Same total price: INR {(amount / 100).toFixed(2)}. Existing payment records remain
            unchanged.
          </p>
        )}
        {booking.paymentStatus === 'awaiting_payment' && expiry !== undefined && (
          <p>
            Original payment deadline: {new Date(expiry).toLocaleString()}. Rescheduling does not
            extend it.
          </p>
        )}
        {String(booking.bookingType || 'daily') !== 'daily' && (
          <p>The new slot must remain within the original package validity.</p>
        )}
        {error && <p role="alert">{error} Your original booking is unchanged.</p>}
        {error && (
          <button disabled={busy} type="button" onClick={() => reload((n) => n + 1)}>
            Refresh availability
          </button>
        )}
      </div>
      {busy && (
        <p role="status">
          <progress aria-label="Rescheduling booking" /> Rescheduling booking…
        </p>
      )}
      <footer className="resident-reschedule-actions">
        <button type="button" disabled={busy} onClick={onClose}>
          Back
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || loading || !slot}
          onClick={() => void save()}
        >
          {busy ? 'Saving…' : 'Confirm Rescheduling'}
        </button>
      </footer>
    </Modal>
  );
}
