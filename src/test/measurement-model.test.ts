import { describe, expect, it } from 'vitest';
import { measurementSuggestions, measurementPieces, removeMeasurementPlan, measurementTotals, newMeasurement, newService, nextMeasurement, serviceTotals, validateMeasurement, validateService } from '@/lib/measurement-model';

describe('Medição de serviços', () => {
  it('reúne grupos e descrições de todos os boletins sem vazios ou duplicatas', () => {
    const measurements = [
      { ...newMeasurement(), services: [{ ...newService(), group: ' Casa de Força ', description: 'Pintura' }, newService()] },
      { ...newMeasurement(), services: [{ ...newService(), group: 'casa de força', description: ' pintura ' }, { ...newService(), group: 'Outros', description: 'Alvenaria' }] },
    ];
    const original = structuredClone(measurements);
    expect(measurementSuggestions(measurements)).toEqual({ groups: ['Casa de Força', 'Outros'], descriptions: ['Alvenaria', 'Pintura'] });
    expect(measurements).toEqual(original);
    measurements[1]!.services.push({ ...newService(), group: 'Cobertura', description: 'Soldagem' });
    expect(measurementSuggestions(measurements).descriptions).toContain('Soldagem');
    expect(measurementSuggestions(measurements).groups).toContain('Cobertura');
    expect(measurementSuggestions([])).toEqual({ groups: [], descriptions: [] });
  });
  it('permite serviços sem planta e mantém localização separada dos valores', () => {
    const m = { ...newMeasurement(), services: [{ ...newService(), description: 'Pintura', code: '1.01', period: 10 }] };
    expect(measurementPieces(m)[0]?.marker).toBeNull();
    const marked = { ...m, services: m.services.map(s => ({ ...s, marker: { planId: 'planta', x: .25, y: .75 } })) };
    expect(measurementPieces(marked)[0]).toMatchObject({ code: '1.01', marker: { planId: 'planta', x: .25, y: .75 } });
    expect(measurementTotals(marked)).toEqual(measurementTotals(m));
  });
  it('exclui apenas a planta escolhida e suas marcações, preservando serviços e fotos', () => {
    const m = { ...newMeasurement(), plans: [{ id: 'a', name: 'A', data: 'imagem', width: 1, height: 1 }, { id: 'b', name: 'B', data: 'imagem', width: 1, height: 1 }], services: ['a', 'b'].map(planId => ({ ...newService(), period: 4, photos: [{ id: 'foto', data: 'imagem', caption: 'Medição', width: 1, height: 1 }], marker: { planId, x: .2, y: .3 } })) };
    const next = removeMeasurementPlan(m, 'a');
    expect(next.plans?.map(p => p.id)).toEqual(['b']);
    expect(next.services[0]?.marker).toBeNull();
    expect(next.services[1]?.marker?.planId).toBe('b');
    expect(next.services[0]?.photos).toEqual(m.services[0]?.photos);
    expect(next.services[0]?.period).toBe(4);
    expect(m.services[0]?.marker?.planId).toBe('a');
    expect(nextMeasurement(m).services[0]?.marker).toEqual(m.services[0]?.marker);
  });
  it('calcula quantidades acumuladas, saldo, percentual e valores do serviço', () => {
    const s = { ...newService(), contracted: 44, price: 60, previous: 10, period: 20 };
    expect(serviceTotals(s)).toEqual({ current: 30, balance: 14, percent: 30 / 44 * 100, contractedValue: 2640, previousValue: 600, periodValue: 1200, currentValue: 1800, balanceValue: 840, status: 'Em andamento' });
  });
  it('inclui todos os grupos e desconta a retenção do valor do período', () => {
    const m = { ...newMeasurement(), retention: 10, services: [
      { ...newService(), group: 'Casa de Força', contracted: 44, price: 60, previous: 22, period: 22 },
      { ...newService(), group: 'Outros', contracted: 1, price: 250, period: 1 },
    ] };
    expect(measurementTotals(m)).toMatchObject({ contracted: 2890, previous: 1320, period: 1570, retained: 157, net: 1413, current: 2890, balance: 0 });
  });
  it('transporta o acumulado sem repetir fotos ou alterar o boletim original', () => {
    const m = { ...newMeasurement(), services: [{ ...newService(), previous: 10, period: 5, photos: [{ id: 'foto', data: 'imagem', caption: 'Medição', width: 1, height: 1 }] }] };
    const next = nextMeasurement(m);
    expect(next.id).not.toBe(m.id); expect(next.number).toBe('2');
    expect(next.services[0]).toMatchObject({ previous: 15, period: 0, photos: [] });
    expect(m.services[0]?.photos).toHaveLength(1); expect(m.services[0]?.period).toBe(5);
  });
  it('indica excesso sem esconder saldo negativo e evita divisão por zero', () => {
    expect(serviceTotals({ ...newService(), contracted: 1, period: 2 })).toMatchObject({ balance: -1, status: 'Acima do contratado' });
    expect(serviceTotals(newService()).percent).toBe(0);
  });
  it('valida descrição, unidade e números não negativos', () => {
    expect(validateService(newService())).toBeTruthy();
    const s = { ...newService(), description: 'Reboco' };
    expect(validateService(s)).toBeNull();
    expect(validateService({ ...s, unit: '' })).toBeTruthy();
    for (const period of [-1, NaN, Infinity]) expect(validateService({ ...s, period })).toBeTruthy();
  });
  it('valida retenção e sequência do período', () => {
    const m = newMeasurement();
    expect(validateMeasurement(m)).toBeNull();
    expect(validateMeasurement({ ...m, retention: 101 })).toBeTruthy();
    expect(validateMeasurement({ ...m, retention: -1 })).toBeTruthy();
    expect(validateMeasurement({ ...m, start: '2026-12-19', end: '2026-12-01' })).toBeTruthy();
  });
});