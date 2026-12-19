import { useEffect, useRef, useState } from 'react';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { get, set } from '@/lib/cloud-store';
import type { Measurement } from '@/lib/measurement-model';

const KEY = 'service-measurements-v1';
export const measurementsOptions = (accountId: string) => queryOptions({
  queryKey: ['measurements', accountId], queryFn: async ({ signal }) => {
    const data = await get<Measurement[]>(KEY) ?? [];
    signal.throwIfAborted();
    return data;
  }, staleTime: 0,
});
export function useMeasurements(accountId: string) {
  const client = useQueryClient();
  const { data } = useSuspenseQuery(measurementsOptions(accountId));
  const [measurements, setMeasurements] = useState(data);
  const ref = useRef(data), queue = useRef(Promise.resolve()), revision = useRef(0);
  const [status, setStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [error, setError] = useState('');
  useEffect(() => {
    if (revision.current === 0) { ref.current = data; setMeasurements(data); }
  }, [data]);
  function persist(next: Measurement[]) {
    ref.current = next; setMeasurements(next); setStatus('saving'); setError('');
    const version = ++revision.current;
    const queryKey = measurementsOptions(accountId).queryKey;
    void client.cancelQueries({ queryKey });
    client.setQueryData(queryKey, next);
    const pending = queue.current.catch(() => {}).then(() => set(KEY, next));
    queue.current = pending;
    void pending.then(() => { if (version === revision.current) { client.setQueryData(queryKey, next); setStatus('saved'); } }).catch(() => {
      if (version === revision.current) { setStatus('error'); setError('Não foi possível salvar no aparelho. Não feche a página; tente salvar novamente ou exporte uma cópia.'); }
    });
    return pending;
  }
  function save(m: Measurement) {
    const exists = ref.current.some(x => x.id === m.id);
    return persist(exists ? ref.current.map(x => x.id === m.id ? m : x) : [...ref.current, m]);
  }
  function update(id: string, change: (m: Measurement) => Measurement) {
    const current = ref.current.find(m => m.id === id);
    return current ? save(change(current)) : Promise.reject(new Error('Boletim não encontrado.'));
  }
  return { measurements, save, update, remove: (id: string) => persist(ref.current.filter(m => m.id !== id)), status, error, retry: () => persist(ref.current) };
}