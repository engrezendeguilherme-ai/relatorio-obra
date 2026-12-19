import type { CellObject, Row, Sheet } from 'write-excel-file/browser';
import { calcLineQuantity, signersOf, type Measurement } from './measurement-model';
import { formatDate } from './report-model';

const navy = '#1F3864', blue = '#D9E5F5', border = '#BCC9DB';
const decimal = '#,##0.00;[Red](#,##0.00);"–"';
const currency = '"R$ "#,##0.00;[Red]("R$ "#,##0.00);"–"';
const percent = '0.0%;[Red](0.0%);"–"';
const base: CellObject = { fontFamily: 'Arial', fontSize: 10, alignVertical: 'center', wrap: true, borderColor: border, borderStyle: 'thin', height: 30 };
function cell(value: string | number, style: CellObject = {}): CellObject {
  return { ...base, value, type: typeof value === 'number' ? Number : String, ...style };
}
function formula(value: string, format = currency): CellObject { return cell(value, { type: 'Formula', format, textColor: '#000000', align: 'right' }); }
function merged(value: string, span: number, style: CellObject = {}): Row { return [cell(value, { columnSpan: span, ...style }), ...Array.from({ length: span - 1 }, () => null)]; }
const heading: CellObject = { backgroundColor: navy, textColor: '#FFFFFF', fontWeight: 'bold', align: 'center' };
const subtotal: CellObject = { backgroundColor: blue, fontWeight: 'bold' };

