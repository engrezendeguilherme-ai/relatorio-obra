import { describe, expect, it } from 'vitest';
import { measurementFromRows } from '@/lib/measurement-import';
import { measurementTotals } from '@/lib/measurement-model';

describe('Importação do boletim', () => {
  function rows() {
    const data: unknown[][] = Array.from({ length: 42 }, () => []);
    data[0] = ['BOLETIM DE MEDIÇÃO DE SERVIÇOS'];
    data[2] = ['Obra:', 'Obra de teste', null, null, null, null, null, null, null, null, 2];
    data[4] = [null, 'Contratada', null, null, null, null, null, null, null, null, new Date('2026-11-09T00:00:00Z')];
    data[5] = [null, 'Local', null, null, null, null, null, null, null, null, new Date('2026-11-04T00:00:00Z')];
    data[6] = [null, null, null, null, null, null, null, null, null, null, new Date('2026-12-19T00:00:00Z')];
    data[10] = ['1.00   CASA DE FORÇA'];
    data[11] = ['1.01', 'Alvenaria', 'm²', 22, 100, 99999, 22, 0];
    data[12] = ['1.02', 'Reboco', 'm²', 44, 60, 0, null, 44];
    data[13] = ['1.08', null, null, null, null, 0];
    data[14] = ['3.00 OUTROS'];
    data[15] = ['2.02', 'Diária', 'und', 1, 250, 0, null, 1];
    data[39] = Array.from({ length: 15 }, () => null); data[39]![14] = .1;
    return data;
  }
  it('preserva dados e datas, ignora linha vazia e recalcula inclusive Outros', () => {
    const m = measurementFromRows(rows());
    expect(m).toMatchObject({ work: 'Obra de teste', number: '2', firstDate: '2026-11-09', start: '2026-11-04', end: '2026-12-19', retention: 10 });
    expect(m.services).toHaveLength(3); expect(m.services[2]).toMatchObject({ code: '2.02', group: 'OUTROS', previous: 0 });
    expect(measurementTotals(m)).toMatchObject({ contracted: 5090, previous: 2200, period: 2890, net: 2601 });
  });
  it('recusa arquivo de outro formato e serviço com quantidade inválida', () => {
    expect(() => measurementFromRows([['Outra planilha']])).toThrow();
    const data = rows(); data[11]![3] = -1;
    expect(() => measurementFromRows(data)).toThrow('1.01');
  });
});