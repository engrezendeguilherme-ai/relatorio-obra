import { measurementPieces, measurementTotals, money, quantity, serviceTotals, type Measurement, type MeasurementService } from './measurement-model';
import { figureLabel, formatDate } from './report-model';

const columns = ['Item', 'Serviço', 'Unid.', 'Qtd. contratada', 'Preço unit. R$', 'Valor contratado R$', 'Qtd. anterior', 'Qtd. período', 'Qtd. atual', 'Saldo qtd.', '% executado', 'Valor anterior R$', 'Valor período R$', 'Valor atual R$', 'Saldo R$', 'Situação'];
function values(s: MeasurementService): (string | number)[] {
  const t = serviceTotals(s);
  return [s.code, s.description, s.unit, s.contracted, s.price, t.contractedValue, s.previous, s.period, t.current, t.balance, t.percent, t.previousValue, t.periodValue, t.currentValue, t.balanceValue, t.status];
}
export function measurementGroups(m: Measurement) {
  return [...new Set(m.services.map(s => s.group || 'Sem grupo'))].map(group => ({ group, services: m.services.filter(s => (s.group || 'Sem grupo') === group) }));
}
export async function measurementExcel(m: Measurement): Promise<Blob> {
  const { default: write } = await import('write-excel-file/browser');
  const head = (v: string[]) => v.map(value => ({ value, fontWeight: 'bold' as const, backgroundColor: '#E8EDF5' }));
  const cells = (v: (string | number)[]) => v.map(value => ({ value }));
  const t = measurementTotals(m);
  const data = [head(['BOLETIM DE MEDIÇÃO DE SERVIÇOS']), cells(['Obra', m.work]), cells(['Contratante', m.client]), cells(['Contratada', m.contractor]), cells(['Local', m.location]), cells(['B.M. Nº', m.number, 'Ordem de serviço', m.order]), cells(['Data da 1ª medição', formatDate(m.firstDate)]), cells(['Período', `${formatDate(m.start)} a ${formatDate(m.end)}`]), [], head(['Grupo', ...columns]),
    ...m.services.map(s => cells([s.group, ...values(s)])), [], cells(['TOTAL GERAL', '', '', '', '', '', t.contracted, '', '', '', '', t.percent, t.previous, t.period, t.current, t.balance]),
    [], cells(['Retenção (%)', m.retention]), cells(['Valor da retenção', t.retained]), cells(['Valor líquido a faturar', t.net]), cells(['Observações', m.notes])];
  const summary = [head(['Grupo', 'Contratado R$', 'Anterior R$', 'Período R$', 'Atual R$', 'Saldo R$', '% executado']), ...measurementGroups(m).map(g => { const x = measurementTotals({ ...m, services: g.services }); return cells([g.group, x.contracted, x.previous, x.period, x.current, x.balance, x.percent]); }), cells(['TOTAL GERAL', t.contracted, t.previous, t.period, t.current, t.balance, t.percent])];
  const locations = [head(['Item', 'Serviço', 'Planta', 'X (%)', 'Y (%)']), ...m.services.map(s => cells([s.code, s.description, (m.plans ?? []).find(p => p.id === s.marker?.planId)?.name ?? '', s.marker ? s.marker.x * 100 : '', s.marker ? s.marker.y * 100 : '']))];
  return write([{ sheet: 'Localização na planta', data: locations }, { sheet: 'Medição', data, columns: [24, 12, 50, ...Array.from({ length: 14 }, () => 18)].map(width => ({ width })) }, { sheet: 'Resumo', data: summary }, { sheet: 'Fotos e observações', data: [head(['Grupo', 'Item', 'Serviço', 'Observações', 'Figura', 'Legenda']), ...m.services.flatMap(s => s.photos.length ? s.photos.map((p, i) => cells([s.group, s.code, s.description, s.notes, i + 1, p.caption])) : [cells([s.group, s.code, s.description, s.notes, '', ''])])] }]).toBlob();
}
export async function measurementPdf(m: Measurement): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const widths = [12, 38, 10, 15, 17, 19, 14, 14, 14, 14, 13, 18, 18, 18, 17, 22];
  let y = 16;
  function text(value: string, size = 10, bold = false) {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(35, 47, 62);
    for (const line of pdf.splitTextToSize(value, pdf.internal.pageSize.getWidth() - 24) as string[]) { if (y > pdf.internal.pageSize.getHeight() - 16) { pdf.addPage(); y = 16; } pdf.text(line, 12, y); y += size * .45 + 1.5; }
  }
  text('BOLETIM DE MEDIÇÃO DE SERVIÇOS', 16, true);
  text(`Obra: ${m.work || 'Não informada'} | B.M. Nº: ${m.number} | O.S.: ${m.order || '—'}`);
  text(`Contratante: ${m.client || '—'} | Contratada: ${m.contractor || '—'} | Local: ${m.location || '—'}`);
  text(`1ª medição: ${formatDate(m.firstDate)} | Período: ${formatDate(m.start)} a ${formatDate(m.end)}`);
  y += 3;
  function row(v: string[], header = false) {
    pdf.setFontSize(header ? 6.5 : 7); pdf.setFont('helvetica', header ? 'bold' : 'normal');
    const lines = v.map((s, i) => pdf.splitTextToSize(s, (widths[i] ?? 18) - 2) as string[]);
    const h = Math.max(10, ...lines.map(l => l.length * 3.2 + 4));
    if (y + h > 190) { pdf.addPage('a4', 'landscape'); y = 16; if (!header) row(columns, true); }
    let x = 12;
    lines.forEach((l, i) => { const w = widths[i] ?? 18; pdf.setDrawColor(190, 199, 212); if (header) { pdf.setFillColor(232, 237, 245); pdf.rect(x, y, w, h, 'FD'); } else pdf.rect(x, y, w, h); pdf.setTextColor(35, 47, 62); pdf.text(l, x + 1, y + 4); x += w; }); y += h;
  }
  for (const g of measurementGroups(m)) {
    if (y > 160) { pdf.addPage('a4', 'landscape'); y = 16; }
    text(g.group, 11, true); row(columns, true);
    for (const s of g.services) row(values(s).map(v => typeof v === 'number' ? quantity(v) : v));
    const t = measurementTotals({ ...m, services: g.services }); y += 3;
    text(`Subtotal: contratado ${money(t.contracted)} | anterior ${money(t.previous)} | período ${money(t.period)} | atual ${money(t.current)} | saldo ${money(t.balance)}`, 9, true); y += 3;
  }
  const t = measurementTotals(m);
  text(`TOTAL GERAL: contratado ${money(t.contracted)} | anterior ${money(t.previous)} | período ${money(t.period)} | atual ${money(t.current)} | saldo ${money(t.balance)}`, 10, true);
  text(`Retenção: ${quantity(m.retention)}% (${money(t.retained)}) | VALOR LÍQUIDO A FATURAR: ${money(t.net)}`, 11, true);
  if (m.notes) text(`Observações: ${m.notes}`);
  for (const s of m.services) {
    if (s.notes && !s.photos.length) text(`${s.code} — ${s.description}: ${s.notes}`);
  }
  y += 10; text('CONTRATADA                                      FISCALIZAÇÃO                                      CONTRATANTE', 9, true);
  if (m.plans?.length) {
    const { planWithMarkers } = await import('./plan-files');
    const pieces = measurementPieces(m);
    for (const plan of m.plans) {
      pdf.addPage('a4', 'landscape'); y = 16;
      text(`PLANTA DA MEDIÇÃO — ${plan.name}`, 12, true);
      const onPlan = pieces.filter(p => p.marker?.planId === plan.id);
      text(`${onPlan.length} serviços marcados | B.M. ${m.number}`, 9);
      const data = await planWithMarkers(plan, onPlan, []);
      const scale = Math.min(273 / plan.width, (190 - y) / plan.height);
      const w = plan.width * scale, h = plan.height * scale;
      pdf.addImage(data, 'JPEG', (297 - w) / 2, y, w, h);
      if (onPlan.length) { pdf.addPage('a4', 'portrait'); y = 18; text(`SERVIÇOS LOCALIZADOS — ${plan.name}`, 12, true); for (const piece of onPlan) text(`${piece.code} — ${piece.name} | X: ${quantity(piece.marker!.x * 100)}% | Y: ${quantity(piece.marker!.y * 100)}%`, 9); }
    }
  }
  let number = 0;
  for (const s of m.services) for (const p of s.photos) {
    pdf.addPage('a4', 'portrait'); y = 18;
    text(`B.M. ${m.number} — ${m.work}`, 12, true); text(`${s.group} | ${s.code} — ${s.description}`, 11, true);
    if (s.notes) text(`Observações: ${s.notes}`, 9);
    const label = figureLabel(++number, p.caption);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10);
    const caption = pdf.splitTextToSize(label, 180) as string[];
    const room = Math.max(20, 275 - y - caption.length * 5 - 8);
    const scale = Math.min(180 / p.width, room / p.height), w = p.width * scale, h = p.height * scale;
    const x = (210 - w) / 2;
    pdf.addImage(p.data, 'JPEG', x, y, w, h); pdf.setDrawColor(180, 190, 203); pdf.setLineWidth(.2); pdf.rect(x, y, w, h);
    y += h + 6; pdf.text(caption, 105, y, { align: 'center' });
  }
  for (let i = 1; i <= pdf.getNumberOfPages(); i++) { pdf.setPage(i); pdf.setFontSize(8); pdf.setFont('helvetica', 'normal'); pdf.text(`B.M. ${m.number} · Página ${i} de ${pdf.getNumberOfPages()}`, 12, pdf.internal.pageSize.getHeight() - 7); }
  return pdf.output('blob');
}