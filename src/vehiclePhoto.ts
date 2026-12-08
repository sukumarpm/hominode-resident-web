import { ref, uploadBytesResumable } from 'firebase/storage';
import { call, firebase } from './firebase';
import type { Session } from './models';

const extensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
type Asset = Record<string, unknown>;
export async function uploadVehiclePhoto(
  session: Session,
  vehicleId: string,
  file: File,
  signal?: AbortSignal,
  feature: 'vehicles' | 'facility_payment' | 'facility_refund' = 'vehicles',
): Promise<string> {
  if (!extensions[file.type] || file.size < 1 || file.size > 10 * 1024 * 1024)
    throw Error('Choose a JPEG, PNG or WebP photo no larger than 10 MB.');
  const checkSession = () => {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    if (firebase().auth.currentUser?.uid !== session.uid)
      throw Error('Your upload session changed. Please sign in again.');
  };
  checkSession();
  const pending = await call<Asset>('prepareStorageImageUpload', {
    feature,
    resourceId: vehicleId,
    contentType: file.type,
    size: file.size,
  });
  checkSession();
  const bucket = firebase().storage.app.options.storageBucket;
  if (
    !uuid.test(String(pending.assetId)) ||
    pending.state !== 'pending' ||
    pending.provider !== 'firebase' ||
    pending.bucket !== bucket ||
    pending.ownerId !== session.uid ||
    pending.communityId !== session.community?.id ||
    pending.feature !== feature ||
    pending.resourceId !== vehicleId ||
    pending.contentType !== file.type ||
    pending.size !== file.size ||
    pending.storagePath !==
      `resident_images/${pending.communityId}/${session.uid}/${feature}/${pending.assetId}.${extensions[file.type]}`
  )
    throw Error('Invalid vehicle photo reservation.');
  const task = uploadBytesResumable(ref(firebase().storage, String(pending.storagePath)), file, {
    contentType: file.type,
    cacheControl: 'private, no-store',
    customMetadata: Object.fromEntries(
      ['assetId', 'communityId', 'ownerId', 'feature', 'resourceId'].map((k) => [
        k,
        String(pending[k]),
      ]),
    ),
  });
  const cancel = () => {
    task.cancel();
  };
  signal?.addEventListener('abort', cancel);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          task.cancel();
          reject(Error('Photo upload timed out.'));
        }, 60_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
  checkSession();
  const ready = await call<Asset>('completeStorageImageUpload', { assetId: pending.assetId });
  checkSession();
  if (
    ready.state !== 'ready' ||
    [
      'assetId',
      'provider',
      'bucket',
      'communityId',
      'ownerId',
      'feature',
      'resourceId',
      'contentType',
      'size',
    ].some((k) => ready[k] !== pending[k]) ||
    ready.storagePath !==
      `private_images/${ready.communityId}/${session.uid}/${feature}/${ready.assetId}.${extensions[file.type]}` ||
    !/^[0-9]+$/.test(String(ready.generation)) ||
    !/^[0-9a-f]{64}$/.test(String(ready.sha256))
  )
    throw Error('Vehicle photo verification failed.');
  return `hominode-image:${ready.assetId}`;
}
