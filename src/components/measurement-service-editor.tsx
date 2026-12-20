import { rotatePhoto } from '@/lib/photo-layout';
import { useRef, useState } from 'react';
import { Camera, Loader2, MapPin, Plus, RotateCw, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { ContinuousCamera } from './continuous-camera';
import { compressPhoto, formatDate, type Piece, type PlanSheet } from '@/lib/report-model';
import { PlanBoard } from './plan-board';
import { calcLineQuantity, calcTotal, changeContracted, contractedLocked, money, newCalcLine, quantity, serviceTotals, validateContractChange, validateService, type CalcLine, type MeasurementService } from '@/lib/measurement-model';

export function MeasurementServiceEditor({ service, onChange, onClose, plans = [], pieces = [], suggestions = { groups: [], descriptions: [] } }: {
  suggestions?: { groups: string[]; descriptions: string[] };
  plans?: PlanSheet[]; pieces?: Piece[];
  service: MeasurementService; onChange: (change: (s: MeasurementService) => MeasurementService) => Promise<void>; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false), [camera, setCamera] = useState(false), [showError, setShowError] = useState(false);
  const files = useRef<HTMLInputElement>(null), capture = useRef<HTMLInputElement>(null);
  const [placing, setPlacing] = useState(false), [planId, setPlanId] = useState(service.marker?.planId ?? plans[0]?.id ?? '');
  const markedPlan = plans.find(p => p.id === service.marker?.planId);
  const t = serviceTotals(service), validation = validateService(service);
  function patch(change: Partial<MeasurementService>) { void onChange(s => ({ ...s, ...change })).catch(() => {}); }
  const locked = contractedLocked(service), lines = service.calc ?? [], calcSum = calcTotal(lines);
  const [newQty, setNewQty] = useState(''), [reason, setReason] = useState(''), [changeDate, setChangeDate] = useState(() => new Date().toISOString().slice(0, 10));
  function patchLine(id: string, change: Partial<CalcLine>) { void onChange(s => ({ ...s, calc: (s.calc ?? []).map(l => l.id === id ? { ...l, ...change } : l) })).catch(() => {}); }
  function registerChange() {
    const to = Number(newQty), error = newQty === '' ? 'Informe a nova quantidade contratada.' : validateContractChange(service, to, reason);
    if (error) { toast.error(error); return; }
    try { void onChange(s => changeContracted(s, to, reason, changeDate)).then(() => { setNewQty(''); setReason(''); toast.success('Alteração registrada no histórico do serviço.'); }).catch(() => {}); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível registrar a alteração.'); }
  }
  async function photos(list: File[]) {
    setBusy(true);
    try { for (const f of list) { const p = await compressPhoto(f); await onChange(s => ({ ...s, photos: [...s.photos, p] })); } }
    catch { toast.error('Não foi possível anexar uma foto. Confira o formato e o espaço disponível no aparelho.'); }
    finally { setBusy(false); }
  }
  async function turnPhoto(id: string) {
    const photo = service.photos.find(p => p.id === id); if (!photo || busy) return;
    setBusy(true);
    try { const rotated = await rotatePhoto(photo); await onChange(s => ({ ...s, photos: s.photos.map(p => p.id === id ? { ...p, data: rotated.data, width: rotated.width, height: rotated.height, ...(rotated.shapes ? { shapes: rotated.shapes } : {}) } : p) })); }
    catch { toast.error('Não foi possível girar a foto. Tente novamente.'); }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="measurement-service-dialog"><DialogHeader><DialogTitle>Serviço da medição</DialogTitle><DialogDescription>Alterações e fotos são salvas automaticamente. Você pode adicionar as legendas depois.</DialogDescription></DialogHeader>
    <div className="form-grid">
      <div className="flex min-w-0 flex-col gap-2"><label className="field">Grupo / etapa<input value={service.group} onChange={e => patch({ group: e.target.value })} placeholder="Ex.: Casa de Força" /></label>
        {!!suggestions.groups.length && <label className="field">Grupos / etapas já cadastrados<select value="" onChange={e => { if (e.target.value) patch({ group: e.target.value }); }}><option value="">Escolher grupo / etapa existente…</option>{suggestions.groups.map(value => <option key={value} value={value}>{value}</option>)}</select></label>}
      </div>
      <label className="field">Item<input value={service.code} onChange={e => patch({ code: e.target.value })} placeholder="Ex.: 1.01" /></label>
      <div className="full flex min-w-0 flex-col gap-2"><label className="field">Descrição do serviço<input value={service.description} onChange={e => patch({ description: e.target.value })} /></label>
        {!!suggestions.descriptions.length && <label className="field">Descrições já cadastradas<select value="" onChange={e => { if (e.target.value) patch({ description: e.target.value }); }}><option value="">Escolher descrição existente…</option>{suggestions.descriptions.map(value => <option key={value} value={value}>{value}</option>)}</select></label>}
        <p className="hint">Escolha uma opção de seus boletins ou escreva um novo texto nos campos acima. Quantidades, preços e fotos não são alterados.</p>
      </div>
      <label className="field">Unidade<input value={service.unit} onChange={e => patch({ unit: e.target.value })} placeholder="m², m³, un, kg..." /></label>
      {([['contracted', 'Quantidade contratada'], ['price', 'Preço unitário (R$)'], ['previous', 'Quantidade acumulada anterior'], ['period', 'Quantidade do período']] as const).map(([key, label]) => <label key={key} className="field">{label}<input type="number" min="0" step="any" inputMode="decimal" readOnly={key === 'contracted' && locked} aria-readonly={key === 'contracted' && locked} value={service[key]} onChange={e => patch({ [key]: Number(e.target.value) })} /></label>)}
      {locked && <p className="hint full">A quantidade contratada fica protegida depois que o serviço tem medição. Para alterá-la (aditivo, supressão ou correção), registre o ajuste na seção abaixo.</p>}
      <label className="field full">Observações do serviço<textarea rows={3} value={service.notes} onChange={e => patch({ notes: e.target.value })} /></label>
    </div>
    <div className="measurement-calc"><span>Acumulado atual <b>{quantity(t.current)} {service.unit}</b></span><span>Saldo a medir <b>{quantity(t.balance)} {service.unit}</b></span><span>Valor do período <b>{money(t.periodValue)}</b></span><span>Executado <b>{quantity(t.percent)}%</b></span></div>
    {t.balance < 0 && <p role="alert" className="form-error">A quantidade acumulada ultrapassa a contratada. Confira antes de faturar.</p>}
    <h3 className="section-title">Memória de cálculo</h3>
    <p className="hint">Preencha só as medidas que se aplicam: os campos preenchidos são multiplicados (ex.: comprimento × largura). Marque “Dedução” para vãos e áreas a descontar.</p>
    {lines.map((l, i) => <div className="calc-line" key={l.id}>
      <label className="field">Medida {i + 1}<input value={l.label} onChange={e => patchLine(l.id, { label: e.target.value })} placeholder="Ex.: Banzo superior" /></label>
      {([['count', 'Qtd.'], ['length', 'Comp.'], ['width', 'Larg.'], ['height', 'Alt.']] as const).map(([key, label]) => <label className="field" key={key}>{label}<input type="number" min="0" step="any" inputMode="decimal" value={l[key] ?? ''} onChange={e => patchLine(l.id, { [key]: e.target.value === '' ? null : Number(e.target.value) } as Partial<CalcLine>)} /></label>)}
      <label className="calc-deduct"><input type="checkbox" checked={l.deduct} onChange={e => patchLine(l.id, { deduct: e.target.checked })} />Dedução</label>
      <span className="calc-result" aria-label={`Resultado da medida ${i + 1}`}>= {l.deduct ? '−' : ''}{quantity(calcLineQuantity(l))}</span>
      <Button type="button" variant="ghost" size="icon" aria-label={`Excluir medida ${i + 1}`} onClick={() => void onChange(s => ({ ...s, calc: (s.calc ?? []).filter(x => x.id !== l.id) })).catch(() => {})}><Trash2 /></Button>
    </div>)}
    <div className="measurement-actions"><Button type="button" variant="outline" onClick={() => void onChange(s => ({ ...s, calc: [...(s.calc ?? []), newCalcLine()] })).catch(() => {})}><Plus />Adicionar medida</Button>
      {!!lines.length && <Button type="button" disabled={Math.max(0, calcSum) === service.period} onClick={() => patch({ period: Math.max(0, calcSum) })}>Usar total ({quantity(calcSum)} {service.unit}) como quantidade do período</Button>}</div>
    {!!lines.length && calcSum !== service.period && <p role="status" className="hint">A quantidade do período ({quantity(service.period)} {service.unit}) é diferente do total da memória de cálculo ({quantity(calcSum)} {service.unit}).</p>}
    <h3 className="section-title">Quantidade contratada — aditivos e ajustes</h3>
    <p className="hint">Quantidade contratada atual: {quantity(service.contracted)} {service.unit}. Cada alteração fica registrada com data e motivo e aparece no PDF e no Excel.</p>
    <div className="form-grid"><label className="field">Nova quantidade contratada<input type="number" min="0" step="any" inputMode="decimal" value={newQty} onChange={e => setNewQty(e.target.value)} /></label><label className="field">Data da alteração<input type="date" value={changeDate} onChange={e => setChangeDate(e.target.value)} /></label><label className="field full">Motivo<input value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex.: Aditivo nº 1 — acréscimo de área" /></label></div>
    <div className="measurement-actions"><Button type="button" variant="outline" onClick={registerChange}>Registrar alteração</Button></div>
    {!!service.changes?.length && <ul className="change-list">{service.changes.map(c => <li key={c.id}>{formatDate(c.date)} — {quantity(c.from)} → {quantity(c.to)} {service.unit} · {c.reason}</li>)}</ul>}
    <h3 className="section-title">Localização na planta (opcional)</h3>
    {!plans.length ? <p className="hint">Anexe uma planta no boletim para sinalizar onde este serviço foi medido.</p> : <>
      <div className="measurement-actions"><span>{markedPlan ? `Marcado em ${markedPlan.name}` : 'Sem marcação na planta.'}</span><Button type="button" variant="outline" onClick={() => setPlacing(v => !v)}><MapPin />{placing ? 'Fechar planta' : markedPlan ? 'Alterar posição' : 'Marcar na planta'}</Button>{service.marker && <Button type="button" variant="ghost" onClick={() => patch({ marker: null })}>Remover marcação</Button>}</div>
      {placing && <><p className="hint">Toque onde o serviço foi medido. Aproxime com dois dedos ou com + e −.</p><PlanBoard plans={plans} pieces={pieces} segments={[]} markerLabel="Serviço" planId={planId} onPlanChange={setPlanId} activeId={service.id} onPlace={marker => patch({ marker })} /></>}
    </>}
    <h3 className="section-title">Fotos da medição ({service.photos.length})</h3>
    <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => files.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <Upload />}Anexar fotos</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setCamera(true)}><Camera />Abrir câmera</Button></div>
    <input ref={files} type="file" accept="image/*" multiple hidden aria-label="Fotos do serviço" onChange={e => { void photos(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
    <input ref={capture} type="file" accept="image/*" capture="environment" hidden aria-label="Foto pela câmera do aparelho" onChange={e => { void photos(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
    {camera && <ContinuousCamera onPhoto={async f => { const p = await compressPhoto(f); await onChange(s => ({ ...s, photos: [...s.photos, p] })); }} onClose={() => setCamera(false)} onFallback={() => { setCamera(false); capture.current?.click(); }} />}
    <div className="measurement-photos">{service.photos.map((p, index) => <figure key={p.id}><img src={p.data} alt={p.caption || `Foto ${index + 1} do serviço`} width={p.width} height={p.height} loading="lazy" /><label className="field">Legenda da foto {index + 1}<input value={p.caption} onChange={e => { const caption = e.target.value; void onChange(s => ({ ...s, photos: s.photos.map(f => f.id === p.id ? { ...f, caption } : f) })).catch(() => {}); }} /></label><Button type="button" size="sm" variant="outline" disabled={busy} aria-label={`Girar foto ${index + 1}`} onClick={() => void turnPhoto(p.id)}><RotateCw />Girar foto</Button><Button type="button" size="sm" variant="ghost" disabled={busy} aria-label={`Excluir foto ${index + 1}`} onClick={() => { if (window.confirm('Excluir esta foto da medição?')) void onChange(s => ({ ...s, photos: s.photos.filter(f => f.id !== p.id) })).catch(() => {}); }}><Trash2 />Excluir foto</Button></figure>)}</div>
    {showError && validation && <p role="alert" className="form-error">{validation}</p>}
    <div className="dialog-actions"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Fechar</Button><Button type="button" disabled={busy} onClick={() => { setShowError(true); if (!validation) onClose(); }}>Concluir serviço</Button></div>
  </DialogContent></Dialog>;
}
