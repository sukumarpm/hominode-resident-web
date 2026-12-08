import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from './components';
import type { Row, Session } from './models';
import {
  associationGuidance,
  canManageVehicle,
  changeResidentVehicle,
  createResidentVehicle,
  vehicleInput,
  vehicleManagementContext,
  type VehicleInput,
} from './residentVehicles';
export function ResidentVehicleActions({
  session,
  row,
  onSaved,
}: {
  session: Session;
  row?: Row;
  onSaved: () => void;
}) {
  const [mode, setMode] = useState<'edit' | 'delete' | null>(null),
    [input, setInput] = useState<VehicleInput>(vehicleInput(row?.data)),
    [associated, setAssociated] = useState(false),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [photo, setPhoto] = useState<File>(),
    [existingPhoto, setExistingPhoto] = useState(false);
  const lock = useRef(false),
    abort = useRef(new AbortController());
  useEffect(() => {
    const c = new AbortController();
    abort.current = c;
    return () => c.abort();
  }, []);
  if (row && !canManageVehicle(session, row)) return null;
  async function open(next: 'edit' | 'delete') {
    if (lock.current) return;
    setMode(next);
    setError('');
    setPhoto(undefined);
    setExistingPhoto(!!row?.data.photoUrl);
    setInput(vehicleInput(row?.data));
    if (row) {
      lock.current = true;
      setLoading(true);
      try {
        const c = await vehicleManagementContext(session, row.id, abort.current.signal);
        if (!abort.current.signal.aborted) {
          setInput(vehicleInput(c.row.data));
          setAssociated(c.associated);
          setExistingPhoto(!!c.row.data.photoUrl);
        }
      } catch (e) {
        if (!abort.current.signal.aborted)
          setError(e instanceof Error ? e.message : 'Unable to verify vehicle access.');
      } finally {
        lock.current = false;
        if (!abort.current.signal.aborted) setLoading(false);
      }
    }
  }
  async function save() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (row)
        await changeResidentVehicle(
          session,
          row.id,
          mode === 'delete' ? null : input,
          abort.current.signal,
          ...(photo && mode !== 'delete' ? [photo] : []),
        );
      else
        await createResidentVehicle(
          session,
          input,
          abort.current.signal,
          ...(photo ? [photo] : []),
        );
      if (!abort.current.signal.aborted) {
        setMode(null);
        onSaved();
      }
    } catch (e) {
      if (!abort.current.signal.aborted)
        setError(e instanceof Error ? e.message : 'Vehicle change failed.');
    } finally {
      lock.current = false;
      if (!abort.current.signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      <span className="page-actions">
        {row ? (
          <>
            <button onClick={() => void open('edit')}>Edit</button>
            <button onClick={() => void open('delete')}>Delete</button>
          </>
        ) : (
          <button className="primary" onClick={() => void open('edit')}>
            Add Vehicle
          </button>
        )}
      </span>
      {mode && (
        <Modal
          title={mode === 'delete' ? 'Delete Vehicle' : row ? 'Edit Vehicle' : 'Add Vehicle'}
          onClose={() => {
            if (!busy && !loading) setMode(null);
          }}
          onCancel={(e) => {
            if (busy || loading) e.preventDefault();
          }}
        >
          {loading ? (
            <p role="status">Checking vehicle access and parking association…</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              {associated && (
                <p>
                  {associationGuidance}{' '}
                  <Link to={'/' + session.community!.slug + '/parking'}>My Parking</Link>
                </p>
              )}
              {mode === 'delete' ? (
                <p>Delete {input.plateNumber}? This removes the registered vehicle.</p>
              ) : (
                <fieldset
                  disabled={busy}
                  style={{ border: 0, padding: 0, display: 'grid', gap: 14 }}
                >
                  {(['name', 'type', 'plateNumber', 'color'] as const).map((field) => (
                    <label key={field}>
                      {
                        {
                          name: 'Vehicle name / model',
                          type: 'Vehicle type',
                          plateNumber: 'Vehicle number',
                          color: 'Color',
                        }[field]
                      }
                      <input
                        required={field === 'type' || field === 'plateNumber'}
                        value={input[field]}
                        list={field === 'type' ? 'resident-vehicle-types' : undefined}
                        disabled={associated && (field === 'type' || field === 'plateNumber')}
                        onChange={(e) => {
                          setError('');
                          setInput((v) => ({ ...v, [field]: e.target.value }));
                        }}
                      />
                    </label>
                  ))}
                  <label>
                    Attach photo (optional)
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        setError('');
                        setPhoto(e.target.files?.[0]);
                      }}
                    />
                  </label>
                  {existingPhoto && <p>Photo attached. Choose a file to replace it.</p>}
                  <datalist id="resident-vehicle-types">
                    <option value="Car" />
                    <option value="Bike" />
                    <option value="Scooter" />
                    <option value="Two Wheeler" />
                  </datalist>
                </fieldset>
              )}
              <div className="page-actions" style={{ marginTop: 20 }}>
                <button type="button" disabled={busy} onClick={() => setMode(null)}>
                  Cancel
                </button>
                <button
                  className="primary"
                  disabled={busy || (mode === 'delete' && associated)}
                  type="submit"
                >
                  {busy ? 'Saving…' : mode === 'delete' ? 'Delete Vehicle' : 'Save Vehicle'}
                </button>
              </div>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </>
  );
}
