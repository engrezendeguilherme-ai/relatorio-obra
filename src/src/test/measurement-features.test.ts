import { describe, expect, it } from 'vitest';
import type { CellObject } from 'write-excel-file/browser';
import { measurementFromRows } from '@/lib/measurement-import';
import { measurementWorkbook } from '@/lib/measurement-workbook';
import { calcLineQuantity, calcTotal, changeContracted, contractedLocked, measurementGroupTotals, measurementTotals, measurementWarnings, moveService, newCalcLine, newMeasurement, newService, nextMeasurement, setSigner, signersOf, sortServices, validateContractChange, validateService, type Measurement } from '@/lib/measurement-model';

const svc = (code: string, extra: Partial<ReturnType<typeof newService>> = {}) => ({ ...newService(), group: 'PINTURA', code, description: 'Pintura da estrutura metalica', unit: 'm²', contracted: 100, price: 5.4, ...extra });
const withLines = (...lines: Partial<ReturnType<typeof newCalcLine>>[]) => lines.map(l => ({ ...newCalcLine(), ...l }));

describe('Memória de cálculo', () => {
  it('multiplica só os campos preenchidos e ignora os vazios', () => {
    expect(calcLineQuantity({ ...newCalcLine(), length: 12.5, width: 4.6 })).toBe(57.5);
    expect(calcLineQuantity({ ...newCalcLine(), count: 3, length: 4, width: 2.5, height: 2 })).toBe(60);
    expect(calcLineQuantity({ ...newCalcLine(), count: 5 })).toBe(5);
    expect(calcLineQuantity(newCalcLine())).toBe(0);
  });
  it('desconta deduções e arredonda em três casas', () => {
    expect(calcTotal(withLines({ length: 10, width: 10 }, { length: 2, width: 3, deduct: true }))).toBe(94);
    expect(calcTotal(withLines({ length: 1.23456, width: 1 }))).toBe(1.235);
    expect(calcTotal(undefined)).toBe(0);
  });
  it('recusa medidas negativas e deduções maiores que a medição', () => {
    expect(validateService(svc('A', { calc: withLines({ length: -1 }) }))).toBeTruthy();
    expect(validateService(svc('A', { calc: withLines({ length: 1, width: 1 }, { length: 5, width: 1, deduct: true }) }))).toMatch(/deduções/i);
    expect(validateService(svc('A', { calc: withLines({ length: 2, width: 2 }) }))).toBeNull();
  });
  it('avisa quando o período difere da memória e não avisa quando coincide', () => {
    const m = { ...newMeasurement(), services: [svc('TS01', { period: 50, calc: withLines({ length: 10, width: 5 }) }), svc('TS02', { period: 50, calc: withLines({ length: 10, width: 5 }) }), svc('TS03', { period: 9, calc: withLines({ length: 10, width: 5 }) })] };
    const text = measurementWarnings(m).join(' ');
    expect(text).toContain('TS03'); expect(text).not.toContain('TS01');
  });
  it('zera a memória no próximo período sem alterar o boletim anterior', () => {
    const m = { ...newMeasurement(), services: [svc('TS01', { period: 50, calc: withLines({ length: 10, width: 5 }) })] };
    const next = nextMeasurement(m);
    expect(next.services[0]?.calc).toEqual([]); expect(m.services[0]?.calc).toHaveLength(1);
  });
});

describe('Quantidade contratada: aditivos e ajustes', () => {
  it('só protege o campo depois que existe medição', () => {
    expect(contractedLocked(svc('A'))).toBe(false);
    expect(contractedLocked(svc('A', { period: 1 }))).toBe(true);
    expect(contractedLocked(svc('A', { previous: 1 }))).toBe(true);
  });
  it('registra data, valor anterior, novo valor e motivo sem mutar o serviço', () => {
    const s = svc('A', { period: 10 }), next = changeContracted(s, 120, ' Aditivo nº 1 ', '2026-12-01');
    expect(next.contracted).toBe(120); expect(s.contracted).toBe(100); expect(s.changes).toBeUndefined();
    expect(next.changes).toEqual([expect.objectContaining({ date: '2026-12-01', from: 100, to: 120, reason: 'Aditivo nº 1' })]);
    expect(changeContracted(next, 90, 'Supressão', '2026-12-10').changes).toHaveLength(2);
  });
  it('exige motivo, valor válido e diferente do atual', () => {
    const s = svc('A');
    expect(validateContractChange(s, 100, 'x')).toBeTruthy(); expect(validateContractChange(s, -1, 'x')).toBeTruthy();
    expect(validateContractChange(s, NaN, 'x')).toBeTruthy(); expect(validateContractChange(s, 110, '  ')).toBeTruthy();
    expect(validateContractChange(s, 110, 'Aditivo')).toBeNull();
    expect(() => changeContracted(s, 110, '', '2026-12-01')).toThrow();
  });
  it('mantém o histórico no próximo boletim', () => {
    const m = { ...newMeasurement(), services: [changeContracted(svc('A', { period: 5 }), 120, 'Aditivo', '2026-12-01')] };
    const next = nextMeasurement(m);
    expect(next.services[0]?.changes).toHaveLength(1); expect(next.services[0]?.changes).not.toBe(m.services[0]?.changes);
  });
});

