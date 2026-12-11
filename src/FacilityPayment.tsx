import { useEffect, useRef, useState } from 'react';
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
  expired = false,
  onReported,
  autoPrepare = false,
}: {
  session: Session;
  bookingId: string;
  canPay: boolean;
  expired?: boolean;
  onReported: () => void;
  autoPrepare?: boolean;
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
  async function prepare() {
    if (lock.current || !canPay || expired) return;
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
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoPrepare && canPay && !expired && !autoStarted.current) {
      autoStarted.current = true;
      void prepare();
    }
  }, [autoPrepare, canPay, expired]);
  async function report() {
    if (lock.current || expired || !canPay) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await currentAuthority(session);
      if (proof && !asset.current)
        asset.current = (
          await uploadVehiclePhoto(session, bookingId, proof, undefined, 'facility_payment')
        ).slice('hominode-image:'.length);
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
  if (expired) return <p>Already transferred money? Contact Community Admin to arrange a refund. This reservation cannot be restored.</p>;
  if (!canPay) return null;
  return (
    <div>
      {canPay && !expired && (
        <button className="primary" disabled={busy} onClick={() => void prepare()}>
          Pay
        </button>
      )}
      {expired && <p>Already transferred money? Report it for Admin reconciliation.</p>}
      <button disabled={busy} onClick={() => setOpen(true)}>
        {expired ? 'Report previous payment' : 'I Have Paid — Report payment'}
      </button>
      {open && (
        <Modal
          title={expired ? "Report previous payment" : "Facility payment"}
          onClose={() => {
            if (!lock.current) setOpen(false);
          }}
          onCancel={(e) => {
            if (lock.current) e.preventDefault();
            else setOpen(false);
          }}
        >
          {busy && <progress aria-label="Processing payment" />}
          {prepared && canPay && !expired && (
            <>
              <p>
                Payable: ₹{(Number(prepared.amountMinor) / 100).toFixed(2).replace(/\.00$/, '')} ·{' '}
                {String(prepared.payeeName)} · {String(prepared.vpa)}
              </p>
              <p>Payment reference: {String(prepared.paymentReference)}</p>
              <p>Scan this QR code using a UPI app on your mobile phone.</p>
              <QRCodeSVG value={String(prepared.paymentUri)} size={220} />
              <button onClick={() => void navigator.clipboard.writeText(String(prepared.vpa))}>
                Copy community UPI ID
              </button>
            </>
          )}
          <p>{expired ? 'Only report money already transferred. Community Admin must reconcile the payment. This will not restore your reservation.' : 'Payments are non-refundable by default. Community Admin must verify actual receipt. Reporting before the payment deadline retains the reservation until booking start. Late reports do not restore capacity.'}</p>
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
