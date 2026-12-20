import { fitPhoto, photoDimensions } from './photo-layout';
import { calcLineQuantity, calcTotal, measurementPieces, measurementTotals, money, quantity, serviceTotals, signersOf, type Measurement, type MeasurementService } from './measurement-model';
import { figureLabel, formatDate } from './report-model';
import type { Feature } from 'write-excel-file/browser';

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
  const { measurementWorkbook } = await import('./measurement-workbook');
  const { findElement, replaceElement, getSelfClosingTagMarkup, getOrderOfSiblings, insertElementMarkupAccordingToOrderOfSiblings, appendMarkupInsideElement } = await import('write-excel-file/utility');
  function setElement(xml: string, tag: string, markup: string, file: 'xl/workbook.xml' | 'xl/worksheets/sheet{id}.xml', parent: string) {
    const found = findElement(xml, tag);
    if (found) return replaceElement(xml, found, markup);
    const order = getOrderOfSiblings(file, parent);
    if (!order) throw new Error('Não foi possível configurar a planilha.');
    return insertElementMarkupAccordingToOrderOfSiblings(xml, markup, order, parent);
  }
  const printing: Feature<File | Blob | ArrayBuffer> = { files: { transform: {
    'xl/workbook.xml': { transform: xml => setElement(xml, 'calcPr', getSelfClosingTagMarkup('calcPr', { calcMode: 'auto', fullCalcOnLoad: 1, forceFullCalc: 1 }), 'xl/workbook.xml', 'workbook') },
    'xl/worksheets/sheet{id}.xml': {
      transformElementAttributes: (tag, attributes) => tag === 'pageSetup' ? { ...attributes, paperSize: 9, fitToWidth: 1, fitToHeight: 0 } : attributes,
      transform: xml => {
        const setup = getSelfClosingTagMarkup('pageSetUpPr', { fitToPage: 1 });
        if (findElement(xml, 'pageSetUpPr')) return setElement(xml, 'pageSetUpPr', setup, 'xl/worksheets/sheet{id}.xml', 'worksheet');
        const properties = findElement(xml, 'sheetPr');
        return properties ? appendMarkupInsideElement(xml, properties, setup) : setElement(xml, 'sheetPr', `<sheetPr>${setup}</sheetPr>`, 'xl/worksheets/sheet{id}.xml', 'worksheet');
      },
    },
  } } };
  return write(measurementWorkbook(m), { fontFamily: 'Arial', fontSize: 10, features: [printing] }).toBlob();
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
  // Memória de cálculo e alterações da quantidade contratada (só aparecem quando existem).
  const withCalc = m.services.filter(s => s.calc?.some(l => l.label || calcLineQuantity(l) !== 0));
  if (withCalc.length) {
    pdf.addPage('a4', 'landscape'); y = 16; text('MEMÓRIA DE CÁLCULO', 12, true); y += 2;
    for (const s of withCalc) {
      text(`${s.code || '—'} — ${s.description} | Total: ${quantity(calcTotal(s.calc))} ${s.unit}`, 9, true);
      for (const l of s.calc ?? []) {
        if (!l.label && calcLineQuantity(l) === 0) continue;
        const factors = [l.count, l.length, l.width, l.height].filter(v => v != null).map(v => quantity(v as number)).join(' × ') || '—';
        text(`    ${l.deduct ? '(-) ' : ''}${l.label || 'Medida'}: ${factors} = ${quantity(calcLineQuantity(l))} ${s.unit}`, 8);
      }
      y += 1.5;
    }
  }
  const changed = m.services.filter(s => s.changes?.length);
  if (changed.length) {
    if (y > 150) { pdf.addPage('a4', 'landscape'); y = 16; } else y += 6;
    text('ALTERAÇÕES DA QUANTIDADE CONTRATADA', 12, true); y += 1;
    for (const s of changed) for (const c of s.changes ?? []) text(`${s.code || '—'} — ${s.description}: ${formatDate(c.date)} | ${quantity(c.from)} para ${quantity(c.to)} ${s.unit} | ${c.reason}`, 8);
  }
  // Assinaturas: uma coluna por responsável, com linha, nome, registro e função.
  if (y + 36 > pdf.internal.pageSize.getHeight() - 16) { pdf.addPage('a4', 'landscape'); y = 16; }
  y += 18;
  const colWidth = (pdf.internal.pageSize.getWidth() - 24 - 20) / 3;
  signersOf(m).forEach((signer, i) => {
    const x = 12 + i * (colWidth + 10), mid = x + colWidth / 2;
    pdf.setDrawColor(35, 47, 62); pdf.setLineWidth(.3); pdf.line(x, y, x + colWidth, y);
    pdf.setTextColor(35, 47, 62); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); if (signer.name) pdf.text(signer.name, mid, y + 5, { align: 'center', maxWidth: colWidth });
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); if (signer.registry) pdf.text(signer.registry, mid, y + 9.5, { align: 'center', maxWidth: colWidth });
    const entity = signer.role === 'Contratada' ? m.contractor : signer.role === 'Contratante' ? m.client : '';
    pdf.text(entity ? `${signer.role} — ${entity}` : signer.role, mid, y + 14, { align: 'center', maxWidth: colWidth });
  });
  y += 20;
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
    const dimensions = await photoDimensions(p.data);
    pdf.addPage('a4', dimensions.width > dimensions.height ? 'landscape' : 'portrait'); y = 18;
    const pageWidth = pdf.internal.pageSize.getWidth(), pageHeight = pdf.internal.pageSize.getHeight();
    const photoWidth = pageWidth - 30;
    text(`B.M. ${m.number} — ${m.work}`, 12, true); text(`${s.group} | ${s.code} — ${s.description}`, 11, true);
    if (s.notes) text(`Observações: ${s.notes}`, 9);
    const label = figureLabel(++number, p.caption);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10);
    const caption = pdf.splitTextToSize(label, photoWidth) as string[];
    const room = Math.max(20, pageHeight - 22 - y - caption.length * 5 - 8);
    const { width: w, height: h } = fitPhoto(dimensions.width, dimensions.height, photoWidth, room);
    const x = (pageWidth - w) / 2;
    pdf.addImage(p.data, 'JPEG', x, y, w, h); pdf.setDrawColor(180, 190, 203); pdf.setLineWidth(.2); pdf.rect(x, y, w, h);
    y += h + 6; pdf.text(caption, pageWidth / 2, y, { align: 'center' });
  }
  for (let i = 1; i <= pdf.getNumberOfPages(); i++) { pdf.setPage(i); pdf.setFontSize(8); pdf.setFont('helvetica', 'normal'); pdf.text(`B.M. ${m.number} · Página ${i} de ${pdf.getNumberOfPages()}`, 12, pdf.internal.pageSize.getHeight() - 7); }
  return pdf.output('blob');
}