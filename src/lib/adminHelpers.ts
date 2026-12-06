import { useCallback, useEffect, useState } from 'react';

/** Shared helpers for the Admin page. */

/** One phone screen: fills the space under the console tabs, no scrolling. */
export const SCREEN = 'flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-3';

export const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    fn()
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((e) => setError(errMsg(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(reload, [reload]);
  return { data, error, reload };
}

