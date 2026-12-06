import { collection, getDocsFromServer, query, where } from 'firebase/firestore';
import { call, firebase } from './firebase';
import { currentAuthority } from './actions';
import {
  parkingScope,
  slotCategory,
  assignedFlat,
  assigned,
  parkingCategory,
} from './residentParking';
import { first, str, type Row, type Session } from './models';
export async function eligibleParkingVehicles(
  session: Session,
  slot: Row,
  slots: Row[],
): Promise<Row[]> {
  const scope = parkingScope(session),
    fresh = await currentAuthority(session);
  if (JSON.stringify(parkingScope(fresh)) !== JSON.stringify(scope))
    throw Error('Your flat assignment changed. Refresh parking.');
  const data = await Promise.all(
    [
      ['userId', session.uid],
      ['flatId', scope.flatId],
    ].map(async ([field, value]) =>
      getDocsFromServer(
        query(
          collection(firebase().db, 'vehicles'),
          where('communityId', '==', scope.communityId),
          where(field, '==', value),
        ),
      ),
    ),
  );
  const unique = new Map<string, Row>();
  for (const snap of data)
    for (const doc of snap.docs) {
      const d = doc.data();
      if (
        d.communityId !== scope.communityId ||
        (str(d.flatId || d.unitId) && str(d.flatId || d.unitId) !== scope.flatId)
      )
        continue;
      if ((parkingCategory(d.vehicleType) || parkingCategory(d.type)) !== slotCategory(slot.data))
        continue;
      if (slots.some((s) => s.id !== slot.id && assigned(s.data) && s.data.vehicleId === doc.id))
        continue;
      unique.set(doc.id, { id: doc.id, data: d });
    }
  return [...unique.values()].sort((a, b) =>
    first(a.data, ['vehicleNumber']).localeCompare(first(b.data, ['vehicleNumber'])),
  );
}
export async function associateParkingVehicle(
  session: Session,
  slot: Row,
  vehicleId: string | null,
  signal?: AbortSignal,
) {
  const original = parkingScope(session),
    fresh = await currentAuthority(session);
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  if (
    JSON.stringify(parkingScope(fresh)) !== JSON.stringify(original) ||
    assignedFlat(slot.data) !== original.flatId ||
    !assigned(slot.data)
  )
    throw Error('Your parking assignment changed. Refresh parking.');
  const result = await call<{ communityId: string; flatId: string; slotId: string }>(
    'setParkingSlotVehicleAssociation',
    { slotId: slot.id, vehicleId },
  );
  if (
    result.communityId !== original.communityId ||
    result.flatId !== original.flatId ||
    result.slotId !== slot.id
  )
    throw Error('Association response could not be verified. Refresh parking.');
}