describe('Subtotais por grupo, ordenação e assinaturas', () => {
  const m: Measurement = { ...newMeasurement(), services: [
    svc('TS10', { period: 10 }), { ...svc('A2', { period: 1, contracted: 10, price: 100 }), group: 'OUTROS' }, svc('TS02.01'), svc('TS02'), svc('TS06.10'), svc('TS06.1'),
  ] };
  it('calcula subtotal de cada grupo e fecha com o total geral', () => {
    const groups = measurementGroupTotals(m);
    expect(groups.map(g => g.group)).toEqual(['PINTURA', 'OUTROS']);
    expect(groups[0]).toMatchObject({ contracted: 2700, period: 54, current: 54, balance: 2646 });
    expect(groups[1]).toMatchObject({ contracted: 1000, period: 100, balance: 900 });
    const total = measurementTotals(m);
    expect(groups.reduce((n, g) => n + g.contracted, 0)).toBe(total.contracted);
    expect(total.balance).toBe(total.contracted - total.current);
  });
  it('ordena por item de forma natural dentro de cada grupo, sem perder serviços', () => {
    const sorted = sortServices(m);
    expect(sorted.services.map(s => s.code)).toEqual(['TS02', 'TS02.01', 'TS06.1', 'TS06.10', 'TS10', 'A2']);
    expect(sorted.services).toHaveLength(m.services.length); expect(m.services[0]?.code).toBe('TS10');
  });
  it('move o serviço só entre vizinhos do mesmo grupo e respeita as pontas', () => {
    const first = m.services[0]!.id;
    expect(moveService(m, first, -1)).toBe(m);
    const down = moveService(m, first, 1);
    expect(down.services.filter(s => s.group === 'PINTURA').map(s => s.code)).toEqual(['TS02.01', 'TS10', 'TS02', 'TS06.10', 'TS06.1']);
  });
  it('sempre devolve as três assinaturas e atualiza só a pedida', () => {
    expect(signersOf(newMeasurement()).map(s => s.role)).toEqual(['Contratada', 'Fiscalização', 'Contratante']);
    const next = setSigner(newMeasurement(), 'Fiscalização', { name: 'Ana', registry: 'CREA 123' });
    expect(signersOf(next)[1]).toEqual({ role: 'Fiscalização', name: 'Ana', registry: 'CREA 123' });
    expect(signersOf(next)[0]?.name).toBe('');
  });
});

describe('Conferências de dados', () => {
  it('aponta itens repetidos no mesmo grupo (valores contados em dobro), mas não em grupos diferentes', () => {
    const m = { ...newMeasurement(), services: [svc('TS11', { period: 57.8 }), svc('TS12'), svc('TS11'), { ...svc('TS12'), group: 'OUTRO' }] };
    const text = measurementWarnings(m).join(' ');
    expect(text).toContain('TS11 (2×)'); expect(text).not.toContain('TS12');
  });
  it('não gera avisos num boletim sem problemas', () => { expect(measurementWarnings({ ...newMeasurement(), services: [svc('TS01', { period: 10 })] })).toEqual([]); });
  it('reproduz o caso real: saldo do grupo = contratado − acumulado', () => {
    const six = ['TS40', 'TS39', 'TS38', 'TS13', 'TS12', 'TS11'].map(code => svc(code, { contracted: 115.5, period: 57.8 }));
    const m = { ...newMeasurement(), services: [...six, ...six.map(s => svc(s.code, { contracted: 115.5 }))] };
    const [g] = measurementGroupTotals(m);
    expect(g!.balance).toBeCloseTo(g!.contracted - g!.current, 2);
    expect(measurementWarnings(m)[0]).toContain('TS40 (2×)');
  });
});

