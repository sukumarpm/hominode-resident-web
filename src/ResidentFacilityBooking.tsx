import { facilityReservationExpired, facilityBookingStatus, facilityStatus, facilityDate } from './facilityPresentation';
import { FacilityPayment } from './FacilityPayment';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  where,
} from 'firebase/firestore';
import { call, firebase } from './firebase';
import { currentAuthority } from './actions';
import type { Data, Session } from './models';
import { ResidentBookingReschedule } from './ResidentBookingReschedule';
import { facilityPriceMinor, bookingIsUpcoming } from './facilityBooking';
export function ResidentFacilityBooking({
  session,
  bookingId,
  facilityId,
  data,
  onUpdated,
  onCompleted,
}: {
  session: Session;
  bookingId?: string;
  facilityId?: string;
  data: Data;
  onUpdated?: (data: Data) => void;
  onCompleted?: (message: string) => void;
}) {
  const [cancelReason, setCancelReason] = useState('');
  const [b, setB] = useState(data),
    [facility, setFacility] = useState<Data>(),
    [mode, setMode] = useState(''),
    [date, setDate] = useState(''),
    [slot, setSlot] = useState(''),
    [type, setType] = useState('daily'),
    [availability, setAvailability] = useState<{key: string; slots: Record<string, {available: boolean}>}>(),
    [availabilityError, setAvailabilityError] = useState(''),
    [revision, refreshAvailability] = useState(0),
    [createdBooking, setCreatedBooking] = useState<{id: string; amount: number; deadline: number}>(),
    [people, setPeople] = useState('1'),
    [instructions, setInstructions] = useState('Contact Community Admin for payment instructions.'),
    [refund, setRefund] = useState<number>(),
    [checked, setChecked] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [, tick] = useState(0);
  const lock = useRef(false);
  const load = useCallback(async () => {
    if (bookingId) {
      const snapshot = await getDocFromServer(doc(firebase().db, 'bookings', bookingId));
      if (
        !snapshot.exists() ||
        snapshot.data().userId !== session.uid ||
        snapshot.data().communityId !== session.community?.id
      )
        throw Error('Booking access unavailable.');
      const next = snapshot.data();
      setB(next);
      onUpdated?.(next);
      if (next.facilityTransactionId) {
        const rows = await getDocsFromServer(
          query(
            collection(firebase().db, 'facilityRefundTransactions'),
            where('communityId', '==', session.community!.id),
            where('residentId', '==', session.uid),
          ),
        );
        let sum = 0;
        for (const row of rows.docs)
          if (row.data().transactionId === next.facilityTransactionId) {
            const n = row.data().amountMinor;
            if (!Number.isSafeInteger(n) || n <= 0) throw Error('Invalid refund history');
            sum += n;
          }
        setRefund(sum);
      } else setRefund(0);
    }
  }, [bookingId, session, onUpdated]);
  useEffect(() => {
    void load().catch(() => setError('Unable to verify booking or refund history.'));
    const timer = setInterval(() => {
      tick((n) => n + 1);
      void load().catch(() => setError('Unable to verify booking or refund history.'));
    }, 15000);
    return () => clearInterval(timer);
  }, [load]);
  const expiry = (
    (b.paymentStatus === 'payment_reported' ? b.bookingStartAt : b.reservationExpiresAt) as {
      toMillis?: () => number;
    }
  )?.toMillis?.();
  const expired = facilityReservationExpired(b);
  const countdownActive = (bookingId && b.paymentStatus === 'awaiting_payment' && !expired && typeof expiry === 'number' && Number.isFinite(expiry)) ||
    Boolean(createdBooking && Number.isFinite(createdBooking.deadline) && Date.now() < createdBooking.deadline);
  useEffect(() => {
    if (!countdownActive) return;
    const timer = setInterval(() => tick(n => n + 1), 1000);
    return () => clearInterval(timer);
  }, [countdownActive]);
  const upcoming = bookingIsUpcoming(b, b.bookingTimeZone || session.community?.data.timeZone);
  const eligible =
    bookingId &&
    b.userId === session.uid &&
    !expired &&
    upcoming &&
    ['pending', 'approved', 'confirmed'].includes(String(b.status)) &&
    b.cancellationStatus !== 'requested';
  async function open(next: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await currentAuthority(session);
      const id = facilityId || String(b.amenityId);
      const snapshot = await getDocFromServer(doc(firebase().db, 'amenities', id));
      if (!snapshot.exists() || snapshot.data().communityId !== session.community!.id)
        throw Error('Facility unavailable.');
      setFacility(snapshot.data());
      setDate(String(b.bookingDateKey || ''));
      setSlot('');
      setAvailability(undefined);
      setAvailabilityError('');
      setChecked(false);
      setMode(next);
      try {
        const cfg = await getDocFromServer(
          doc(firebase().db, 'communityPaymentConfigs', session.community!.id),
        );
        const upi = cfg.data()?.directUpi;
        if (
          upi?.enabled === true &&
          typeof upi.vpa === 'string' &&
          typeof upi.payeeName === 'string'
        )
          setInstructions(
            `Community Direct UPI: ${upi.vpa} · Payee: ${upi.payeeName}. Contact Community Admin for other methods.`,
          );
      } catch {
        setInstructions('Payment instructions could not be loaded. Contact Community Admin.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load facility.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  let price: number | undefined;
  try {
    if (facility)
      price = facilityPriceMinor(
        facility,
        session,
        bookingId ? String(b.bookingType || 'daily') : type,
      );
  } catch {
    // An unavailable price disables submission.
  }
  const availabilityKey = `${date}/${people}/${facilityId}/${revision}`;
  useEffect(() => {
    if (mode !== 'create' || !facilityId || !date || !Number.isInteger(Number(people)) || Number(people) < 1) return;
    let active = true;
    setAvailabilityError('');
    const ms = Date.parse(date + 'T00:00:00Z');
    void call<Data>('getAmenityAvailability', {
      amenityId: facilityId, startDateMs: ms, endDateMs: ms,
      timezoneOffsetMinutes: 0, numberOfPeople: Number(people),
    }).then(result => {
      if (!active) return;
      const day = (result.dates as Record<string, {slots: Record<string, {available: boolean}>}>)?.[date];
      if (!day?.slots) throw Error('Availability could not be verified.');
      setAvailability({key: availabilityKey, slots: day.slots});
      setSlot(current => current && day.slots[current]?.available !== true ? '' : current);
    }).catch(() => { if (active) setAvailabilityError('Unable to check slot availability. Please retry.'); });
    return () => { active = false; };
  }, [mode, facilityId, date, people, availabilityKey]);
  const slots = availability?.key === availabilityKey ? availability.slots : undefined;
  const slotAvailable = (value: string) => slots?.[value]?.available === true &&
    bookingIsUpcoming({ bookingDateKey: date, timeSlot: value }, session.community?.data.timeZone);
  async function submit() {
    if (lock.current || (mode === 'create' && (!slot || !slotAvailable(slot)))) return;
    if (mode === 'cancel' && !cancelReason.trim()) {
      setError('Please enter a cancellation reason.');
      return;
    }
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await currentAuthority(session);
      if (mode === 'cancel')
        await call('cancelAmenityBooking', { bookingId, reason: cancelReason.trim() });
      else {
        if (!/^\d{4}-\d\d-\d\d$/.test(date) || !slot || price === undefined)
          throw Error('Choose a valid date and available slot.');
        if (price > 0 && !checked)
          throw Error('Acknowledge payment verification and the non-refundable policy.');
        const dateMs = Date.parse(date + 'T00:00:00Z');
        const amenityId = facilityId || String(b.amenityId);
        const availability = await call<Data>('getAmenityAvailability', {
          amenityId,
          startDateMs: dateMs,
          endDateMs: dateMs,
          timezoneOffsetMinutes: 0,
          numberOfPeople: bookingId ? Number(b.numberOfPeople || 1) : Number(people),
        });
        const day = (
          availability.dates as Record<string, { slots: Record<string, { available: boolean }> }>
        )?.[date];
        if (
          day?.slots?.[slot]?.available !== true &&
          !(bookingId && date === b.bookingDateKey && slot === b.timeSlot)
        )
          throw Error('Selected slot is unavailable. Choose another slot.');
        if (bookingId)
          await call('rescheduleAmenityBooking', {
            bookingId,
            dateMs,
            timeSlot: slot,
            timezoneOffsetMinutes: 0,
          });
        else {
          const result = await call<Data>('createAmenityBooking', {
            amenityId,
            dateMs,
            timeSlot: slot,
            timezoneOffsetMinutes: 0,
            numberOfPeople: Number(people),
            bookingType: type,
          });
          if (result.paymentStatus === 'awaiting_payment' && typeof result.bookingId === 'string')
            setCreatedBooking({id: result.bookingId, amount: Number(result.amountMinor), deadline: Number(result.reservationExpiresAtMs)});
          setError(
            result.paymentStatus === 'awaiting_payment'
              ? `Reservation created — awaiting payment. Payable INR ${(Number(result.amountMinor) / 100).toFixed(2)}. Payment deadline: ${new Date(Number(result.reservationExpiresAtMs)).toLocaleString()}`
              : 'Free booking confirmed.',
          );
        }
      }
      setMode('');
      if (bookingId) {
        // The mutation succeeded; a later read failure must not turn it into a failed action.
        onCompleted?.(
          mode === 'cancel'
            ? b.paymentStatus === 'paid' || b.paymentReport
              ? 'Cancellation request sent to Community Admin.'
              : 'Booking cancelled successfully.'
            : 'Booking rescheduled successfully.',
        );
        if (!onCompleted) await load();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Booking operation failed.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section aria-label="Facility booking">
      {bookingId && (
        <>
          <div style={{background: '#0e4778', color: '#fff', borderRadius: 12, padding: 16, margin: '12px 0'}}>
            <small style={{color: '#fff'}}>Booking amount</small>
            <h2 style={{color: '#fff', margin: '4px 0'}}>{Number(b.amountMinor ?? Number(b.price || 0) * 100) === 0 ? 'Free' : `₹${(Number(b.amountMinor ?? Number(b.price || 0) * 100) / 100).toFixed(2).replace(/\.00$/, '')}`}</h2>
          </div>
          <div className="facility-booking-payment-status">
          <h3>Payment status</h3>
          <p>{facilityStatus(b.paymentStatus === 'paid' ? 'paid' : (b.paymentReport as Data | undefined)?.status === 'rejected' || b.paymentStatus === 'report_rejected' ? 'report_rejected' : (b.paymentReport as Data | undefined)?.status === 'reported' ? 'payment_reported' : expired && b.paymentStatus === 'awaiting_payment' ? 'Not reported' : b.paymentStatus)}</p>
          {((b.paymentReport as Data | undefined)?.status === 'rejected' || b.paymentStatus === 'report_rejected') && Boolean((b.paymentReport as Data | undefined)?.rejectionReason) && (
            <p><strong>Rejection reason</strong><br />{String((b.paymentReport as Data).rejectionReason)}</p>
          )}
          </div>
          {expired && <div className="facility-booking-reservation-status"><h3>Reservation status</h3>{expiry && <p>Reservation expiry: {facilityDate(expiry)} (local time)</p>}<p>Reservation expired. The time slot has been released. This reservation cannot be restored.</p></div>}
          {!expired && b.paymentStatus === 'payment_reported' && <p>Your slot remains reserved until Admin verification or booking start.</p>}
          {expiry && !expired && b.paymentStatus === 'awaiting_payment' && <PaymentCountdown deadline={expiry} />}
          {b.paymentStatus === 'paid' && <p>Exceptional refunds: {refund === undefined ? 'Unavailable' : `₹${(refund / 100).toFixed(2)}`}</p>}
        </>
      )}
      {bookingId && b.paymentStatus === 'paid' && Boolean(b.paymentMethod) && (
        <p>Payment method: {facilityStatus(b.paymentMethod)}</p>
      )}
      {bookingId &&
        b.userId===session.uid && Number(b.amountMinor || 0) > 0 &&
        b.paymentStatus !== 'paid' &&
        !Boolean(b.paymentReport) && (
          <FacilityPayment
            session={session}
            bookingId={bookingId}
            expired={expired}
            canPay={!expired && b.status === 'pending' && b.paymentStatus === 'awaiting_payment' && b.cancellationStatus !== 'requested'}
            onReported={() => void load()}
          />
        )}
      {Boolean(b.paymentReport) && (
        b.paymentStatus === 'paid' ? (
          Boolean((b.paymentReport as Data).transactionReference) && (
            <p>Reported transaction reference: {String((b.paymentReport as Data).transactionReference)}</p>
          )
        ) : (
          <p>
            <strong>Transaction reference</strong><br />
            {String((b.paymentReport as Data).transactionReference ?? 'Not provided')}
          </p>
        )
      )}
      {facilityBookingStatus(b) === 'cancellation_requested' ? (
        <p>Awaiting Community Admin confirmation.</p>
      ) : Boolean(b.cancellationStatus) && <p>Cancellation: {facilityStatus(b.cancellationStatus)}</p>}
      {createdBooking && !bookingId && (
        <div>
          <p>Reservation created. Scan the UPI QR code to pay, then report your transaction reference.</p>
          {Date.now() < createdBooking.deadline ? <PaymentCountdown deadline={createdBooking.deadline} /> : <p>Reservation expired. The time slot has been released.</p>}
          <FacilityPayment session={session} bookingId={createdBooking.id}
            canPay={Date.now() < createdBooking.deadline} expired={Date.now() >= createdBooking.deadline}
            autoPrepare onReported={() => { setCreatedBooking(undefined); setError('Payment reported. Check My Bookings for Admin verification.'); }} />
        </div>
      )}
      {!bookingId && !mode && !createdBooking && (
        <button disabled={busy} onClick={() => void open('create')}>
          Book facility
        </button>
      )}
          {eligible && !mode && (
            <div className="facility-card-actions">
              <button
                className="primary"
                disabled={busy}
                onClick={() => {
                  setMode('cancel');
                  setError('');
                }}
              >
                Cancel booking
              </button>
              <button
                className="primary"
                disabled={
                  busy ||
                  (Number(b.amountMinor ?? Number(b.price || 0) * 100) > 0 &&
                    b.paymentStatus !== 'paid')
                }
                onClick={() => void open('move')}
              >
                Reschedule
              </button>
            </div>
          )}
      {mode === 'move' && facility && bookingId && (
        <ResidentBookingReschedule
          session={session}
          bookingId={bookingId}
          booking={b}
          facility={facility}
          onClose={() => setMode('')}
          onSaved={() => {
            setMode('');
            onCompleted?.('Booking rescheduled successfully.');
            if (!onCompleted) void load();
          }}
        />
      )}
      {mode && mode !== 'move' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {busy && (
            <p role="status">
              <progress aria-label="Processing booking" />{' '}
              {mode === 'cancel' ? 'Cancelling booking…' : 'Confirming booking…'}
            </p>
          )}
          <fieldset disabled={busy}>
            {mode === 'cancel' ? (
              <div>
                <label>
                  Cancellation reason
                  <input
                    required
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                  />
                </label>
                <p>
                  {b.paymentStatus === 'paid' ||
                  Boolean(b.facilityTransactionId) ||
                  (b.paymentStatus == null && Number(b.price || 0) > 0)
                    ? 'Cancel this booking? Payments are non-refundable by default. No automatic refund or credit is issued.'
                    : 'Cancel this booking and release the reservation?'}
                </p>
              </div>
            ) : (
              <>
                <label>
                  Booking date (community time)
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setSlot('');
                      setAvailabilityError('');
                      setChecked(false);
                    }}
                  />
                </label>
                <div>
                  <h3>Time slots</h3>
                  {!date && <p>Choose a booking date.</p>}
                  {date && !slots && !availabilityError && <p role="status">Checking availability…</p>}
                  {availabilityError && <><p role="alert">{availabilityError}</p><button type="button" onClick={() => { setSlot(''); setAvailabilityError(''); refreshAvailability(n => n + 1); }}>Refresh availability</button></>}
                  <div className="resident-slot-grid">
                    {((facility?.timeSlots as string[]) || []).map(v => (
                      <button type="button" key={v} disabled={!slotAvailable(v)}
                        aria-pressed={slot === v} onClick={() => setSlot(v)}>
                        <strong>{v}</strong><small>{!slots ? (slot === v ? 'Checking selected slot…' : 'Not verified') : slot === v ? 'Selected' : slotAvailable(v) ? 'Available' : 'Unavailable'}</small>
                      </button>
                    ))}
                  </div>
                </div>
                {!bookingId && (
                  <>
                    {Boolean(facility?.hasSubscriptionPackages) && <label>
                      Booking package
                      <select value={type} onChange={e => { setType(e.target.value); setChecked(false); }}>
                        <option value="daily">Single booking</option>
                        {['weekly', 'monthly', 'yearly'].map(v => <option key={v}>{v}</option>)}
                      </select>
                    </label>}
                    <label>
                      People
                      <input
                        type="number"
                        min="1"
                        required
                        value={people}
                        onChange={(e) => { setPeople(e.target.value); setAvailabilityError(''); }}
                      />
                    </label>
                  </>
                )}
                <p>
                  Payable:{' '}
                  {price === undefined
                    ? 'Unavailable'
                    : price === 0
                      ? 'Free'
                      : `₹${(price / 100).toFixed(2).replace(/\.00$/, '')}`}
                </p>
                {price !== undefined && price > 0 && (
                  <>
                    <p>{instructions}</p>
                    <p>
                      Complete and report payment within 3 hours or before booking start, whichever is first.
                      If you miss the deadline, the reservation expires and you must make a new booking.
                      Timely reported payments retain the slot until Admin verification or booking start.
                      Community Admin must verify actual payment before confirmation.
                      Payments are non-refundable by default. Rescheduling must keep the same
                      facility and total price.
                    </p>
                    <label>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => setChecked(e.target.checked)}
                      />
                      I understand payment verification and the non-refundable policy.
                    </label>
                  </>
                )}
              </>
            )}
            <button type="submit" disabled={mode === 'create' && (!slot || !slotAvailable(slot))}>
              {busy
                ? 'Saving…'
                : mode === 'cancel'
                  ? 'Confirm cancellation'
                  : bookingId
                    ? 'Confirm rescheduling'
                    : 'Confirm reservation'}
            </button>
            <button type="button" onClick={() => setMode('')}>
              Back
            </button>
          </fieldset>
        </form>
      )}
      {error && <p role="status">{error}</p>}
    </section>
  );
}

function PaymentCountdown({ deadline }: { deadline: number }) {
  if (!Number.isFinite(deadline)) return null;
  const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  return (
    <div style={{border: '1px solid #e2c9a5', background: '#fff8ed', color: '#713f12', borderRadius: 12, padding: 16, margin: '12px 0'}}>
      <strong>Time remaining to pay and report payment</strong>
      <div role="timer" aria-label="Remaining payment time" style={{fontSize: 30, fontWeight: 700, fontVariantNumeric: 'tabular-nums', textAlign: 'center', margin: '8px 0'}}>{time}</div>
      <p style={{color: '#713f12'}}>Payment deadline: {facilityDate(deadline)} (local time)</p>
      <p style={{color: '#991b1b'}}>Your reservation will expire and the slot will be released if payment is not completed and reported before the deadline.</p>
    </div>
  );
}
