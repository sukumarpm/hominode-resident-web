import { render, screen, within, fireEvent } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../session';
import { MyParking } from '../MyParking';
import { makeSession } from './fixtures';
const m = vi.hoisted(() => ({ parking: vi.fn(), rows: vi.fn() }));
vi.mock('../residentParkingAssociation', () => ({
  eligibleParkingVehicles: vi.fn(async () => [{ id: 'v3', data: { vehicleNumber: 'NEW 123' } }]),
  associateParkingVehicle: vi.fn(async () => {}),
}));
vi.mock('../residentParkingService', () => ({ useResidentParking: m.parking }));
vi.mock('../data', () => ({ useRows: m.rows }));
vi.mock('../firebase', () => ({
  firebase: () => {
    throw Error('No live Firebase');
  },
}));
const data = [
  { slotNumber: 'C-012', slotType: 'Car', vehicleId: 'v1', vehicleNumber: 'NDP 4527' },
  { slotNumber: 'TW-03', slotType: 'Scooter', vehicleNumber: '8673-XY' },
  { slotNumber: 'C-015', slotType: 'Car' },
].map((d, i) => ({ id: String(i), data: { ...d, allocationStatus: 'assigned' } }));
function mount() {
  return render(
    <MemoryRouter>
      <AuthContext
        value={{
          session: makeSession(),
          authenticated: true,
          loading: false,
          error: '',
          switchCommunity: vi.fn(),
          signOut: vi.fn(),
        }}
      >
        <MyParking />
      </AuthContext>
    </MemoryRouter>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  m.parking.mockReturnValue({ rows: data, loading: false, error: '' });
  m.rows.mockReturnValue({ rows: [], loading: false, error: '' });
});
it('renders multiple assignments, premium car and two wheeler, and accurate summaries', () => {
  mount();
  expect(screen.getAllByRole('article')).toHaveLength(3);
  const summary = screen.getByRole('region', { name: 'Parking summary' });
  expect(within(summary).getByText('Allocated Slots').parentElement).toHaveTextContent('3');
  expect(within(summary).getByText('Associated Vehicles').parentElement).toHaveTextContent('2');
  expect(screen.getAllByRole('img', { name: 'Top view car' })[0]).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'Top view two wheeler' })).toBeInTheDocument();
  expect(screen.getByText('Two Wheeler')).toBeInTheDocument();
});
it('retains Assigned without vehicle association and shows an empty bay', () => {
  mount();
  const slot = screen.getByRole('article', { name: 'Parking slot C-015' });
  expect(within(slot).getByText('Assigned')).toBeInTheDocument();
  expect(within(slot).getByText('No associated vehicle')).toBeInTheDocument();
  expect(within(slot).getByRole('img', { name: 'Top view car' })).toBeInTheDocument();
  expect(screen.queryByText('Occupied')).not.toBeInTheDocument();
  expect(screen.queryByText('Vacant')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /assign|delete|edit/i })).not.toBeInTheDocument();
});
it('links to existing Vehicles and Admin Chat without creating management functionality', () => {
  mount();
  expect(screen.getByRole('link', { name: 'Manage My Vehicles' })).toHaveAttribute(
    'href',
    '/green-valley/vehicles',
  );
  expect(screen.getByRole('link', { name: 'Admin Chat' })).toHaveAttribute(
    'href',
    '/green-valley/messages',
  );
  expect(
    screen.getByText(/Vehicle registration and changes are available in the Resident mobile app/),
  ).toBeInTheDocument();
});
it.each(['empty', 'loading', 'error'])(
  'renders %s and supports refresh without fabricated counts',
  (state) => {
    m.parking.mockReturnValue({
      rows: [],
      loading: state === 'loading',
      error: state === 'error' ? 'Permission denied' : '',
    });
    mount();
    if (state === 'empty')
      expect(
        screen.getByText(
          'No parking slots assigned to your flat yet. Please contact your Community Admin for assistance.',
        ),
      ).toBeInTheDocument();
    if (state === 'loading')
      expect(screen.getByRole('status', { name: 'Loading information' })).toBeInTheDocument();
    if (state === 'error') {
      expect(screen.getByRole('alert')).toHaveTextContent('Permission denied');
      fireEvent.click(screen.getByRole('button', { name: 'Retry parking' }));
      expect(m.parking).toHaveBeenLastCalledWith(expect.anything(), 1);
    }
  },
);

it('renders a single allocation with one associated vehicle', () => {
  m.parking.mockReturnValue({ rows: data.slice(0, 1), loading: false, error: '' });
  mount();
  expect(screen.getAllByRole('article')).toHaveLength(1);
  const summary = screen.getByRole('region', { name: 'Parking summary' });
  expect(within(summary).getByText('Allocated Slots').parentElement).toHaveTextContent('1');
  expect(within(summary).getByText('Associated Vehicles').parentElement).toHaveTextContent('1');
});

it('associates an existing vehicle through the trusted contract adapter', async () => {
  const api = await import('../residentParkingAssociation');
  mount();
  fireEvent.click(
    within(screen.getByRole('article', { name: 'Parking slot C-015' })).getByRole('button', {
      name: 'Associate Vehicle',
    }),
  );
  const select = await screen.findByRole('combobox', { name: 'Registered vehicle' });
  fireEvent.change(select, { target: { value: 'v3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save association' }));
  await (
    await import('@testing-library/react')
  ).waitFor(() =>
    expect(api.associateParkingVehicle).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: '2' }),
      'v3',
      expect.anything(),
    ),
  );
});
it('removes an association without unassigning the slot', async () => {
  const api = await import('../residentParkingAssociation');
  mount();
  fireEvent.click(
    within(screen.getByRole('article', { name: 'Parking slot C-012' })).getByRole('button', {
      name: 'Remove Association',
    }),
  );
  await (
    await import('@testing-library/react')
  ).waitFor(() =>
    expect(api.associateParkingVehicle).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: '0' }),
      null,
      expect.anything(),
    ),
  );
});
