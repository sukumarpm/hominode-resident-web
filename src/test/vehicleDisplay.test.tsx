import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ModulePage } from '../pages';
import { readPrivateImage } from '../privateImages';
import { AuthContext } from '../session';
import type { Data, Row } from '../models';
import { makeSession } from './fixtures';

const m = vi.hoisted(() => ({ rows: [] as Row[], call: vi.fn(), uid: 'resident-1' }));
vi.mock('../firebase', () => ({
  call: m.call,
  firebase: () => ({ auth: { currentUser: { uid: m.uid } } }),
}));
vi.mock('../ResidentVehicleActions', () => ({ ResidentVehicleActions: () => null }));
vi.mock('../data', async () => ({
  ...(await vi.importActual<typeof import('../data')>('../data')),
  useRows: () => ({ rows: m.rows, loading: false, error: '' }),
  useResidentV2Payments: () => ({ rows: [], loading: false, error: '' }),
}));
const id = 'a1111111-1111-4111-8111-111111111111';
const reference = `hominode-image:${id}`;
const asset = {
  assetId: id,
  provider: 'firebase',
  state: 'ready',
  feature: 'vehicles',
  communityId: 'community-1',
  ownerId: 'resident-1',
  resourceId: 'v1',
  generation: '7',
  size: 3,
  contentType: 'image/png',
};
const response = () => ({
  asset: { ...asset },
  assetId: id,
  generation: '7',
  size: 3,
  contentType: 'image/png',
  base64: 'cG5n',
});
function tree() {
  return (
    <AuthContext
      value={{
        session: makeSession(),
        loading: false,
        error: '',
        authenticated: true,
        signOut: vi.fn(),
        switchCommunity: vi.fn(),
      }}
    >
      <MemoryRouter>
        <ModulePage module="vehicles" />
      </MemoryRouter>
    </AuthContext>
  );
}
function vehicle(data: Data) {
  m.rows = [
    {
      id: 'v1',
      data: { name: 'Family Car', userId: 'resident-1', communityId: 'community-1', ...data },
    },
  ];
}
beforeEach(() => {
  m.call.mockReset().mockResolvedValue(response());
  m.uid = 'resident-1';
  vehicle({ type: 'Car', plateNumber: 'ABC 1234', color: 'Silver', photoUrl: reference });
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:authorized-vehicle');
      static revokeObjectURL = vi.fn();
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

it('displays the authorized photo and canonical fields on the card and in the popup', async () => {
  const view = render(tree());
  const card = view.container.querySelector('.module-card')!;
  expect(await screen.findByRole('img', { name: 'Family Car vehicle photo' })).toHaveAttribute(
    'src',
    'blob:authorized-vehicle',
  );
  expect(card).toHaveTextContent('Car');
  expect(card).toHaveTextContent('Registration number: ABC 1234');
  expect(card).toHaveTextContent('Color: Silver');
  fireEvent.click(card);
  const dialog = within(screen.getByRole('dialog'));
  expect(await dialog.findByRole('img', { name: 'Family Car vehicle photo' })).toHaveAttribute(
    'src',
    'blob:authorized-vehicle',
  );
  expect(dialog.getByText('Vehicle type').nextElementSibling).toHaveTextContent('Car');
  expect(dialog.getByText('Registration number').nextElementSibling).toHaveTextContent('ABC 1234');
  expect(dialog.getByText('Color').nextElementSibling).toHaveTextContent('Silver');
  expect(dialog.queryByText('Unspecified')).not.toBeInTheDocument();
  expect(m.call).toHaveBeenCalledTimes(2);
  expect(m.call).toHaveBeenCalledWith('readStorageImage', { assetId: id });
  expect(view.container.innerHTML).not.toContain(reference);
  view.unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:authorized-vehicle');
});
it.each([
  { vehicleType: 'Bike', vehicleNumber: 'LEGACY123', vehicleColor: 'Blue' },
  { vehicleType: 'Bike', registrationNumber: 'LEGACY123', colour: 'Blue' },
])('displays legacy field aliases without a photo %j', (data) => {
  vehicle(data);
  const view = render(tree());
  const card = view.container.querySelector('.module-card')!;
  expect(card).toHaveTextContent('Bike');
  expect(card).toHaveTextContent('LEGACY123');
  expect(card).toHaveTextContent('Blue');
  fireEvent.click(card);
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText('Vehicle type').nextElementSibling).toHaveTextContent('Bike');
  expect(dialog.getByText('Registration number').nextElementSibling).toHaveTextContent('LEGACY123');
  expect(dialog.getByText('Color').nextElementSibling).toHaveTextContent('Blue');
  expect(dialog.getByText('No photo attached')).toBeVisible();
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(m.call).not.toHaveBeenCalled();
});
it('prefers populated canonical fields and handles missing vehicle data', () => {
  vehicle({
    type: 'Car',
    vehicleType: 'Bike',
    plateNumber: 'CANON123',
    vehicleNumber: 'OLD123',
    color: 'Red',
    vehicleColor: 'Blue',
  });
  const view = render(tree());
  fireEvent.click(view.container.querySelector('.module-card')!);
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText('Registration number').nextElementSibling).toHaveTextContent('CANON123');
  expect(dialog.queryByText('OLD123')).not.toBeInTheDocument();
  expect(dialog.getByText('Color').nextElementSibling).toHaveTextContent('Red');
  view.unmount();
  vehicle({});
  const empty = render(tree());
  fireEvent.click(empty.container.querySelector('.module-card')!);
  expect(within(screen.getByRole('dialog')).getAllByText('Not specified')).toHaveLength(3);
  expect(m.call).not.toHaveBeenCalled();
});
it('denied private reads show a safe fallback in both surfaces', async () => {
  m.call.mockRejectedValue(Error('permission-denied private_images/secret'));
  const view = render(tree());
  await screen.findByText('Vehicle photo unavailable');
  fireEvent.click(view.container.querySelector('.module-card')!);
  await within(screen.getByRole('dialog')).findByText('Vehicle photo unavailable');
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(view.container.textContent).not.toContain('secret');
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
it('malformed references never initiate a callable read', async () => {
  vehicle({ photoUrl: 'hominode-image:invalid' });
  render(tree());
  await screen.findByText('Vehicle photo unavailable');
  expect(m.call).not.toHaveBeenCalled();
});
it.each([{ communityId: 'foreign' }, { ownerId: 'other' }, { state: 'pending' }])(
  'rejects mismatched vehicle authorization or state %j',
  async (patch) => {
    m.call.mockResolvedValue({ ...response(), asset: { ...asset, ...patch } });
    await expect(readPrivateImage(reference, makeSession())).rejects.toThrow('Image unavailable');
  },
);
it('erases a vehicle image after logout', async () => {
  const view = render(tree());
  await screen.findByRole('img');
  view.rerender(
    <AuthContext
      value={{
        session: null,
        loading: false,
        error: '',
        authenticated: false,
        signOut: vi.fn(),
        switchCommunity: vi.fn(),
      }}
    >
      <MemoryRouter>
        <ModulePage module="vehicles" />
      </MemoryRouter>
    </AuthContext>,
  );
  await waitFor(() => expect(screen.queryByRole('img')).not.toBeInTheDocument());
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:authorized-vehicle');
});
