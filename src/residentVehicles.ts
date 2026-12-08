import {
  addDoc,
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { uploadVehiclePhoto } from './vehiclePhoto';
import { currentAuthority } from './actions';
import { firebase } from './firebase';
import { parkingScope, assigned } from './residentParking';
import { first, type Row, type Session } from './models';
export const associationGuidance =
  'Remove the parking association in My Parking before deleting this vehicle or changing its registration or type.';
export interface VehicleInput {
  name: string;
  type: string;
  plateNumber: string;
  color: string;
}
export function vehicleInput(d: Row['data'] = {}): VehicleInput {
  return {
    name: first(d, ['name']),
    type: first(d, ['vehicleType', 'type']),
    plateNumber: first(d, ['vehicleNumber', 'plateNumber', 'registrationNumber']),
    color: first(d, ['color']),
  };
}
export function validateVehicle(input: VehicleInput): VehicleInput {
  const d = Object.fromEntries(
    Object.entries(input).map(([k, v]) => [k, v.trim()]),
  ) as unknown as VehicleInput;
  if (!d.type) throw Error('Vehicle type is required.');
  if (!d.plateNumber) throw Error('Vehicle number is required.');
  return { ...d, name: d.name || 'Vehicle', color: d.color || 'N/A' };
}
export function canManageVehicle(s: Session, row: Row): boolean {
  return (
    s.role === 'resident' && row.data.communityId === s.community?.id && row.data.userId === s.uid
  );
}
async function authority(s: Session, signal?: AbortSignal) {
  const original = parkingScope(s),
    fresh = await currentAuthority(s);
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  if (JSON.stringify(parkingScope(fresh)) !== JSON.stringify(original))
    throw Error('Your flat assignment changed. Refresh this page.');
  return original;
}
export async function vehicleManagementContext(s: Session, id: string, signal?: AbortSignal) {
  const scope = await authority(s, signal),
    snapshot = await getDocFromServer(doc(firebase().db, 'vehicles', id));
  const row = { id, data: snapshot.data() || {} };
  if (!snapshot.exists() || !canManageVehicle(s, row))
    throw Error('Only the vehicle owner can manage this vehicle.');
  // Three P3 queries remain constrained to the current authorized flat.
  const reads = await Promise.all(
    ['allocatedFlatId', 'flatId', 'unitId'].map((field) =>
      getDocsFromServer(
        query(
          collection(firebase().db, 'parkingSlots'),
          where('communityId', '==', scope.communityId),
          where(field, '==', scope.flatId),
        ),
      ),
    ),
  );
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  return {
    row,
    associated: reads.some((snap) =>
      snap.docs.some((d) => d.data().vehicleId === id && assigned(d.data())),
    ),
  };
}
export async function createResidentVehicle(
  s: Session,
  input: VehicleInput,
  signal?: AbortSignal,
  photo?: File,
) {
  const draft = validateVehicle(input),
    scope = await authority(s, signal);
  const ref = photo ? doc(collection(firebase().db, 'vehicles')) : null;
  const photoUrl = photo && ref ? await uploadVehiclePhoto(s, ref.id, photo, signal) : null;
  if (photo) await authority(s, signal);
  const data = {
    ...draft,
    userId: s.uid,
    communityId: scope.communityId,
    flatId: scope.flatId,
    buildingId: scope.buildingId,
    photoUrl,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (ref) {
    await setDoc(ref, data);
    return ref;
  }
  return addDoc(collection(firebase().db, 'vehicles'), data);
}
export async function changeResidentVehicle(
  s: Session,
  id: string,
  input: VehicleInput | null,
  signal?: AbortSignal,
  photo?: File,
) {
  const draft = input ? validateVehicle(input) : null,
    context = await vehicleManagementContext(s, id, signal);
  await authority(s, signal);
  if (
    context.associated &&
    (!draft ||
      draft.type !== vehicleInput(context.row.data).type ||
      draft.plateNumber !== vehicleInput(context.row.data).plateNumber)
  )
    throw Error(associationGuidance);
  const photoUrl = draft && photo ? await uploadVehiclePhoto(s, id, photo, signal) : undefined;
  if (photo) await authority(s, signal);
  try {
    await runTransaction(firebase().db, async (transaction) => {
      const ref = doc(firebase().db, 'vehicles', id),
        snapshot = await transaction.get(ref),
        data = snapshot.data() || {};
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (!snapshot.exists() || !canManageVehicle(s, { id, data }))
        throw Error('Only the vehicle owner can manage this vehicle.');
      if (!draft) {
        transaction.delete(ref);
        return;
      }
      const before = vehicleInput(data);
      const patch: Record<string, unknown> = {
        ...(photoUrl ? { photoUrl } : {}),
        name: draft.name,
        color: draft.color,
        updatedAt: serverTimestamp(),
      };
      if (draft.type !== before.type) {
        patch.type = draft.type;
        if ('vehicleType' in data) patch.vehicleType = draft.type;
      }
      if (draft.plateNumber !== before.plateNumber) {
        patch.plateNumber = draft.plateNumber;
        if ('vehicleNumber' in data) patch.vehicleNumber = draft.plateNumber;
        if ('registrationNumber' in data) patch.registrationNumber = draft.plateNumber;
      }
      transaction.update(ref, patch);
    });
  } catch (e) {
    if (e && typeof e === 'object' && 'code' in e && String(e.code).includes('permission-denied'))
      throw Error('Vehicle change was denied. ' + associationGuidance);
    throw e;
  }
}
