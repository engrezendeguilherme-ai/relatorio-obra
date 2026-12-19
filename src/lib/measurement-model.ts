import type { Piece, PiecePhoto, PlanMarker, PlanSheet } from './report-model';

export interface MeasurementService {
  marker?: PlanMarker | null;
  id: string; group: string; code: string; description: string; unit: string;
  contracted: number; price: number; previous: number; period: number; notes: string; photos: PiecePhoto[];
}
export interface Measurement {
  plans?: PlanSheet[];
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
  return null;
}
export function validateMeasurement(m: Measurement): string | null {
  if (!Number.isFinite(m.retention) || m.retention < 0 || m.retention > 100) return 'A retenção deve ficar entre 0% e 100%.';
  if (m.start && m.end && m.end < m.start) return 'O fim do período não pode ser anterior ao início.';
  return null;
}
export function nextMeasurement(m: Measurement): Measurement {
  return { ...structuredClone(m), id: crypto.randomUUID(), number: String((Number(m.number) || 0) + 1), start: '', end: '', notes: '',
    services: m.services.map(s => ({ ...s, id: crypto.randomUUID(), previous: s.previous + s.period, period: 0, notes: '', photos: [] })) };
}