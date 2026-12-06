import { first, str, type Data, type Row, type Session } from './models';
import { assertScope } from './policy';
export type ParkingCategory = 'Car' | 'Two Wheeler';
export function parkingCategory(value: unknown): ParkingCategory | null {
  const v = str(value).toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return v === 'car'
    ? 'Car'
    : ['two wheeler', 'twowheeler', 'bike', 'scooter'].includes(v)
      ? 'Two Wheeler'
      : null;
}
export const slotCategory = (d: Data) =>
  parkingCategory(d.slotCategory) || parkingCategory(d.slotType);
export const assignedFlat = (d: Data) => first(d, ['allocatedFlatId', 'flatId', 'unitId']);
export const hasVehicle = (d: Data) =>
  !!first(d, ['vehicleId', 'vehicleNumber', 'plateNumber', 'registrationNumber']);
export function assigned(d: Data) {
  const s = str(d.allocationStatus).toLowerCase();
  return s === 'assigned' || (!s && str(d.status).toLowerCase() === 'occupied');
}
export function parkingScope(s: Session) {
  if (s.role !== 'resident' || s.profile.role !== 'resident')
    throw Error('A resident account is required.');
  return {
    communityId: assertScope(s),
    flatId: s.profile.flatId,
    buildingId: s.profile.buildingId,
  };
}
export function parkingQueries(s: Session) {
  const c = parkingScope(s);
  return ['allocatedFlatId', 'flatId', 'unitId'].map((field) => ({
    communityId: c.communityId,
    field,
    flatId: c.flatId,
  }));
}
export function authorizedParking(s: Session, rows: Row[]) {
  const c = parkingScope(s);
  return [
    ...new Map(
      rows
        .filter(
          (r) =>
            r.data.communityId === c.communityId &&
            assignedFlat(r.data) === c.flatId &&
            assigned(r.data) &&
            ['buildingId', 'allocatedBuildingId'].every(
              (k) => !str(r.data[k]) || r.data[k] === c.buildingId,
            ),
        )
        .map((r) => [r.id, r]),
    ).values(),
  ].sort(
    (a, b) =>
      str(a.data.slotNumber).localeCompare(str(b.data.slotNumber), undefined, { numeric: true }) ||
      a.id.localeCompare(b.id),
  );
}
