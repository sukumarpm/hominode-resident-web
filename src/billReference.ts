/** Presentation only. Never use this label for identity, payments or idempotency. */
export function billDisplayReference(billId: string): string {
  if (!billId) return 'Reference unavailable';
  if (billId.length <= 24) return billId;

  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(billId)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  return `B-${hash.toString(36).toUpperCase().padStart(13, '0')}`;
}

export const billReferenceDescription =
  'Short display reference; not guaranteed unique. Use the full bill ID for exact identification.';
