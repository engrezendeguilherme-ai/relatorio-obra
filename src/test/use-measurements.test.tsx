import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { measurementsOptions, useMeasurements } from '@/hooks/use-measurements';
import { newMeasurement, type Measurement } from '@/lib/measurement-model';

const storage = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock('@/lib/cloud-store', () => storage);
describe('Salvamento de medições entre telas', () => {
  beforeEach(() => { storage.get.mockReset(); storage.set.mockReset(); storage.set.mockResolvedValue(undefined); });
  it('mantém boletins e fotos na lista ao sair, voltar e criar outro boletim', async () => {
    let durable: Measurement[] = [];
    storage.get.mockImplementation(async () => durable);
    storage.set.mockImplementation(async (_key: string, value: Measurement[]) => { durable = value; });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(measurementsOptions('account').queryKey, []);
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const one = renderHook(() => useMeasurements('account'), { wrapper });
    const bulletin = { ...newMeasurement(), work: 'Obra com fotos', notes: 'Registro protegido' };
    await act(async () => { await one.result.current.save(bulletin); });
    one.unmount();
    const two = renderHook(() => useMeasurements('account'), { wrapper });
    await waitFor(() => expect(two.result.current.measurements).toEqual([bulletin]));
    const next = newMeasurement();
    await act(async () => { await two.result.current.save(next); });
    expect(durable).toEqual([bulletin, next]);
    expect(client.getQueryData(measurementsOptions('account').queryKey)).toEqual(durable);
    two.unmount(); client.clear();
  });
  it('uma leitura antiga em andamento não substitui edições pendentes', async () => {
    let resolve: (value: Measurement[]) => void = () => {};
    storage.get.mockImplementation(() => new Promise<Measurement[]>(done => { resolve = done; }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(measurementsOptions('account').queryKey, []);
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useMeasurements('account'), { wrapper });
    const bulletin = newMeasurement();
    await act(async () => { await hook.result.current.save(bulletin); resolve([]); });
    expect(hook.result.current.measurements).toEqual([bulletin]);
    expect(client.getQueryData(measurementsOptions('account').queryKey)).toEqual([bulletin]);
    hook.unmount(); client.clear();
  });
});