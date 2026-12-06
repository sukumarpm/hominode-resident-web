import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { firebase } from './firebase';
import { type Resource } from './data';
import { type Row, type Session } from './models';
import { authorizedParking, parkingQueries, parkingScope } from './residentParking';
const loading: Resource = { rows: [], loading: true, error: '' };
/** P3's three flat-scoped reads; household access never depends on the vehicle owner's UID. */
export function watchResidentParking(session: Session, publish: (r: Resource) => void): () => void {
  const specs = parkingQueries(session),
    parts = new Map<string, Row[]>();
  let active = true,
    failed = false;
  const stops: (() => void)[] = [];
  const fail = (e: unknown) => {
    if (!active || failed) return;
    failed = true;
    publish({
      rows: [],
      loading: false,
      error:
        e instanceof Error ? e.message : 'Unable to load your parking allocations. Please retry.',
    });
  };
  try {
    for (const spec of specs) {
      stops.push(
        onSnapshot(
          query(
            collection(firebase().db, 'parkingSlots'),
            where('communityId', '==', spec.communityId),
            where(spec.field, '==', spec.flatId),
          ),
          (snap) => {
            if (!active || failed) return;
            parts.set(
              spec.field,
              snap.docs.map((d) => ({ id: d.id, data: d.data() })),
            );
            if (parts.size === specs.length)
              publish({
                rows: authorizedParking(session, [...parts.values()].flat()),
                loading: false,
                error: '',
              });
          },
          fail,
        ),
      );
    }
  } catch (e) {
    fail(e);
  }
  return () => {
    active = false;
    stops.forEach((stop) => stop());
    parts.clear();
  };
}
export function useResidentParking(session: Session, revision = 0): Resource {
  const scope = parkingScope(session),
    key = JSON.stringify([session.uid, scope, revision]);
  const [state, setState] = useState<{ key: string; resource: Resource }>({
    key: '',
    resource: loading,
  });
  useEffect(() => {
    let active = true;
    const stop = watchResidentParking(session, (resource) => {
      if (active) setState({ key, resource });
    });
    return () => {
      active = false;
      stop();
    };
  }, [session, key]);
  return state.key === key ? state.resource : loading;
}
