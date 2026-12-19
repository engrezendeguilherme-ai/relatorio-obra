import { newMeasurement, newService, validateMeasurement, validateService, type Measurement } from './measurement-model';

/** Reads the uploaded bulletin's layout; calculated cells are recomputed, never trusted. */
export function measurementFromRows(rows: readonly (readonly unknown[])[]): Measurement {
  const cell = (row: number, col: number) => rows[row - 1]?.[col - 1];
  const text = (v: unknown) => v == null ? '' : String(v).trim();
  const num = (v: unknown) => v == null || v === '' ? 0 : Number(v);
  const date = (v: unknown) => v instanceof Date ? v.toISOString().slice(0, 10) : /^\d{4}-\d{2}-\d{2}/.test(text(v)) ? text(v).slice(0, 10) : '';
  if (!text(cell(1, 1)).includes('BOLETIM DE MEDIÇÃO')) throw new Error('Use uma planilha com o mesmo formato do boletim enviado.');
  const result = { ...newMeasurement(), work: text(cell(3, 2)), client: text(cell(4, 2)), contractor: text(cell(5, 2)), location: text(cell(6, 2)),
    number: text(cell(3, 11)), order: text(cell(4, 11)), firstDate: date(cell(5, 11)), start: date(cell(6, 11)), end: date(cell(7, 11)), retention: num(cell(40, 15)) * 100 };
  let group = '';
  for (const row of rows.slice(10)) {
    const code = text(row[0]), description = text(row[1]);
    if (/^\d+\.00\s+/.test(code) && !description) { group = code.replace(/^\d+\.00\s+/, '').trim(); continue; }
    if (!/^\d+\.\d+$/.test(code) || !description) continue;
    const service = { ...newService(), group, code, description, unit: text(row[2]), contracted: num(row[3]), price: Math.round(num(row[4]) * 100) / 100, previous: num(row[6]), period: num(row[7]) };
    const error = validateService(service); if (error) throw new Error(`${code}: ${error}`);
    result.services.push(service);
  }
  if (!result.services.length) throw new Error('Nenhum serviço preenchido foi encontrado na planilha.');
  const validation = validateMeasurement(result); if (validation) throw new Error(validation);
  return result;
}
export async function importMeasurement(file: File) {
  const { readSheet } = await import('read-excel-file/browser');
  return measurementFromRows(await readSheet(file, 'Medição'));
}