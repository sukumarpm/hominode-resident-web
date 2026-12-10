import { useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Modal } from './components';
import { call } from './firebase';
import { currentAuthority } from './actions';
import { uploadVehiclePhoto } from './vehiclePhoto';
import type { Data, Session } from './models';
export function FacilityPayment({
  session,
  bookingId,
  canPay,
  deadline,
  onReported,
}: {
  session: Session;
  bookingId: string;
  canPay: boolean;
  deadline?: number;
  onReported: () => void;
}) {
  const [method,setMethod]=useState('upi');
  const [open, setOpen] = useState(false),
    [prepared, setPrepared] = useState<Data>(),
    [reference, setReference] = useState(''),
    [proof, setProof] = useState<File>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const lock = useRef(false),
    asset = useRef<string | undefined>(undefined);
  const deadlinePassed = () => deadline !== undefined && Date.now() >= deadline;
  async function prepare() {
    if (lock.current || !canPay || deadlinePassed()) return;
    lock.current = true;
    setBusy(true);
    setOpen(true);
    try {
      await currentAuthority(session);
      setPrepared(await call<Data>('prepareFacilityPayment', { bookingId }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to prepare payment.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function report() {
    if (lock.current || !canPay || deadlinePassed()) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await currentAuthority(session);
      if (deadlinePassed()) throw Error('Reservation expired. Make a new booking.');
      if (proof && !asset.current)
        asset.current = (
          await uploadVehiclePhoto(session, bookingId, proof, undefined, 'facility_payment')
        ).slice('hominode-image:'.length);
      if (deadlinePassed()) throw Error('Reservation expired. Make a new booking.');
      await call('reportFacilityPayment', {
        bookingId,
        transactionReference: reference.trim(),
        paymentMethod:method,
        ...(asset.current ? { proofAssetId: asset.current } : {}),
      });
      setOpen(false);
      onReported();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Payment reporting failed.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (!canPay || deadlinePassed()) return null;
  return (
    <div>
      {canPay && !deadlinePassed() && (
        <button className="primary" disabled={busy} onClick={() => void prepare()}>
          Pay
        </button>
      )}
      <button disabled={busy} onClick={() => setOpen(true)}>
        I Have Paid — Report payment
      </button>
      {open && (
        <Modal
          title="Facility payment"
          onClose={() => {
            if (!lock.current) setOpen(false);
          }}
          onCancel={(e) => {
            if (lock.current) e.preventDefault();
            else setOpen(false);
          }}
        >
          {busy && <progress aria-label="Processing payment" />}
          {prepared && canPay && !deadlinePassed() && (
            <>
              <p>
                Payable: INR {(Number(prepared.amountMinor) / 100).toFixed(2)} ·{' '}
                {String(prepared.payeeName)} · {String(prepared.vpa)}
              </p>
              <p>Payment reference: {String(prepared.paymentReference)}</p>
              <a className="primary" aria-disabled={busy} onClick={e=>{if(busy || deadlinePassed())e.preventDefault();}} href={String(prepared.paymentUri)}>
                Open UPI app
              </a>
              <QRCodeSVG value={String(prepared.paymentUri)} size={220} />
              <button onClick={() => void navigator.clipboard.writeText(String(prepared.vpa))}>
                Copy community UPI ID
              </button>
            </>
          )}
          <p>Payment must be reported and verified by Community Admin before the reservation expires. If already expired, do not pay; contact Community Admin if money was transferred.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void report();
            }}
          >
            <fieldset disabled={busy}><label>Payment method<select value={method} onChange={e=>setMethod(e.target.value)}><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option></select></label>
              <label>
                Transaction reference / cash voucher
                <input required value={reference} onChange={(e) => setReference(e.target.value)} />
              </label>
              <label>
                Optional private payment proof
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    setProof(e.target.files?.[0]);
                    asset.current = undefined;
                  }}
                />
              </label>
              <button type="submit">{busy ? 'Reporting…' : 'Report completed payment'}</button>
            </fieldset>
          </form>
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </div>
  );
}
