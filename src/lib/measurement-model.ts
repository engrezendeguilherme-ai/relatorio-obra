import type { Piece, PiecePhoto, PlanMarker, PlanSheet } from './report-model';

/** Uma linha da memória de cálculo: campos vazios são ignorados e os preenchidos são multiplicados. */
export interface CalcLine { id: string; label: string; count: number | null; length: number | null; width: number | null; height: number | null; deduct: boolean; }
/** Registro de alteração da quantidade contratada (aditivo, supressão ou correção). */
export interface ContractChange { id: string; date: string; from: number; to: number; reason: string; }
export interface Signer { role: string; name: string; registry: string; }
export interface MeasurementService {
  calc?: CalcLine[]; changes?: ContractChange[];
  marker?: PlanMarker | null;
  id: string; group: string; code: string; description: string; unit: string;
  contracted: number; price: number; previous: number; period: number; notes: string; photos: PiecePhoto[];
}
export interface Measurement {
  plans?: PlanSheet[]; signers?: Signer[];
  id: string; work: string; client: string; contractor: string; location: string;
  number: string; order: string; firstDate: string; start: string; end: string;
  retention: number; notes: string; services: MeasurementService[];
}
export function newMeasurement(): Measurement {
  return { id: crypto.randomUUID(), work: '', client: '', contractor: '', location: '', number: '1', order: '', firstDate: '', start: '', end: '', retention: 0, notes: '', services: [] };
}
export function newService(): MeasurementService {
  return { id: crypto.randomUUID(), group: '', code: '', description: '', unit: 'm²', contracted: 0, price: 0, previous: 0, period: 0, notes: '', photos: [] };
}
/** Reuse labels from the account's saved bulletins without changing historical services. */
export function measurementSuggestions(measurements: Measurement[]) {
  function labels(key: 'group' | 'description') {
    const unique = new Map<string, string>();
    for (const m of measurements) for (const s of m.services) {
      const value = s[key].trim();
      const identity = value.toLocaleLowerCase('pt-BR');
      if (value && !unique.has(identity)) unique.set(identity, value);
    }
    return [...unique.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }
  return { groups: labels('group'), descriptions: labels('description') };
}
/** Adapt service locations to the shared zoomable plan and document renderer. */
export function measurementPieces(m: Measurement): Piece[] {
  return m.services.map((s, index) => ({ id: s.id, segmentId: 'measurement', code: s.code || String(index + 1), name: s.description, location: '', condition: '', quantity: s.period, notes: s.notes, issues: [], photos: s.photos, marker: s.marker ?? null }));
}
export function removeMeasurementPlan(m: Measurement, planId: string): Measurement {
  return { ...m, plans: (m.plans ?? []).filter(p => p.id !== planId), services: m.services.map(s => s.marker?.planId === planId ? { ...s, marker: null } : s) };
}
export const money = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const quantity = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function serviceTotals(s: MeasurementService) {
  const current = s.previous + s.period;
  return { current, balance: s.contracted - current, percent: s.contracted > 0 ? current / s.contracted * 100 : 0,
    contractedValue: cents(s.contracted * s.price), previousValue: cents(s.previous * s.price), periodValue: cents(s.period * s.price),
    currentValue: cents(current * s.price), balanceValue: cents((s.contracted - current) * s.price),
    status: current > s.contracted ? 'Acima do contratado' : current === s.contracted && s.contracted > 0 ? 'Concluído' : current > 0 ? 'Em andamento' : 'Não iniciado' };
}
export function measurementTotals(m: Measurement) {
  const t = m.services.reduce((sum, s) => { const row = serviceTotals(s); return {
    contracted: cents(sum.contracted + row.contractedValue), previous: cents(sum.previous + row.previousValue),
    period: cents(sum.period + row.periodValue), current: cents(sum.current + row.currentValue), balance: cents(sum.balance + row.balanceValue),
  }; }, { contracted: 0, previous: 0, period: 0, current: 0, balance: 0 });
  const retained = cents(t.period * m.retention / 100);
  return { ...t, retained, net: cents(t.period - retained), percent: t.contracted > 0 ? t.current / t.contracted * 100 : 0 };
}
export function validateService(s: MeasurementService): string | null {
  if (!s.description.trim()) return 'Informe a descrição do serviço.';
  if (!s.unit.trim()) return 'Informe a unidade.';
  if ([s.contracted, s.price, s.previous, s.period].some(n => !Number.isFinite(n) || n < 0)) return 'Quantidades e preço devem ser números maiores ou iguais a zero.';
  if (s.calc?.some(l => [l.count, l.length, l.width, l.height].some(v => v != null && (!Number.isFinite(v) || v < 0)))) return 'As medidas da memória de cálculo devem ser números maiores ou iguais a zero.';
  if (calcTotal(s.calc) < 0) return 'As deduções da memória de cálculo superam a quantidade medida.';
  return null;
}
export function validateMeasurement(m: Measurement): string | null {
  if (!Number.isFinite(m.retention) || m.retention < 0 || m.retention > 100) return 'A retenção deve ficar entre 0% e 100%.';
  if (m.start && m.end && m.end < m.start) return 'O fim do período não pode ser anterior ao início.';
  return null;
}
export function nextMeasurement(m: Measurement): Measurement {
  return { ...structuredClone(m), id: crypto.randomUUID(), number: String((Number(m.number) || 0) + 1), start: '', end: '', notes: '',
    services: m.services.map(s => ({ ...s, id: crypto.randomUUID(), previous: s.previous + s.period, period: 0, notes: '', photos: [], calc: [], ...(s.changes ? { changes: structuredClone(s.changes) } : {}) })) };
}
/* ---------- Memória de cálculo ---------- */
const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
export function newCalcLine(): CalcLine { return { id: crypto.randomUUID(), label: '', count: null, length: null, width: null, height: null, deduct: false }; }
/** Produto dos campos preenchidos (quantidade × comprimento × largura × altura). Linha totalmente vazia vale zero. */
export function calcLineQuantity(l: CalcLine): number {
  const factors = [l.count, l.length, l.width, l.height].filter((v): v is number => v != null && Number.isFinite(v));
  return factors.length ? round3(factors.reduce((a, b) => a * b, 1)) : 0;
}
/** Soma das linhas, descontando as marcadas como dedução (vãos, aberturas, áreas já medidas). */
export function calcTotal(lines: readonly CalcLine[] = []): number {
  return round3(lines.reduce((sum, l) => sum + (l.deduct ? -1 : 1) * calcLineQuantity(l), 0));
}

/* ---------- Quantidade contratada: alterações registradas ---------- */
/** Com medição lançada, a quantidade contratada só muda por registro justificado. */
export const contractedLocked = (s: MeasurementService) => s.previous > 0 || s.period > 0 || !!s.changes?.length;
export function validateContractChange(s: MeasurementService, to: number, reason: string): string | null {
  if (!Number.isFinite(to) || to < 0) return 'A nova quantidade contratada deve ser um número maior ou igual a zero.';
  if (to === s.contracted) return 'A nova quantidade é igual à atual.';
  if (!reason.trim()) return 'Informe o motivo da alteração (ex.: aditivo nº 1, correção de projeto).';
  return null;
}
export function changeContracted(s: MeasurementService, to: number, reason: string, date: string): MeasurementService {
  const error = validateContractChange(s, to, reason); if (error) throw new Error(error);
  return { ...s, contracted: to, changes: [...(s.changes ?? []), { id: crypto.randomUUID(), date, from: s.contracted, to, reason: reason.trim() }] };
}

/* ---------- Grupos, subtotais e ordenação ---------- */
export const groupLabel = (s: MeasurementService) => s.group || 'Sem grupo';
export function measurementGroupTotals(m: Measurement) {
  return [...new Set(m.services.map(groupLabel))].map(group => {
    const services = m.services.filter(s => groupLabel(s) === group);
    return { group, services, ...measurementTotals({ ...m, services }) };
  });
}
const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
/** Ordena dentro de cada grupo (TS02 < TS02.01 < TS06.1 < TS06.10) mantendo a ordem dos grupos. */
export function sortServices(m: Measurement, by: 'code' | 'description' = 'code'): Measurement {
  const order = [...new Set(m.services.map(groupLabel))];
  const services = [...m.services].sort((a, b) => order.indexOf(groupLabel(a)) - order.indexOf(groupLabel(b)) || collator.compare(a[by], b[by]) || collator.compare(a.description, b.description));
  return { ...m, services };
}
/** Troca o serviço com o vizinho anterior/seguinte do mesmo grupo. */
export function moveService(m: Measurement, id: string, direction: -1 | 1): Measurement {
  const i = m.services.findIndex(s => s.id === id); if (i < 0) return m;
  const group = groupLabel(m.services[i]!);
  let j = i + direction;
  while (j >= 0 && j < m.services.length && groupLabel(m.services[j]!) !== group) j += direction;
  if (j < 0 || j >= m.services.length) return m;
  const services = [...m.services]; [services[i], services[j]] = [services[j]!, services[i]!];
  return { ...m, services };
}

/* ---------- Conferências (avisos que não bloqueiam) ---------- */
function codes(list: string[]) { return list.length > 12 ? `${list.slice(0, 12).join(', ')} e mais ${list.length - 12}` : list.join(', '); }
export function measurementWarnings(m: Measurement): string[] {
  const out: string[] = [];
  const seen = new Map<string, { code: string; n: number }>();
  for (const s of m.services) {
    const code = s.code.trim(); if (!code) continue;
    const key = `${groupLabel(s).toLocaleLowerCase('pt-BR')}|${code.toLocaleLowerCase('pt-BR')}`;
    const entry = seen.get(key) ?? { code, n: 0 }; entry.n++; seen.set(key, entry);
  }
  const repeated = [...seen.values()].filter(e => e.n > 1).map(e => `${e.code} (${e.n}×)`);
  if (repeated.length) out.push(`Itens repetidos no mesmo grupo, com valores contados mais de uma vez no contratado: ${codes(repeated)}.`);
  const mismatch = m.services.filter(s => s.calc?.some(l => calcLineQuantity(l) !== 0) && Math.abs(calcTotal(s.calc) - s.period) > 0.0005).map(s => s.code || s.description);
  if (mismatch.length) out.push(`Quantidade do período diferente da memória de cálculo em: ${codes(mismatch)}.`);
  const over = m.services.filter(s => s.previous + s.period > s.contracted).map(s => s.code || s.description);
  if (over.length) out.push(`Acumulado acima do contratado em: ${codes(over)}.`);
  const noPrice = m.services.filter(s => s.period > 0 && s.price === 0).map(s => s.code || s.description);
  if (noPrice.length) out.push(`Serviço medido sem preço unitário em: ${codes(noPrice)}.`);
  return out;
}

/* ---------- Assinaturas ---------- */
export const signerRoles = ['Contratada', 'Fiscalização', 'Contratante'] as const;
export function signersOf(m: Measurement): Signer[] {
  return signerRoles.map(role => m.signers?.find(s => s.role === role) ?? { role, name: '', registry: '' });
}
export function setSigner(m: Measurement, role: string, change: Partial<Pick<Signer, 'name' | 'registry'>>): Measurement {
  return { ...m, signers: signersOf(m).map(s => s.role === role ? { ...s, ...change } : s) };
}
