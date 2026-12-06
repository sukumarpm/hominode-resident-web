// Synthetic P4C fixtures only; this adapter performs no Firebase operations.
import type { Session } from '../src/models';
import { authorizedParking } from '../src/residentParking';
export function useResidentParking(session: Session) {
  const state = new URLSearchParams(location.search).get('state');
  if (state === 'error')
    return {
      rows: [],
      loading: false,
      error: 'Parking information could not be loaded. Please retry.',
    };
  if (state === 'loading') return { rows: [], loading: true, error: '' };
  const slots =
    state === 'empty'
      ? []
      : [
          { slotNumber: 'C-012', slotCategory: 'Car', vehicleId: 'v1', vehicleNumber: 'NDP 4527' },
          { slotNumber: 'TW-03', slotType: 'Scooter', vehicleId: 'v2', vehicleNumber: '8673-XY' },
          { slotNumber: 'C-015', slotType: 'Car' },
        ];
  return {
    loading: false,
    error: '',
    rows: authorizedParking(
      session,
      slots.map((d, i) => ({
        id: 'slot-' + i,
        data: {
          ...d,
          communityId: session.community!.id,
          buildingId: session.profile.buildingId,
          allocatedFlatId: session.profile.flatId,
          allocationStatus: 'assigned',
        },
      })),
    ),
  };
}
