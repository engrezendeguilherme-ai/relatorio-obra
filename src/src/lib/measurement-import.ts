import { newMeasurement, newService, validateMeasurement, validateService, type Measurement } from './measurement-model';

type Rows = readonly (readonly unknown[])[];
/** Texto comparável: sem acentos, ordinais ou pontuação, minúsculo ("B.M. Nº" → "b m no"). */
const norm = (v: unknown) => String(v ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const blank = (v: unknown) => v == null || (typeof v === 'string' && !v.trim());

const labels: Record<string, (t: string) => boolean> = {
  work: t => t === 'obra', client: t => t === 'contratante', contractor: t => t === 'contratada', location: t => t === 'local',
  number: t => t.startsWith('b m'), order: t => t.startsWith('ordem de servico'),
  firstDate: t => /^data da (1a|primeira) medicao/.test(t), start: t => t === 'periodo inicio', end: t => t === 'periodo fim',
};
const isLabel = (v: unknown) => { const t = norm(v); return Object.values(labels).some(test => test(t)); };
/** Posições do modelo antigo, usadas só quando o rótulo não é encontrado. */
const legacy: Record<string, [number, number]> = { work: [3, 2], client: [4, 2], contractor: [5, 2], location: [6, 2], number: [3, 11], order: [4, 11], firstDate: [5, 11], start: [6, 11], end: [7, 11] };

/** Reads the uploaded bulletin: rótulos e cabeçalhos localizam os campos; células calculadas são recalculadas, nunca confiadas. */
export function measurementFromRows(rows: Rows): Measurement {
  const at = (row: number, col: number) => rows[row]?.[col];
  const text = (v: unknown) => v == null ? '' : String(v).trim();
  const num = (v: unknown) => v == null || v === '' ? 0 : Number(v);
  const date = (v: unknown) => {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    const t = text(v), br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t); // o Excel do app grava dd/mm/aaaa
    return br ? `${br[3]}-${br[2]!.padStart(2, '0')}-${br[1]!.padStart(2, '0')}` : /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : '';
  };
  if (!text(at(0, 0)).includes('BOLETIM DE MEDIÇÃO')) throw new Error('Use uma planilha com o mesmo formato do boletim enviado.');

  // Linha do cabeçalho da tabela (a que contém "Preço unit.") e colunas de cada dado.
  const headerRow = rows.findIndex(r => r.some(c => norm(c).startsWith('preco unit')));
  let col = { code: 0, description: 1, unit: 2, contracted: 3, price: 4, previous: 6, period: 7 }, first = 10;
  if (headerRow >= 0) {
    const find = (row: readonly unknown[], test: (t: string) => boolean) => row.findIndex(c => test(norm(c)));
    const head = rows[headerRow]!, above = rows[headerRow - 1] ?? [];
    const price = find(head, t => t.startsWith('preco unit')), contracted = find(head, t => t === 'contratada');
    const previous = find(head, t => t === 'acumulada anterior'), period = find(head, t => t === 'do periodo');
    if ([price, contracted, previous, period].every(i => i >= 0)) {
      const code = find(above, t => t === 'item'), description = find(above, t => t.startsWith('discriminacao')), unit = find(above, t => t.startsWith('unid'));
      col = { code: code >= 0 ? code : 0, description: description >= 0 ? description : 1, unit: unit >= 0 ? unit : 2, contracted, price, previous, period };
      first = headerRow + 1;
    }
  }

  // Dados do cabeçalho: valor = primeira célula preenchida à direita do rótulo (sem passar para o rótulo seguinte).
  const metaEnd = headerRow > 1 ? headerRow - 1 : 9;
  function labelled(key: string, dateField: boolean): string | null {
    const test = labels[key]!;
    for (let r = 0; r < Math.min(metaEnd, rows.length); r++) {
      const row = rows[r]!;
      for (let c = 0; c < row.length; c++) {
        if (typeof row[c] !== 'string' || !test(norm(row[c]))) continue;
        const next = row.findIndex((v, i) => i > c && !blank(v));
        if (next < 0 || isLabel(row[next])) return '';
        if (dateField) return date(row[next]);
        return row[next] instanceof Date ? null : text(row[next]);
      }
    }
    return null;
  }
  const meta: Record<string, string> = {};
  for (const key of Object.keys(labels)) {
    const dateField = ['firstDate', 'start', 'end'].includes(key);
    const found = labelled(key, dateField);
    const [row, c] = legacy[key]!;
    meta[key] = found ?? (dateField ? date(at(row - 1, c - 1)) : text(at(row - 1, c - 1)));
  }

  // Retenção: célula à direita do rótulo "Retenção contratual" (a planilha guarda fração: 0,1 = 10%).
  let retention = num(at(39, 14)) * 100;
  for (const row of rows) {
    const c = row.findIndex(v => typeof v === 'string' && norm(v).startsWith('retencao contratual'));
    if (c < 0) continue;
    const value = row.find((v, i) => i > c && typeof v === 'number');
    if (typeof value === 'number') { retention = value * 100; break; }
  }
  const result = { ...newMeasurement(), work: meta['work']!, client: meta['client']!, contractor: meta['contractor']!, location: meta['location']!,
    number: meta['number']!, order: meta['order']!, firstDate: meta['firstDate']!, start: meta['start']!, end: meta['end']!, retention: Math.round(retention * 1e6) / 1e6 };

  let group = '';
  for (const row of rows.slice(first)) {
    const code = text(row[col.code]), description = text(row[col.description]);
    if (/^\d+\.00\s+/.test(code) && !description) { const name = code.replace(/^\d+\.00\s+/, '').trim(); group = name.toLocaleLowerCase('pt-BR') === 'sem grupo' ? '' : name; continue; }
    // Códigos livres (1.01, TS40, TS06.1…): vale qualquer linha com item e descrição; subtotais e totais não têm descrição.
    if (!code || !description) continue;
    const service = { ...newService(), group, code, description, unit: text(row[col.unit]), contracted: num(row[col.contracted]), price: Math.round(num(row[col.price]) * 100) / 100, previous: num(row[col.previous]), period: num(row[col.period]) };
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
