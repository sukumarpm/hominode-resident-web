import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { makeSession } from './fixtures';
import { authorizedParking, parkingQueries } from '../residentParking';
import { useResidentParking, watchResidentParking } from '../residentParkingService';
const m = vi.hoisted(() => ({
  call: vi.fn(), get: vi.fn(),
  listeners: [] as {
    next: (v: unknown) => void;
    error: (e: Error) => void;
    stop: ReturnType<typeof vi.fn>;
    q: unknown;
  }[],
}));
vi.mock('../firebase', () => ({ firebase: () => ({ db: {} }), call:m.call }));
vi.mock('../actions',()=>({currentAuthority:async(s:unknown)=>s}));
vi.mock('firebase/firestore', () => ({
  getDocsFromServer:m.get,
  collection: (_db: unknown, c: string) => c,
  query: (...args: unknown[]) => args,
  where: (...args: unknown[]) => args,
  onSnapshot: (q: unknown, next: (v: unknown) => void, error: (e: Error) => void) => {
    const l = { q, next, error, stop: vi.fn() };
    m.listeners.push(l);
    return l.stop;
  },
}));
const d = {
  communityId: 'community-1',
  buildingId: 'tower-1',
  allocatedFlatId: 'unit-1',
  allocationStatus: 'assigned',
  slotNumber: 'C-01',
};
const snap = (data = d, id = 's') => ({ docs: [{ id, data: () => data }] });
beforeEach(() => {
  m.listeners = [];
});
it('constructs only community-and-flat constrained P3 queries for household members', () => {
  const s = makeSession(),
    member = { ...s, uid: 'household-member', profile: { ...s.profile, uid: 'household-member' } };
  expect(parkingQueries(s)).toEqual(parkingQueries(member));
  const stop = watchResidentParking(member, () => {});
  expect(m.listeners.map((l) => l.q)).toEqual(
    ['allocatedFlatId', 'flatId', 'unitId'].map((field) => [
      'parkingSlots',
      ['communityId', '==', 'community-1'],
      [field, '==', 'unit-1'],
    ]),
  );
  stop();
  expect(m.listeners.every((l) => l.stop.mock.calls.length === 1)).toBe(true);
});
it('waits for all three snapshots, deduplicates, and accepts household slots owned by someone else', () => {
  const publish = vi.fn();
  watchResidentParking(makeSession(), publish);
  m.listeners[0].next(snap({ ...d, userId: 'different-household-member' } as typeof d));
  expect(publish).not.toHaveBeenCalled();
  m.listeners[1].next(snap());
  m.listeners[2].next(snap());
  expect(publish).toHaveBeenLastCalledWith({
    loading: false,
    error: '',
    rows: [{ id: 's', data: d }],
  });
});
it('removes unassigned, cross-flat, cross-community, conflicting and cross-building documents', () => {
  const rows = [
    d,
    { ...d, allocatedFlatId: 'other' },
    { ...d, communityId: 'other' },
    { ...d, buildingId: 'other' },
    { ...d, allocationStatus: 'unassigned', status: 'occupied' },
    { ...d, allocatedFlatId: 'other', flatId: 'unit-1' },
  ].map((data, i) => ({ id: String(i), data }));
  expect(authorizedParking(makeSession(), rows).map((r) => r.id)).toEqual(['0']);
});
it('supports legacy flatId/unitId and occupied status without rendering that terminology', () => {
  expect(
    authorizedParking(makeSession(), [
      {
        id: 'legacy',
        data: {
          communityId: 'community-1',
          unitId: 'unit-1',
          status: 'occupied',
          slotType: 'Scooter',
        },
      },
    ]),
  ).toHaveLength(1);
});
it('fails closed on any listener error and ignores subsequent snapshots', () => {
  const publish = vi.fn();
  watchResidentParking(makeSession(), publish);
  m.listeners.forEach((l) => l.next(snap()));
  m.listeners[1].error(Error('Permission denied'));
  expect(publish).toHaveBeenLastCalledWith({
    loading: false,
    error: 'Permission denied',
    rows: [],
  });
  const count = publish.mock.calls.length;
  m.listeners[0].next(snap());
  expect(publish).toHaveBeenCalledTimes(count);
});
it('clears old data synchronously on flat changes and ignores callbacks after unmount', () => {
  const s = makeSession(),
    view = renderHook(({ session }) => useResidentParking(session), {
      initialProps: { session: s },
    });
  act(() => m.listeners.forEach((l) => l.next(snap())));
  expect(view.result.current.rows).toHaveLength(1);
  const previous = [...m.listeners];
  view.rerender({ session: { ...s, profile: { ...s.profile, flatId: 'new-flat' } } });
  expect(view.result.current).toEqual({ loading: true, error: '', rows: [] });
  expect(previous.every((l) => l.stop.mock.calls.length === 1)).toBe(true);
  view.unmount();
  act(() => previous.forEach((l) => l.next(snap())));
  expect(m.listeners.every((l) => l.stop.mock.calls.length === 1)).toBe(true);
});
it('rejects Admin and mismatched community access before subscribing', () => {
  expect(() => watchResidentParking(makeSession('admin'), () => {})).toThrow(/resident/);
  const s = makeSession();
  expect(() =>
    watchResidentParking({ ...s, community: { ...s.community!, id: 'foreign' } }, () => {}),
  ).toThrow();
  expect(m.listeners).toHaveLength(0);
});

it('uses the Resident association callable contract for replacement and removal',async()=>{
 const {associateParkingVehicle}=await import('../residentParkingAssociation');
 m.call.mockResolvedValue({communityId:'community-1',flatId:'unit-1',slotId:'s'});
 for(const vehicleId of ['v1',null]){await associateParkingVehicle(makeSession(),{id:'s',data:d},vehicleId);expect(m.call).toHaveBeenLastCalledWith('setParkingSlotVehicleAssociation',{slotId:'s',vehicleId});}
});
it('filters eligible registered vehicles by category and existing associations',async()=>{
 const {eligibleParkingVehicles}=await import('../residentParkingAssociation');
 m.get.mockResolvedValue({docs:[{id:'free',data:()=>({communityId:'community-1',flatId:'unit-1',vehicleType:'Car'})},{id:'bike',data:()=>({communityId:'community-1',flatId:'unit-1',vehicleType:'Scooter'})},{id:'used',data:()=>({communityId:'community-1',flatId:'unit-1',vehicleType:'Car'})}]});
 const rows=await eligibleParkingVehicles(makeSession(),{id:'s',data:{...d,slotType:'Car'}},[{id:'other',data:{...d,vehicleId:'used'}}]);expect(rows.map(r=>r.id)).toEqual(['free']);
});
