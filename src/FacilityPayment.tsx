import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Modal } from './components';
import { call } from './firebase';
import { currentAuthority } from './actions';
import { uploadVehiclePhoto } from './vehiclePhoto';
import type { Data, Session } from './models';
function ConfirmedDateTime({label,value,onChange,disabled}:{label:string;value:string;onChange:(value:string)=>void;disabled:boolean}) {
  const [draft,setDraft]=useState<string|null>(null);
  const valid=draft!==null&&draft!==''&&Number.isFinite(new Date(draft).getTime())&&new Date(draft).getTime()<=Date.now();
  useEffect(()=>{setDraft(null);},[value]);
  return <div style={{display:'grid',gap:8,minWidth:0}}>
    <span style={{fontWeight:600}}>{label}</span>
    <button type="button" disabled={disabled||draft!==null} onClick={()=>setDraft(value)}>{value?new Date(value).toLocaleString():'Select date and time'}</button>
    {draft!==null&&<div style={{display:'grid',gap:8,padding:12,border:'1px solid var(--line, #dce6ef)',borderRadius:8}}>
      <label>Date and time<input aria-label={label} type="datetime-local" value={draft} disabled={disabled} onChange={e=>setDraft(e.target.value)}/></label>
      <small>Times are in your device's local time zone.</small>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <button type="button" disabled={disabled||!valid} onClick={()=>{if(valid&&draft!==null){onChange(draft);setDraft(null);}}}>Apply</button>
        <button type="button" disabled={disabled} onClick={()=>setDraft(null)}>Cancel</button>
      </div>
    </div>}
    {draft!==null&&<input type="text" required value="" onChange={()=>{}} tabIndex={-1} aria-label="Apply or cancel date and time changes" onInvalid={e=>{e.preventDefault();}} style={{position:'absolute',width:1,height:1,opacity:0,pointerEvents:'none'}}/>}
  </div>;
}
type RefundRequest = {status:string;amountMinor:number;verifiedAmountMinor?:number;rejectionReason?:string;refund?:{amountMinor:number;payoutAtMs:number;payoutReference:string}};
function ExpiredRefund({session,bookingId}:{session:Session;bookingId:string}) {
  const [request,setRequest]=useState<RefundRequest|null>(null),[loading,setLoading]=useState(true),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [amount,setAmount]=useState(''),[method,setMethod]=useState('upi'),[reference,setReference]=useState(''),[at,setAt]=useState('');
  const [proof,setProof]=useState<File>(),[preview,setPreview]=useState('');
  const asset=useRef<string|undefined>(undefined);
  const lock=useRef(false);
  useEffect(()=>{if(!proof){setPreview('');return;}const url=URL.createObjectURL(proof);setPreview(url);return()=>URL.revokeObjectURL(url);},[proof]);
  async function refresh(){
    setLoading(true);setError('');
    try{await currentAuthority(session);const result=await call<{request:RefundRequest|null}>('getExpiredFacilityRefund',{bookingId});setRequest(result.request);}
    catch(e){setError(e instanceof Error?e.message:String(e));}finally{setLoading(false);}
  }
  useEffect(()=>{void refresh();},[bookingId]);
  async function submit(){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{
      const minor=Math.round(Number(amount)*100),paidAtMs=new Date(at).getTime();
      if(!/^\d+(\.\d{1,2})?$/.test(amount)||!Number.isSafeInteger(minor)||minor<=0||!reference.trim()||!Number.isFinite(paidAtMs)||paidAtMs>Date.now())throw Error('Enter the actual payment amount, reference and past payment time.');
      await currentAuthority(session);
      if(proof&&!asset.current)asset.current=(await uploadVehiclePhoto(session,bookingId,proof,undefined,'facility_payment')).slice('hominode-image:'.length);
      await call('requestExpiredFacilityRefund',{bookingId,amountMinor:minor,paymentMethod:method,paymentReference:reference.trim(),paidAtMs,...(asset.current?{proofAssetId:asset.current}:{})});
      setOpen(false);await refresh();
    }catch(e){setError(e instanceof Error?e.message:String(e));}finally{lock.current=false;setBusy(false);}
  }
  const statusLabels:Record<string,string>={awaiting_verification:'Awaiting Admin verification',refund_pending:'Refund pending',refunded:'Refunded',rejected:'Rejected'};
  return <div className="facility-refund-summary">
    <h3>Refund details</h3>
    {loading?<p role="status">Loading refund status…</p>:request?<div className="facility-refund-fields"><strong>Refund request: {statusLabels[request.status]||request.status}</strong><p>Amount: ₹{((request.verifiedAmountMinor??request.amountMinor)/100).toFixed(2)}</p>{request.rejectionReason&&<p>Reason: {request.rejectionReason}</p>}{request.refund&&<><p>Refund reference: {request.refund.payoutReference}</p><p>Refunded on: {new Date(request.refund.payoutAtMs).toLocaleString()}</p></>}</div>:null}
    {!loading&&!error&&<p className="facility-refund-guidance">{!request?'Already transferred money? Request a refund from Community Admin.':request.status==='rejected'?'Contact Community Admin if you need clarification regarding the rejected refund request.':request.status==='awaiting_verification'?'Community Admin is reviewing your request.':request.status==='refund_pending'?'Your payment was verified. Community Admin will process the refund.':'Community Admin has recorded the completed refund.'}</p>}
    <div className="facility-refund-actions">{!loading&&!request&&!error&&<button className="primary" type="button" onClick={()=>setOpen(true)}>Request refund</button>}
    <button type="button" disabled={loading||busy} onClick={()=>void refresh()}>Refresh refund status</button></div>
    {error&&!open&&<p role="alert">{error}</p>}
    {open&&<Modal title="Request refund" onClose={()=>{if(!lock.current)setOpen(false);}} onCancel={e=>{if(lock.current)e.preventDefault();else setOpen(false);}}>
      <p>Only request a refund for money actually transferred. Admin must verify receipt. Your booking remains expired.</p>
      <form onSubmit={e=>{e.preventDefault();void submit();}}><fieldset disabled={busy}>
        <label>Actual amount (INR)<input required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        <label>Payment method<select value={method} onChange={e=>setMethod(e.target.value)}><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option></select></label>
        <label>Transaction reference / cash voucher<input required maxLength={200} value={reference} onChange={e=>setReference(e.target.value)}/></label>
        <ConfirmedDateTime label="Actual payment date and time (local)" value={at} onChange={setAt} disabled={busy}/>
        <label>Payment proof (optional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{setProof(e.target.files?.[0]);asset.current=undefined;}} key={proof?'selected':'empty'}/></label>
        {proof&&<div style={{display:'grid',gap:8}}>{preview&&<img src={preview} alt="Selected payment proof" style={{maxWidth:'100%',maxHeight:180,objectFit:'contain'}}/>}<button type="button" onClick={()=>{setProof(undefined);asset.current=undefined;}}>Remove proof</button></div>}
        <small>Optional supporting evidence. Admin must verify the actual payment.</small>
        <button className="primary" type="submit">{busy?'Submitting…':'Submit refund request'}</button>
      </fieldset></form>{error&&<p role="alert">{error}</p>}
    </Modal>}
  </div>;
}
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
  if (expired) return <ExpiredRefund key={bookingId} session={session} bookingId={bookingId}/>;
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
