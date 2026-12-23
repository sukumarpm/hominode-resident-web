import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { ModulePage } from '../pages';
import { AuthContext } from '../session';
import { makeSession } from './fixtures';
import type { Data } from '../models';
const mocks = vi.hoisted(() => ({
  listeners: [] as { next: (value: unknown) => void; error: (error: Error) => void }[],
  where: vi.fn(),
  update: vi.fn(),
}));
vi.mock('../firebase', () => ({ firebase: () => ({ db: {} }), call: vi.fn() }));
vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('firebase/firestore')>()),
  collection: vi.fn(),
  doc: vi.fn(),
  query: vi.fn(),
  where: mocks.where,
  onSnapshot: vi.fn((_query, next, error) => {
    mocks.listeners.push({ next, error });
    return vi.fn();
  }),
}));
vi.mock('../actions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../actions')>()),
  residentNotificationDestination: vi.fn(async () => 'details'),
  updateScoped: mocks.update,
}));
const notice = (eventType: string, deliveryStatus = 'sent'): Data => ({
  communityId: 'community-1',
  recipientId: 'resident-1',
  audience: 'resident',
  role: 'resident',
  appId: 'resident',
  type: 'visitor',
  eventType,
  title: eventType === 'visitor_approved' ? 'Visitor approved' : 'Visitor rejected',
  message:
    eventType === 'visitor_approved'
      ? 'Guest was approved to visit.'
      : 'Guest’s visit request was rejected.',
  isRead: false,
  deliveryStatus,
  sourceEntityId: 'visitor-1',
  data: { visitorId: 'visitor-1', status: 'approved' },
  createdAt: new Date('2026-11-16T08:00:00Z'),
});
function mount() {
  const session = makeSession();
  render(
    <AuthContext
      value={{
        session,
        loading: false,
        error: '',
        authenticated: true,
        signOut: vi.fn(),
        switchCommunity: vi.fn(),
      }}
    >
      <MemoryRouter>
        <ModulePage module="notifications" />
      </MemoryRouter>
    </AuthContext>,
  );
}
function emit(...rows: Data[]) {
  act(() =>
    mocks.listeners
      .at(-1)!
      .next({ docs: rows.map((data, i) => ({ id: `notification-${i}`, data: () => data })) }),
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.listeners = [];
  mocks.update.mockResolvedValue(undefined);
});
it.each(['visitor_approved', 'visitor_rejected'])(
  'shows %s in the existing inbox and detail',
  async (eventType) => {
    mount();
    for (const [field, value] of Object.entries({
      communityId: 'community-1',
      recipientId: 'resident-1',
      audience: 'resident',
      role: 'resident',
      appId: 'resident',
    }))
      expect(mocks.where).toHaveBeenCalledWith(field, '==', value);
    emit(notice(eventType));
    const title = eventType === 'visitor_approved' ? 'Visitor approved' : 'Visitor rejected';
    fireEvent.click(screen.getByRole('button', { name: new RegExp(title) }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(title);
    fireEvent.click(screen.getByRole('button', { name: 'Mark as read' }));
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'resident-1' }),
      'notifications',
      'notification-0',
      {},
    );
  },
);
it.each(['no_devices', 'failed'])(
  'retains in-app visitor notifications when push is %s',
  (deliveryStatus) => {
    mount();
    emit(notice('visitor_approved', deliveryStatus));
    expect(screen.getByRole('button', { name: /Visitor approved/ })).toBeInTheDocument();
  },
);
it('filters other recipients, communities, Admin audiences and incompatible appIds', () => {
  mount();
  emit(
    { ...notice('visitor_approved'), recipientId: 'other' },
    { ...notice('visitor_approved'), communityId: 'foreign' },
    { ...notice('visitor_approved'), audience: 'admin', role: 'admin', appId: 'admin' },
    { ...notice('visitor_approved'), appId: 'admin' },
  );
  expect(screen.queryByRole('button', { name: /Visitor approved/ })).not.toBeInTheDocument();
});