describe('Importação robusta', () => {
  const rowsOf = (m: Measurement) => measurementWorkbook(m)[0]!.data.map(row => row.map(c => c == null ? null : typeof c === 'object' && !(c instanceof Date) ? (c as CellObject).value ?? null : c));
  const base = (): Measurement => ({ ...newMeasurement(), work: 'TPS Sorriso', client: 'Infraero', contractor: 'Rezende', location: 'Sorriso/MT', number: '2', order: 'OS 4/2026', firstDate: '2026-11-09', start: '2026-11-10', end: '2026-12-19', retention: 7.5,
    services: [svc('TS40', { contracted: 115.43, previous: 10, period: 57.8 }), svc('TS06.1', { contracted: 24.6 }), { ...svc('1.01', { contracted: 4, price: 250 }), group: '' }] });
  it('relê o Excel exportado pelo próprio app (ida e volta), com códigos alfanuméricos e datas dd/mm/aaaa', () => {
    const original = base(), back = measurementFromRows(rowsOf(original));
    expect(back).toMatchObject({ work: 'TPS Sorriso', client: 'Infraero', contractor: 'Rezende', location: 'Sorriso/MT', number: '2', order: 'OS 4/2026', firstDate: '2026-11-09', start: '2026-11-10', end: '2026-12-19', retention: 7.5 });
    expect(back.services.map(s => [s.group, s.code, s.contracted, s.previous, s.period])).toEqual([['PINTURA', 'TS40', 115.43, 10, 57.8], ['PINTURA', 'TS06.1', 24.6, 0, 0], ['', '1.01', 4, 0, 0]]);
    expect(measurementTotals(back)).toEqual(measurementTotals(original));
  });
  it('acha campos mesmo se linhas e colunas mudarem de lugar (linhas extras no topo, coluna extra à esquerda)', () => {
    const shifted = rowsOf(base()).map((r, i) => i === 0 ? r : [null, ...r]);
    shifted[0] = ['BOLETIM DE MEDIÇÃO DE SERVIÇOS'];
    const back = measurementFromRows(shifted);
    expect(back).toMatchObject({ work: 'TPS Sorriso', number: '2', start: '2026-11-10', retention: 7.5 });
    expect(back.services).toHaveLength(3);
  });
  it('não confunde rótulo vizinho com valor quando o campo está vazio', () => {
    const m = { ...base(), client: '', order: '' }, back = measurementFromRows(rowsOf(m));
    expect(back.client).toBe(''); expect(back.order).toBe(''); expect(back.contractor).toBe('Rezende');
  });
  it('não importa subtotais, totais, observações nem assinaturas como serviço', () => {
    expect(measurementFromRows(rowsOf(base())).services).toHaveLength(3);
  });
});

describe('Excel: memória de cálculo e aditivos', () => {
  it('só cria as abas extras quando há dados e mantém as quatro abas originais', () => {
    expect(measurementWorkbook(base2()).map(s => s.sheet)).toEqual(['Medição', 'Resumo', 'Fotos e observações', 'Localização na planta']);
    const rich = base2(); rich.services[0] = changeContracted({ ...rich.services[0]!, calc: withLines({ label: 'Banzo', length: 10, width: 5 }, { label: 'Vão', length: 2, width: 2, deduct: true }) }, 120, 'Aditivo nº 1', '2026-12-01');
    const sheets = measurementWorkbook(rich);
    expect(sheets.map(s => s.sheet)).toEqual(['Medição', 'Resumo', 'Fotos e observações', 'Localização na planta', 'Memória de cálculo', 'Aditivos e ajustes']);
    const calc = sheets[4]!.data, cell = (r: number, c: number) => (calc[r - 1]?.[c - 1] as CellObject | undefined);
    expect(cell(3, 10)).toMatchObject({ type: 'Formula', value: '=ROUND(IF(COUNT(E3:H3)=0,0,PRODUCT(E3:H3))*IF(I3="Sim",-1,1),3)' });
    expect(cell(5, 10)?.value).toBe('=SUM(J3:J4)');
    expect(cell(3, 6)?.value).toBe(10);
  });
  it('escreve o nome e o registro dos assinantes abaixo dos rótulos', () => {
    const m = setSigner(base2(), 'Contratada', { name: 'Guilherme', registry: 'CREA 1234' });
    const data = measurementWorkbook(m)[0]!.data, flat = data.flat().map(c => (c as CellObject | null)?.value);
    expect(flat).toContain('Guilherme — CREA 1234');
  });
});
function base2(): Measurement { return { ...newMeasurement(), services: [svc('TS01', { period: 5 })] }; }
