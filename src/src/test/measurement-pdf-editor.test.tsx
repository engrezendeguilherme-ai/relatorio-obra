import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { writeFileSync } from 'node:fs';
import { MeasurementServiceEditor } from '@/components/measurement-service-editor';
import { measurementPdf } from '@/lib/measurement-export';
import { changeContracted, newCalcLine, newMeasurement, newService, setSigner, type MeasurementService } from '@/lib/measurement-model';

const service = (): MeasurementService => changeContracted({ ...newService(), group: 'PINTURA', code: 'TS40', description: 'Pintura da estrutura metalica', contracted: 115.43, price: 5.4, period: 57.8,
  calc: [{ ...newCalcLine(), label: 'Banzo superior', length: 12.5, width: 4.6 }, { ...newCalcLine(), label: 'Vão', length: 1, width: 1, deduct: true }] }, 120, 'Aditivo nº 1', '2026-12-01');

describe('Editor do serviço', () => {
  it('mostra memória de cálculo, protege o contratado e adiciona medida', () => {
    const onChange = vi.fn().mockResolvedValue(undefined);
    render(<MeasurementServiceEditor service={service()} onChange={onChange} onClose={() => {}} />);
    expect(screen.getByText('Memória de cálculo')).toBeTruthy();
    expect(screen.getByText(/Quantidade contratada — aditivos e ajustes/)).toBeTruthy();
    expect((screen.getByLabelText('Quantidade contratada') as HTMLInputElement).readOnly).toBe(true);
    expect(screen.getByText(/Aditivo nº 1/)).toBeTruthy();
    fireEvent.click(screen.getByText('Adicionar medida'));
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0](service());
    expect(next.calc).toHaveLength(3);
  });
  it('registra alteração apenas com motivo e libera o campo em serviço sem medição', () => {
    const onChange = vi.fn().mockResolvedValue(undefined);
    const fresh = { ...newService(), description: 'Reboco', contracted: 10 };
    render(<MeasurementServiceEditor service={fresh} onChange={onChange} onClose={() => {}} />);
    expect((screen.getByLabelText('Quantidade contratada') as HTMLInputElement).readOnly).toBe(false);
    fireEvent.change(screen.getByLabelText('Nova quantidade contratada'), { target: { value: '12' } });
    fireEvent.click(screen.getByText('Registrar alteração'));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Aditivo nº 2' } });
    fireEvent.click(screen.getByText('Registrar alteração'));
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('PDF da medição', () => {
  it('gera o arquivo com memória de cálculo, ajustes e assinaturas', async () => {
    let m = { ...newMeasurement(), work: 'TPS Sorriso', client: 'Infraero', contractor: 'Rezende', number: '2', services: [service()] };
    m = setSigner(setSigner(m, 'Contratada', { name: 'Guilherme Rezende', registry: 'CREA 1234' }), 'Fiscalização', { name: 'Fiscal Teste', registry: 'Mat. 99' });
    const blob = await measurementPdf(m);
    expect(blob.size).toBeGreaterThan(1000);
    const data = await new Promise<ArrayBuffer>(resolve => { const r = new FileReader(); r.onload = () => resolve(r.result as ArrayBuffer); r.readAsArrayBuffer(blob); });
    writeFileSync('/tmp/bm-test.pdf', Buffer.from(data));
  });
});
