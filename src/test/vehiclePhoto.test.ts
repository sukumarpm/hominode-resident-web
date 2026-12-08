import { beforeEach, expect, it, vi } from 'vitest';
import { uploadVehiclePhoto } from '../vehiclePhoto';
import { makeSession } from './fixtures';
const m = vi.hoisted(() => ({ call: vi.fn(), upload: vi.fn(), uid: 'resident-1' }));
vi.mock('../firebase', () => ({
  call: m.call,
  firebase: () => ({
    auth: { currentUser: { uid: m.uid } },
    storage: { app: { options: { storageBucket: 'demo.appspot.com' } } },
  }),
}));
vi.mock('firebase/storage', () => ({
  ref: (_: unknown, path: string) => path,
  uploadBytesResumable: m.upload,
}));
const id = 'a1111111-1111-4111-8111-111111111111';
const pending = {
  assetId: id,
  provider: 'firebase',
  bucket: 'demo.appspot.com',
  state: 'pending',
  communityId: 'community-1',
  ownerId: 'resident-1',
  feature: 'vehicles',
  resourceId: 'v1',
  contentType: 'image/png',
  size: 3,
  storagePath: `resident_images/community-1/resident-1/vehicles/${id}.png`,
};
const ready = {
  ...pending,
  state: 'ready',
  generation: '9',
  sha256: 'a'.repeat(64),
  storagePath: `private_images/community-1/resident-1/vehicles/${id}.png`,
};
const file = () => new File(['png'], 'car.png', { type: 'image/png' });
beforeEach(() => {
  vi.clearAllMocks();
  m.uid = 'resident-1';
  m.call.mockImplementation(async (name) =>
    name === 'prepareStorageImageUpload' ? pending : ready,
  );
  m.upload.mockImplementation(() => Object.assign(Promise.resolve({}), { cancel: vi.fn() }));
});
it('reserves, uploads private metadata, verifies and returns a server reference', async () => {
  const photo = file();
  expect(await uploadVehiclePhoto(makeSession(), 'v1', photo)).toBe(`hominode-image:${id}`);
  expect(m.call.mock.calls.map((a) => a[0])).toEqual([
    'prepareStorageImageUpload',
    'completeStorageImageUpload',
  ]);
  expect(m.upload).toHaveBeenCalledWith(
    pending.storagePath,
    photo,
    expect.objectContaining({
      contentType: 'image/png',
      cacheControl: 'private, no-store',
      customMetadata: {
        assetId: id,
        communityId: 'community-1',
        ownerId: 'resident-1',
        feature: 'vehicles',
        resourceId: 'v1',
      },
    }),
  );
});
it.each([
  new File(['x'], 'bad.gif', { type: 'image/gif' }),
  new File([], 'empty.png', { type: 'image/png' }),
  new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }),
])('rejects invalid files before reservation', async (photo) => {
  await expect(uploadVehiclePhoto(makeSession(), 'v1', photo)).rejects.toThrow('Choose a JPEG');
  expect(m.call).not.toHaveBeenCalled();
});
it('rejects mismatched reservation ownership before writing', async () => {
  m.call.mockResolvedValue({ ...pending, ownerId: 'other' });
  await expect(uploadVehiclePhoto(makeSession(), 'v1', file())).rejects.toThrow('reservation');
  expect(m.upload).not.toHaveBeenCalled();
});
it('propagates upload and verification failures without returning a reference', async () => {
  m.upload.mockReturnValueOnce(Promise.reject(Error('Upload denied')));
  await expect(uploadVehiclePhoto(makeSession(), 'v1', file())).rejects.toThrow('Upload denied');
  expect(m.call).toHaveBeenCalledTimes(1);
  m.call.mockImplementation(async (name) =>
    name === 'prepareStorageImageUpload' ? pending : { ...ready, resourceId: 'foreign' },
  );
  await expect(uploadVehiclePhoto(makeSession(), 'v1', file())).rejects.toThrow(
    'verification failed',
  );
});
it('rejects a changed login and an aborted save', async () => {
  m.uid = 'other';
  await expect(uploadVehiclePhoto(makeSession(), 'v1', file())).rejects.toThrow('session changed');
  const abort = new AbortController();
  abort.abort();
  await expect(uploadVehiclePhoto(makeSession(), 'v1', file(), abort.signal)).rejects.toThrow(
    'Cancelled',
  );
  expect(m.call).not.toHaveBeenCalled();
});
