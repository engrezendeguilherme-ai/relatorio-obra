import { describe, expect, it } from 'vitest';
import type { CellObject, SheetData } from 'write-excel-file/browser';
import { measurementWorkbook } from '@/lib/measurement-workbook';
import { newMeasurement, newService } from '@/lib/measurement-model';
import { measurementExcel } from '@/lib/measurement-export';

const at = (data: SheetData, row: number, col: number) => data[row - 1]?.[col - 1] as CellObject | undefined;
function example() {
  return { ...newMeasurement(), retention: 10, services: [
    { ...newService(), group: 'Casa de Força', description: 'Reboco', contracted: 44, price: 60, previous: 10, period: 20 },
    { ...newService(), group: 'Outros', description: 'Diária', contracted: 1, price: 250, period: 1 },
  ] };
}
describe('Fórmulas do Excel de medição', () => {
  it('exporta boletim com fórmulas mesmo quando nenhum serviço tem pin', async () => {
    const blob = await measurementExcel(example());
    expect(blob.size).toBeGreaterThan(0);
  });
  it('mantém quantidades e preços editáveis e calcula acumulado, saldo e valores por fórmulas', () => {
    const data = measurementWorkbook(example())[0]!.data;
    expect(at(data, 12, 4)?.value).toBe(44);
    expect(at(data, 12, 5)?.value).toBe(60);
    expect(at(data, 12, 8)?.value).toBe(20);
    const expected = { 6: '=ROUND(D12*E12,2)', 9: '=G12+H12', 10: '=D12-I12', 11: '=IF(D12=0,0,I12/D12)', 12: '=ROUND(G12*E12,2)', 13: '=ROUND(H12*E12,2)', 14: '=ROUND(I12*E12,2)', 15: '=ROUND((D12-I12)*E12,2)' };
    for (const [col, formula] of Object.entries(expected)) expect(at(data, 12, Number(col))).toMatchObject({ type: 'Formula', value: formula });
    expect(at(data, 12, 16)?.value).toBe('=IF(I12>D12,"Acima do contratado",IF(AND(I12=D12,D12>0),"Concluído",IF(I12>0,"Em andamento","Não iniciado")))');
  });
  it('inclui Outros e soma somente subtotais, sem contar serviços duas vezes', () => {
    const sheets = measurementWorkbook(example()), data = sheets[0]!.data;
    expect(at(data, 13, 13)?.value).toBe('=SUM(M12:M12)');
    expect(at(data, 17, 13)?.value).toBe('=SUM(M16:M16)');
    expect(at(data, 19, 13)?.value).toBe('=SUM(M13,M17)');
    expect(at(sheets[1]!.data, 6, 2)?.value).toBe('Outros');
    expect(at(sheets[1]!.data, 6, 5)?.value).toBe("='Medição'!M17");
    expect(at(sheets[1]!.data, 7, 5)?.value).toBe('=SUM(E5:E6)');
  });
  it('calcula retenção e líquido a partir do período e da taxa editável', () => {
    const data = measurementWorkbook(example())[0]!.data;
    expect(at(data, 22, 15)?.value).toBe('=M19');
    expect(at(data, 23, 15)?.value).toBe(.1);
    expect(at(data, 24, 15)?.value).toBe('=ROUND(O22*O23,2)');
    expect(at(data, 25, 15)?.value).toBe('=O22-O24');
  });
  it('gera totais zero sem referências invertidas em boletim sem serviços', () => {
    const sheets = measurementWorkbook(newMeasurement());
    expect(at(sheets[0]!.data, 11, 6)?.value).toBe('=0');
    expect(at(sheets[1]!.data, 5, 3)?.value).toBe('=0');
    expect(at(sheets[1]!.data, 5, 8)?.value).toBe('=IF(C5=0,0,F5/C5)');
  });
  it('trata texto digitado como texto, nunca como fórmula executável', () => {
    const m = example(); m.services[0]!.description = '=1+1';
    expect(at(measurementWorkbook(m)[0]!.data, 12, 2)).toMatchObject({ type: String, value: '=1+1' });
  });
});