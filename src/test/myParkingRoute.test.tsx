import { render, screen, act } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { App } from '../App';
import { AuthContext } from '../session';
import { makeSession } from './fixtures';
vi.mock('../firebase', () => ({
  call: vi.fn(async () => ({
    communityId: 'community-1',
    slug: 'green-valley',
    name: 'Green Valley',
  })),
  firebase: () => {
    throw Error('No live Firebase');
  },
}));
vi.mock('../residentParkingService', () => ({
  useResidentParking: () => ({ rows: [], loading: false, error: '' }),
}));
vi.mock('../data', async () => ({
  ...(await vi.importActual<typeof import('../data')>('../data')),
  useRows: () => ({ rows: [], loading: false, error: '' }),
  useResidentV2Payments: () => ({ rows: [], loading: false, error: '' }),
  useApartmentImages: () => ({ rows: [], loading: false, error: '' }),
}));
it('routes My Parking inside the existing shell and preserves the vehicle list', async () => {
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <AuthContext
            value={{
              session: makeSession(),
              loading: false,
              error: '',
              authenticated: true,
              switchCommunity: vi.fn(),
              signOut: vi.fn(),
            }}
          >
            <App />
          </AuthContext>
        ),
      },
    ],
    { initialEntries: ['/green-valley/parking'] },
  );
  render(<RouterProvider router={router} />);
  expect(await screen.findByRole('heading', { name: 'My Parking', level: 1 })).toBeInTheDocument();
  const shell = screen.getByTestId('app-shell');
  expect(
    screen
      .getAllByRole('link', { name: 'My Parking' })
      .some((l) => l.getAttribute('href') === '/green-valley/parking'),
  ).toBe(true);
  await act(() => router.navigate('/green-valley/vehicles'));
  expect(await screen.findByRole('heading', { name: 'Vehicles', level: 1 })).toBeInTheDocument();
  expect(screen.getByTestId('app-shell')).toBe(shell);
});
