import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from './components';
import { first, type Row, type Session } from './models';
import { hasVehicle } from './residentParking';
import { associateParkingVehicle, eligibleParkingVehicles } from './residentParkingAssociation';
export function ParkingVehicleAssociation({
  session,
  slot,
  slots,
  onDone,
}: {
  session: Session;
  slot: Row;
  slots: Row[];
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false),
    [choices, setChoices] = useState<Row[] | null>(null),
    [vehicle, setVehicle] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const lock = useRef(false),
    abort = useRef(new AbortController());
  useEffect(() => {
    const c = new AbortController();
    abort.current = c;
    return () => c.abort();
  }, []);
  async function choose() {
    if (lock.current) return;
    lock.current = true;
    setOpen(true);
    setChoices(null);
    setError('');
    try {
      const rows = await eligibleParkingVehicles(session, slot, slots);
      if (!abort.current.signal.aborted) setChoices(rows);
    } catch (e) {
      if (!abort.current.signal.aborted)
        setError(e instanceof Error ? e.message : 'Unable to load registered vehicles.');
    } finally {
      lock.current = false;
    }
  }
  async function save(id: string | null) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await associateParkingVehicle(session, slot, id, abort.current.signal);
      if (!abort.current.signal.aborted) {
        setOpen(false);
        onDone();
      }
    } catch (e) {
      if (!abort.current.signal.aborted)
        setError(e instanceof Error ? e.message : 'Association failed.');
    } finally {
      lock.current = false;
      if (!abort.current.signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      <div className="page-actions">
        <button disabled={busy} onClick={() => void choose()}>
          {hasVehicle(slot.data) ? 'Change Vehicle' : 'Associate Vehicle'}
        </button>
        {hasVehicle(slot.data) && (
          <button disabled={busy} onClick={() => {
            if (
              window.confirm(
                'Remove vehicle association? The parking slot will remain allocated to your flat.',
              )
            ) {
              void save(null);
            }
          }}>
            Remove Association
          </button>
        )}
      </div>
      {error && !open && <p role="alert">{error}</p>}
      {open && (
        <Modal
          title="Associate Vehicle"
          onClose={() => {
            if (!busy) setOpen(false);
          }}
          onCancel={(e) => {
            if (busy) e.preventDefault();
          }}
        >
          <p>Select a compatible registered vehicle for this flat.</p>
          {choices === null && !error && <p role="status">Loading registered vehicles…</p>}
          {choices?.length === 0 && (
            <p>No eligible registered vehicles. Add a compatible vehicle using Manage My Vehicles.</p>
          )}
          {!!choices?.length && (
            <label>
              Registered vehicle
              <select value={vehicle} disabled={busy} onChange={(e) => setVehicle(e.target.value)}>
                <option value="">Select vehicle</option>
                {choices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {first(v.data, ['vehicleNumber', 'plateNumber', 'registrationNumber'], v.id)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="page-actions">
            <button disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <Link to={'/' + session.community!.slug + '/vehicles'}>Manage My Vehicles</Link>
            <button
              className="primary"
              disabled={busy || !vehicle || !choices?.some((v) => v.id === vehicle)}
              onClick={() => void save(vehicle)}
            >
              {busy ? 'Saving…' : 'Save association'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
