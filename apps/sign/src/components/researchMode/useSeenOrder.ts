import { useRef } from 'react';
import { keepOrder } from '@/lib/researchMode/view';

/**
 * Orders once per `key` (a screen being opened) and then keeps it: a list must
 * not move under the reader when a score changes. New items go last.
 */
export function useSeenOrder<T>(key: string, ordered: T[], idOf: (item: T) => string): T[] {
  const seen = useRef<{ key: string; ids: string[] }>({ key: '', ids: [] });
  const isNew = seen.current.key !== key || seen.current.ids.length === 0;
  const result = isNew ? ordered : keepOrder(seen.current.ids, ordered, idOf);
  seen.current = { key, ids: result.map(idOf) };

  return result;
}