/** Browser-safe workbook definition: inputs remain editable; every calculated amount is an Excel formula. */
export function measurementWorkbook(m: Measurement): Sheet<Blob>[] {
  const data: Row[] = [merged('BOLETIM DE MEDIÇÃO DE SERVIÇOS', 16, { ...heading, fontSize: 16, height: 38 }), []];
  function metadata(label: string, value: string, rightLabel: string, rightValue: string) {
    data.push([...merged(label, 1, { fontWeight: 'bold' }), ...merged(value, 5), null, ...merged(rightLabel, 3, { fontWeight: 'bold' }), ...merged(rightValue, 6)]);
  }
  metadata('Obra', m.work, 'B.M. Nº', m.number);
  metadata('Contratante', m.client, 'Ordem de serviço Nº', m.order);
  metadata('Contratada', m.contractor, 'Data da 1ª medição', formatDate(m.firstDate));
  metadata('Local', m.location, 'Período — início', formatDate(m.start));
  metadata('', '', 'Período — fim', formatDate(m.end));
  data.push([]);
  data.push([cell('Item', { ...heading, rowSpan: 2 }), cell('Discriminação dos serviços', { ...heading, rowSpan: 2 }), cell('Unid.', { ...heading, rowSpan: 2 }), ...merged('QUANTIDADES E PREÇOS', 8, heading), ...merged('VALORES (R$)', 4, heading), cell('Situação', { ...heading, rowSpan: 2 })]);
  data.push([null, null, null, ...['Contratada', 'Preço unit. (R$)', 'Valor contratado', 'Acumulada anterior', 'DO PERÍODO', 'Acumulada atual', 'Saldo a medir', '% executado', 'Acumulado anterior', 'DO PERÍODO', 'Acumulado atual', 'Saldo a medir'].map(label => cell(label, { ...heading, height: 44, backgroundColor: label === 'DO PERÍODO' ? '#305F96' : navy })), null]);
  const groups = [...new Set(m.services.map(s => s.group || 'Sem grupo'))];
  const groupRows: { name: string; row: number }[] = [];
  function totals(label: string, sum: (column: string) => string, total = false) {
    const r = data.length + 1;
    const style = total ? { ...heading, align: 'right' as const } : subtotal;
    data.push([...merged(label, 5, { ...style, align: 'left' }), { ...formula(sum('F')), ...style }, null, null, null, null,
      { ...formula(`=IF(F${r}=0,0,N${r}/F${r})`, percent), ...style },
      ...['L', 'M', 'N', 'O'].map(c => ({ ...formula(sum(c)), ...style })), cell('', style)]);
    return r;
  }
  for (const [index, group] of groups.entries()) {
    data.push(merged(`${index + 1}.00   ${group}`, 16, { ...subtotal, height: 26 }));
    const start = data.length + 1;
    for (const s of m.services.filter(s => (s.group || 'Sem grupo') === group)) {
      const r = data.length + 1;
      const backgroundColor = (r - start) % 2 ? '#F3F6FA' : '#FFFFFF';
      const input = { backgroundColor: '#F0F6FF', textColor: '#2059D2', align: 'right' as const, format: decimal };
      const row: Row = [cell(s.code, { align: 'center' }), cell(s.description, { height: Math.max(34, Math.ceil(s.description.length / 42) * 14 + 12) }), cell(s.unit, { align: 'center' }), cell(s.contracted, input), cell(s.price, { ...input, format: currency }),
        formula(`=ROUND(D${r}*E${r},2)`), cell(s.previous, input), cell(s.period, { ...input, fontWeight: 'bold', backgroundColor: '#E2EDFF' }),
        formula(`=G${r}+H${r}`, decimal), formula(`=D${r}-I${r}`, decimal), formula(`=IF(D${r}=0,0,I${r}/D${r})`, percent),
        formula(`=ROUND(G${r}*E${r},2)`), formula(`=ROUND(H${r}*E${r},2)`), formula(`=ROUND(I${r}*E${r},2)`), formula(`=ROUND((D${r}-I${r})*E${r},2)`),
        formula(`=IF(I${r}>D${r},"Acima do contratado",IF(AND(I${r}=D${r},D${r}>0),"Concluído",IF(I${r}>0,"Em andamento","Não iniciado")))`, '@')];
      data.push(row.map(c => c && typeof c === 'object' && !(c instanceof Date) ? { backgroundColor, ...c } : c));
    }
    const end = data.length;
    groupRows.push({ name: group, row: totals(`SUBTOTAL ${index + 1} — ${group}`, c => `=SUM(${c}${start}:${c}${end})`) });
    data.push([]);
  }
  const totalRow = totals('TOTAL GERAL', c => groupRows.length ? `=SUM(${groupRows.map(g => `${c}${g.row}`).join(',')})` : '=0', true);
  data.push([], merged('VALOR A FATURAR NESTE BOLETIM', 16, heading));
  const periodRow = data.length + 1;
  data.push([...merged('Medição do período', 14, subtotal), { ...formula(`=M${totalRow}`), columnSpan: 2 }, null]);
  const retentionRow = data.length + 1;
  data.push([...merged('Retenção contratual (%) — campo editável', 14), cell(m.retention / 100, { format: percent, columnSpan: 2, textColor: '#2059D2', backgroundColor: '#F0F6FF', align: 'right' }), null]);
  const retainedRow = data.length + 1;
  data.push([...merged('Valor da retenção', 14), { ...formula(`=ROUND(O${periodRow}*O${retentionRow},2)`), columnSpan: 2 }, null]);
  data.push([...merged('VALOR LÍQUIDO A FATURAR', 14, heading), { ...formula(`=O${periodRow}-O${retainedRow}`), ...heading, columnSpan: 2, align: 'right' }, null], [],
    merged('Campos azuis: quantidades, preços e retenção editáveis. Os demais valores são calculados por fórmulas. Fonte: dados deste boletim no aplicativo.', 16, { fontSize: 9, textColor: '#52647C', height: 28 }),
    merged(`Observações: ${m.notes || '—'}`, 16, { height: Math.max(30, Math.ceil(m.notes.length / 130) * 14 + 12) }), [],
    [...merged('CONTRATADA', 5, { fontWeight: 'bold', align: 'center', height: 36 }), null, ...merged('FISCALIZAÇÃO', 4, { fontWeight: 'bold', align: 'center' }), null, ...merged('CONTRATANTE', 5, { fontWeight: 'bold', align: 'center' })],
    (() => { const [a, b, c] = signersOf(m).map(x => [x.name, x.registry].filter(Boolean).join(' — ')); const style = { align: 'center' as const, height: 30 };
      return [...merged(a ?? '', 5, style), null, ...merged(b ?? '', 4, style), null, ...merged(c ?? '', 5, style)]; })());
  const summary: Row[] = [merged('RESUMO DA MEDIÇÃO', 8, { ...heading, fontSize: 14, height: 36 }),
    [cell('B.M. Nº', { fontWeight: 'bold' }), formula("='Medição'!K3", '@'), cell('Período', { fontWeight: 'bold' }), { ...formula("='Medição'!K6&\" a \"&'Medição'!K7", '@'), columnSpan: 5 }, null, null, null, null], [],
    ['Item', 'Descrição', 'Valor contratado', 'Acumulado anterior', 'Medido no período', 'Acumulado atual', 'Saldo a medir', '% executado'].map(v => cell(v, { ...heading, height: 38 }))];
  for (const [index, g] of groupRows.entries()) {
    const r = summary.length + 1;
    summary.push([cell(`${index + 1}.00`), cell(g.name), ...['F', 'L', 'M', 'N', 'O'].map(c => ({ ...formula(`='Medição'!${c}${g.row}`), textColor: '#008000' })), formula(`=IF(C${r}=0,0,F${r}/C${r})`, percent)]);
  }
  const sr = summary.length + 1;
  summary.push([...merged('TOTAL GERAL', 2, heading), ...['C', 'D', 'E', 'F', 'G'].map(c => ({ ...formula(groupRows.length ? `=SUM(${c}5:${c}${sr - 1})` : '=0'), ...heading, align: 'right' as const })), { ...formula(`=IF(C${sr}=0,0,F${sr}/C${sr})`, percent), ...heading }]);
  const auxiliary = (title: string, labels: string[], rows: Row[], widths: number[]): Sheet<Blob> => ({ sheet: title, data: [merged(title.toUpperCase(), labels.length, { ...heading, fontSize: 14, height: 34 }), labels.map(label => cell(label, { ...heading, height: 32 })), ...rows], columns: widths.map(width => ({ width })), stickyRowsCount: 2, orientation: 'landscape', showGridLines: false });
  // Memória de cálculo: o resultado de cada linha é fórmula (produto dos campos preenchidos, negativo nas deduções).
  const calcRows: Row[] = [];
  for (const s of m.services) {
    const lines = (s.calc ?? []).filter(l => l.label || calcLineQuantity(l) !== 0); if (!lines.length) continue;
    const firstRow = calcRows.length + 3;
    for (const l of lines) {
      const r = calcRows.length + 3, dim = (v: number | null) => v == null ? cell('') : cell(v, { format: decimal });
      calcRows.push([cell(s.group), cell(s.code), cell(s.description), cell(l.label), dim(l.count), dim(l.length), dim(l.width), dim(l.height), cell(l.deduct ? 'Sim' : 'Não', { align: 'center' }),
        formula(`=ROUND(IF(COUNT(E${r}:H${r})=0,0,PRODUCT(E${r}:H${r}))*IF(I${r}="Sim",-1,1),3)`, decimal), cell(s.unit, { align: 'center' })]);
    }
    const last = calcRows.length + 2;
    calcRows.push([...merged('Total do serviço', 9, { ...subtotal, align: 'right' }) as CellObject[], { ...formula(`=SUM(J${firstRow}:J${last})`, decimal), ...subtotal } as CellObject, cell(s.unit, { ...subtotal, align: 'center' })] as Row);
  }
  const calcSheet = calcRows.length ? auxiliary('Memória de cálculo', ['Grupo', 'Item', 'Serviço', 'Medida', 'Qtd.', 'Comp.', 'Larg.', 'Alt.', 'Dedução', 'Resultado', 'Unid.'], calcRows, [22, 12, 42, 34, 10, 10, 10, 10, 10, 14, 8]) : null;
  const changeRows: Row[] = m.services.flatMap(s => (s.changes ?? []).map(c => [cell(s.group), cell(s.code), cell(s.description), cell(formatDate(c.date)), cell(c.from, { format: decimal }), cell(c.to, { format: decimal }), cell(c.reason)]));
  const changeSheet = changeRows.length ? auxiliary('Aditivos e ajustes', ['Grupo', 'Item', 'Serviço', 'Data', 'Contratado anterior', 'Contratado novo', 'Motivo'], changeRows, [24, 12, 42, 14, 18, 18, 60]) : null;
  return [
    { sheet: 'Medição', data, columns: [12, 46, 8, 13, 17, 19, 14, 14, 14, 14, 13, 19, 19, 19, 19, 24].map(width => ({ width })), stickyRowsCount: 10, stickyColumnsCount: 2, orientation: 'landscape', showGridLines: false, zoomScale: .75 },
    { sheet: 'Resumo', data: summary, columns: [10, 40, 21, 21, 21, 21, 21, 15].map(width => ({ width })), stickyRowsCount: 4, orientation: 'landscape', showGridLines: false },
    auxiliary('Fotos e observações', ['Grupo', 'Item', 'Serviço', 'Observações', 'Figura', 'Legenda'], m.services.flatMap(s => (s.photos.length ? s.photos.map((p, i) => [s.group, s.code, s.description, s.notes, i + 1, p.caption]) : [[s.group, s.code, s.description, s.notes, '', '']]).map(row => row.map(v => cell(v)))), [28, 12, 48, 55, 12, 55]),
    auxiliary('Localização na planta', ['Item', 'Serviço', 'Planta', 'X (%)', 'Y (%)'], m.services.map(s => {
      return [cell(s.code), cell(s.description), cell((m.plans ?? []).find(p => p.id === s.marker?.planId)?.name ?? ''), cell(s.marker ? s.marker.x * 100 : '', s.marker ? { format: decimal } : {}), cell(s.marker ? s.marker.y * 100 : '', s.marker ? { format: decimal } : {})];
    }), [12, 48, 40, 16, 16]),
    ...(calcSheet ? [calcSheet] : []),
    ...(changeSheet ? [changeSheet] : []),
  ];
}