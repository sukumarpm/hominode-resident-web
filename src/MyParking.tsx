import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Car, Info, ParkingCircle, RefreshCw } from 'lucide-react';
import { Boundary, State } from './components';
import { useRows } from './data';
import { first, str, type Session } from './models';
import { useAuth } from './session';
import { hasVehicle, assigned, parkingScope, slotCategory } from './residentParking';
import { useResidentParking } from './residentParkingService';
import { ParkingIllustration } from './ParkingIllustration';
import './myParking.css';
import { ParkingVehicleAssociation } from './ParkingVehicleAssociation';
export function MyParking() {
  const { session } = useAuth();
  if (!session) return <Boundary message="Sign in to view your parking allocations." />;
  try {
    parkingScope(session);
  } catch (e) {
    return <Boundary message={e instanceof Error ? e.message : 'Parking access unavailable.'} />;
  }
  return (
    <ParkingContent
      key={JSON.stringify([
        session.uid,
        session.community?.id,
        session.profile.flatId,
        session.profile.buildingId,
      ])}
      session={session}
    />
  );
}
function ParkingContent({ session }: { session: Session }) {
  const [revision, setRevision] = useState(0),
    resource = useResidentParking(session, revision);
  const buildings = useRows(session, 'buildings', revision),
    flats = useRows(session, 'units', revision);
  const building = buildings.rows.find(
    (r) => r.id === session.profile.buildingId && r.data.communityId === session.community!.id,
  );
  const flat = flats.rows.find(
    (r) => r.id === session.profile.flatId && r.data.communityId === session.community!.id,
  );
  const buildingLabel = building
    ? first(building.data, ['buildingName', 'name'], building.id)
    : first(session.profile.data, ['buildingName', 'buildingLabel'], session.profile.buildingId);
  const flatLabel = flat
    ? first(flat.data, ['flatLabel', 'unitLabel', 'flatNumber'], flat.id)
    : session.profile.flatLabel || session.profile.flatId;
  const base = '/' + session.community!.slug;
  const rows = resource.rows,
    ready = !resource.loading && !resource.error;
  const stats = [
    ['Allocated Slots', rows.length],
    ['Associated Vehicles', rows.filter((r) => hasVehicle(r.data)).length],
    ['Car Slots', rows.filter((r) => slotCategory(r.data) === 'Car').length],
    ['Two Wheeler Slots', rows.filter((r) => slotCategory(r.data) === 'Two Wheeler').length],
  ];
  return (
    <div className="my-parking">
      <header className="page-header">
        <div>
          <p className="eyebrow">
            <ParkingCircle size={16} /> MY PARKING
          </p>
          <h1>My Parking</h1>
          <p>View your allocated parking slots and associated vehicles.</p>
          <p className="my-parking-unit">
            {buildingLabel} · {flatLabel}
          </p>
        </div>
        <div className="page-actions">
          <Link className="primary" to={base + '/vehicles'}>
            <Car size={16} /> Manage My Vehicles
          </Link>
          <button onClick={() => setRevision((v) => v + 1)}>
            <RefreshCw size={16} /> Refresh
          </button>
        </div>
      </header>
      <section className="my-parking-summary" aria-label="Parking summary">
        {stats.map(([label, count]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{ready ? count : '—'}</strong>
          </div>
        ))}
      </section>
      <h2>Your Parking Slots</h2>
      <State
        resource={resource}
        empty="No parking slots assigned to your flat yet. Please contact your Community Admin for assistance."
      >
        <div className="my-parking-grid">
          {rows.map(({ id, data: d }) => (
            <article
              className="my-parking-card card"
              key={id}
              aria-label={'Parking slot ' + str(d.slotNumber)}
            >
              <header>
                <h3>
                  <ParkingCircle size={22} />
                  {str(d.slotNumber) || id}
                </h3>
                <span className="my-parking-assigned">Assigned</span>
              </header>
              <div className="my-parking-card-body">
                <ParkingIllustration category={slotCategory(d)} hasVehicle={assigned(d)} />
                <dl>
                  <div>
                    <dt>Parking Type</dt>
                    <dd>{slotCategory(d) || 'Category unavailable'}</dd>
                  </div>
                  <div>
                    <dt>Building</dt>
                    <dd>{buildingLabel}</dd>
                  </div>
                  <div>
                    <dt>Flat / Unit</dt>
                    <dd>{flatLabel}</dd>
                  </div>
                  <div className="my-parking-vehicle">
                    <dt>Associated Vehicle</dt>
                    <dd>
                      {hasVehicle(d)
                        ? first(
                            d,
                            ['vehicleNumber', 'plateNumber', 'registrationNumber'],
                            'Registration unavailable',
                          )
                        : 'No associated vehicle'}
                    </dd>
                  </div>
                </dl>
                <ParkingVehicleAssociation
                  session={session}
                  slot={{ id, data: d }}
                  slots={rows}
                  onDone={() => setRevision((v) => v + 1)}
                />
              </div>
            </article>
          ))}
        </div>
      </State>
      {resource.error && <button onClick={() => setRevision((v) => v + 1)}>Retry parking</button>}
      <aside className="my-parking-info">
        <Info size={22} />
        <div>
          <p>
            Parking allocations are managed by your Community Admin. For allocation changes, please
            contact your Community Admin.
          </p>
          <p>
            Add, edit, or delete your vehicles using Manage My Vehicles. Remove the parking
            association before deleting a vehicle or changing its registration or type.
          </p>
        </div>
        <Link to={base + '/messages'}>Admin Chat</Link>
      </aside>
    </div>
  );
}
