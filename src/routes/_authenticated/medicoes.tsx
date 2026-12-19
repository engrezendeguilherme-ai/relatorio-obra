import { createFileRoute, Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { ArrowDown, ArrowDownAZ, ArrowLeft, ArrowUp, Calculator, Download, MapPin, Pencil, Plus, Save, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { PlanBoard } from '@/components/plan-board';
import { MeasurementServiceEditor } from '@/components/measurement-service-editor';
import { measurementsOptions, useMeasurements } from '@/hooks/use-measurements';
import { measurementGroupTotals, measurementWarnings, moveService, setSigner, signersOf, sortServices, measurementSuggestions, measurementPieces, removeMeasurementPlan, measurementTotals, money, newMeasurement, newService, nextMeasurement, quantity, serviceTotals, validateMeasurement, validateService, type Measurement } from '@/lib/measurement-model';
import { supabase } from '@/integrations/supabase/client';

export const Route = createFileRoute('/_authenticated/medicoes')({
  validateSearch: (s: Record<string, unknown>): { id?: string } => typeof s['id'] === 'string' ? { id: s['id'] } : {},
  loader: async ({ context }) => {
    const { data } = await supabase.auth.getSession();
    const accountId = data.session?.user.id ?? '';
    await context.queryClient.ensureQueryData(measurementsOptions(accountId));
    return { accountId };
  },
  head: () => ({ meta: [
    { title: 'Medição de serviços | Relatórios da estrutura metálica' },
    { name: 'description', content: 'Boletins de medição com quantidades, valores, acumulados e fotos dos serviços.' },
    { property: 'og:title', content: 'Medição de serviços' }, { property: 'og:description', content: 'Registre serviços medidos e suas fotos com salvamento privado.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  pendingComponent: () => <main className="workspace"><p role="status">Abrindo suas medições...</p></main>,
  errorComponent: () => <main className="workspace"><h1>Não foi possível abrir as medições</h1><p>Verifique sua conexão e tente novamente. Nenhum boletim foi substituído.</p><Button onClick={() => window.location.reload()}>Tentar novamente</Button><Button asChild variant="outline"><Link to="/">Voltar ao relatório</Link></Button></main>,
  notFoundComponent: () => <main className="workspace"><h1>Medição não encontrada</h1><Link to="/medicoes">Ver medições</Link></main>,
  component: Measurements,
});

function Measurements() {
  const { accountId } = Route.useLoaderData();
  const store = useMeasurements(accountId), { id } = Route.useSearch(), navigate = Route.useNavigate();
  const m = store.measurements.find(x => x.id === id);
  const [editing, setEditing] = useState<string | null>(null), [busy, setBusy] = useState('');
  const input = useRef<HTMLInputElement>(null), planInput = useRef<HTMLInputElement>(null);
  const [planId, setPlanId] = useState('');
  const t = m ? measurementTotals(m) : null, groups = m ? measurementGroupTotals(m) : [], warnings = m ? measurementWarnings(m) : [];
  const service = m?.services.find(s => s.id === editing);
  const select = (value?: string) => { setEditing(null); void navigate({ search: value ? { id: value } : {} }); };
  const update = (fn: (value: Measurement) => Measurement) => m ? store.update(m.id, fn) : Promise.reject(new Error('Boletim não encontrado.'));
  const sign = (role: string, change: { name?: string; registry?: string }) => { void update(value => setSigner(value, role, change)).catch(() => {}); };
  const patch = (change: Partial<Measurement>) => { void update(value => ({ ...value, ...change })).catch(() => {}); };
  async function create(next = newMeasurement()) { try { await store.save(next); select(next.id); } catch { toast.error('Não foi possível salvar o boletim no aparelho.'); } }
  async function importFile(file: File) {
    setBusy('import');
    try {
      const { importMeasurement } = await import('@/lib/measurement-import'); const next = await importMeasurement(file);
      const existing = store.measurements.find(x => x.work === next.work && x.number === next.number && x.order === next.order && x.start === next.start && x.end === next.end);
      if (existing) { select(existing.id); toast.info('Este boletim já foi importado. Seus dados e fotos foram preservados.'); return; }
      await store.save(next); select(next.id); toast.success(`${next.services.length} serviços importados da planilha`);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível importar a planilha.'); }
    finally { setBusy(''); }
  }
  async function addPlans(files: File[]) {
    setBusy('plans');
    try {
      const { loadPlanFile } = await import('@/lib/plan-files');
      for (const file of files) {
        const sheets = await loadPlanFile(file);
        await update(value => ({ ...value, plans: [...(value.plans ?? []), ...sheets] }));
        if (sheets[0]) setPlanId(sheets[0].id);
      }
      toast.success('Planta anexada ao boletim');
    } catch { toast.error('Não foi possível anexar a planta. Tente um PDF ou uma imagem.'); }
    finally { setBusy(''); }
  }
  async function exportFile(format: 'PDF' | 'Excel') {
    if (!m) return;
    const error = validateMeasurement(m) ?? m.services.map(validateService).find(Boolean);
    if (error) { toast.error(error); return; }
    setBusy(format);
    try { const exports = await import('@/lib/measurement-export'); const blob = format === 'PDF' ? await exports.measurementPdf(m) : await exports.measurementExcel(m);
      const { deliverFile } = await import('@/lib/report-export'); await deliverFile(blob, `Boletim-${m.number || 'medicao'}.${format === 'PDF' ? 'pdf' : 'xlsx'}`);
    } catch { toast.error('Não foi possível gerar o arquivo. Tente novamente.'); }
    finally { setBusy(''); }
  }
  return <><header className="app-header"><div className="header-inner"><div className="brand"><div className="brand-symbol"><Calculator /></div><div><div className="brand-name">Medição de serviços</div><div className="brand-subtitle">Boletins e registros fotográficos</div></div></div><Button asChild variant="outline"><Link to="/"><ArrowLeft />Voltar ao relatório</Link></Button></div></header>
    <main className="workspace measurement-workspace"><div className="page-heading"><div><h1>{m ? `Boletim de medição nº ${m.number || '—'}` : 'Suas medições'}</h1><p>Registre quantidades e fotos. Os valores são calculados automaticamente.</p></div><span role="status" className="save-status">{store.status === 'saved' ? 'Salvo neste aparelho' : store.status === 'saving' ? 'Salvando no aparelho...' : 'Falha no salvamento'}</span></div>
      {store.error && <div role="alert" className="form-error"><p>{store.error}</p><Button variant="outline" onClick={() => void store.retry().catch(() => {})}><Save />Tentar salvar novamente</Button></div>}
      <nav className="measurement-actions" aria-label="Ações da medição"><Button variant="outline" onClick={() => select()}>Todos os boletins</Button><Button onClick={() => void create()} disabled={!!busy}><Plus />Novo boletim</Button><Button variant="outline" onClick={() => input.current?.click()} disabled={!!busy}><Upload />{busy === 'import' ? 'Importando...' : 'Importar planilha'}</Button></nav>
      <input ref={input} type="file" accept=".xlsx" hidden aria-label="Planilha de medição" onChange={e => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ''; }} />
      {!m ? <>{id && <p role="alert">O boletim selecionado não foi encontrado.</p>}{!store.measurements.length ? <section className="empty-pieces"><Calculator size={32} /><h2>Nenhuma medição cadastrada</h2><p>Importe a planilha enviada ou comece um boletim vazio. Suas inspeções permanecem separadas.</p></section> : <div className="archive-grid">{store.measurements.map(item => <article className="archive-card" key={item.id}><h2>{item.work || 'Obra não informada'}</h2><p>B.M. nº {item.number} · {item.services.length} serviços · {item.services.reduce((n, s) => n + s.photos.length, 0)} fotos</p><p className="font-semibold mt-2">Período: {money(measurementTotals(item).period)}</p><div className="measurement-actions mt-4"><Button asChild variant="outline"><Link to="/medicoes" search={{ id: item.id }}><Pencil />Abrir boletim</Link></Button><Button variant="ghost" aria-label={`Excluir boletim ${item.number} de ${item.work}`} onClick={() => { if (window.confirm('Excluir este boletim e suas fotos? Esta ação não pode ser desfeita.')) void store.remove(item.id).catch(() => {}); }}><Trash2 />Excluir</Button></div></article>)}</div>}</> : <>
        <section className="measurement-section"><h2 className="section-title">Dados do boletim</h2><div className="form-grid">
          {([['work', 'Obra'], ['client', 'Contratante'], ['contractor', 'Contratada'], ['location', 'Local'], ['number', 'Número do boletim'], ['order', 'Ordem de serviço nº']] as const).map(([key, label]) => <label className="field" key={key}>{label}<input value={m[key]} onChange={e => patch({ [key]: e.target.value })} /></label>)}
          {([['firstDate', 'Data da primeira medição'], ['start', 'Início do período'], ['end', 'Fim do período']] as const).map(([key, label]) => <label className="field" key={key}>{label}<input type="date" value={m[key]} onChange={e => patch({ [key]: e.target.value })} /></label>)}
          <label className="field">Retenção contratual (%)<input type="number" min="0" max="100" step="any" inputMode="decimal" value={m.retention} onChange={e => patch({ retention: Number(e.target.value) })} /></label>
          <label className="field full">Observações do boletim<textarea rows={2} value={m.notes} onChange={e => patch({ notes: e.target.value })} /></label>
        </div>{validateMeasurement(m) && <p role="alert" className="form-error mt-3">{validateMeasurement(m)}</p>}</section>
        <section className="measurement-section"><div className="measurement-actions justify-between"><h2 className="section-title">Planta da medição (opcional)</h2><Button variant="outline" disabled={!!busy} onClick={() => planInput.current?.click()}><Upload />{busy === 'plans' ? 'Anexando planta...' : 'Anexar planta'}</Button></div>
          <input ref={planInput} type="file" accept="application/pdf,image/*" multiple hidden aria-label="Planta da medição" onChange={e => { void addPlans(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          <p className="section-description">Envie um PDF ou imagem. Em “Editar / fotos”, marque onde o serviço foi medido. Toque em um pin para abrir o serviço.</p>
          {!!m.plans?.length && <><PlanBoard plans={m.plans} pieces={measurementPieces(m)} segments={[]} markerLabel="Serviço" planId={planId} onPlanChange={setPlanId} onSelect={piece => setEditing(piece.id)} /><div className="measurement-actions mt-3">{m.plans.map(plan => <Button key={plan.id} variant="ghost" aria-label={`Excluir planta ${plan.name}`} onClick={() => { if (window.confirm('Excluir esta planta e suas marcações? Os serviços e fotos serão mantidos.')) void update(value => removeMeasurementPlan(value, plan.id)).catch(() => {}); }}><Trash2 />{plan.name}</Button>)}</div></>}
        </section>
        <section className="measurement-section"><div className="measurement-actions justify-between"><h2 className="section-title">Serviços medidos ({m.services.length})</h2><div className="measurement-actions"><Button variant="outline" disabled={m.services.length < 2} onClick={() => { if (window.confirm('Ordenar os serviços de cada grupo pelo item (TS02, TS02.01, TS03…)?')) void update(value => sortServices(value, 'code')).catch(() => {}); }}><ArrowDownAZ />Ordenar por item</Button><Button onClick={() => { const s = newService(); void update(value => ({ ...value, services: [...value.services, s] })).then(() => setEditing(s.id)).catch(() => {}); }}><Plus />Adicionar serviço</Button></div></div><p className="section-description">Abra um serviço para editar quantidades, memória de cálculo, fotos e legendas. Use as setas para mudar a ordem dentro do grupo.</p>
          {!!warnings.length && <div role="status" className="measurement-warnings"><h3>Conferências ({warnings.length})</h3><ul>{warnings.map(w => <li key={w}>{w}</li>)}</ul></div>}
          {groups.map(g => <div className="measurement-group" key={g.group}><div className="measurement-group-head"><h3>{g.group} <span>· {g.services.length} serviços</span></h3><p>Contratado <b>{money(g.contracted)}</b> · Período <b>{money(g.period)}</b> · Acumulado <b>{money(g.current)}</b> · Saldo <b>{money(g.balance)}</b> · {quantity(g.percent)}% executado</p></div>
            <div className="measurement-services">{g.services.map((s, index) => { const x = serviceTotals(s); return <article className="measurement-service" key={s.id}><div className="min-w-0"><div className="eyebrow">{s.group || 'Sem grupo'} · {s.code || 'Sem item'}</div><h3>{s.description || 'Serviço em preenchimento'}</h3><p>{s.marker && <span><MapPin className="inline h-4 w-4" /> Marcado na planta · </span>}{quantity(s.period)} {s.unit} no período · {money(x.periodValue)} · {s.photos.length} fotos</p><p className={x.balance < 0 ? 'form-error' : 'text-muted-foreground'}>{x.status} · {quantity(x.percent)}% · Saldo: {quantity(x.balance)} {s.unit}</p></div><div className="measurement-actions"><Button variant="ghost" size="icon" disabled={index === 0} aria-label={`Mover serviço ${s.code} ${s.description} para cima`} onClick={() => void update(value => moveService(value, s.id, -1)).catch(() => {})}><ArrowUp /></Button><Button variant="ghost" size="icon" disabled={index === g.services.length - 1} aria-label={`Mover serviço ${s.code} ${s.description} para baixo`} onClick={() => void update(value => moveService(value, s.id, 1)).catch(() => {})}><ArrowDown /></Button><Button variant="outline" aria-label={`Editar serviço ${s.code} ${s.description}`} onClick={() => setEditing(s.id)}><Pencil />Editar / fotos</Button><Button variant="ghost" size="icon" aria-label={`Excluir serviço ${s.code} ${s.description}`} onClick={() => { if (window.confirm('Excluir este serviço e suas fotos?')) void update(value => ({ ...value, services: value.services.filter(item => item.id !== s.id) })).catch(() => {}); }}><Trash2 /></Button></div></article>; })}</div></div>)}
        </section>
        {t && <section className="measurement-section"><h2 className="section-title">Resumo financeiro</h2><div className="measurement-calc">{[['Contratado', t.contracted], ['Acumulado anterior', t.previous], ['Medição do período', t.period], ['Acumulado atual', t.current], ['Saldo a medir', t.balance], ['Retenção', t.retained], ['Líquido a faturar', t.net]].map(([label, value]) => <span key={String(label)}>{label}<b>{money(Number(value))}</b></span>)}</div><p className="hint mt-3">Todos os grupos entram nos totais. O PDF inclui as fotos; o Excel traz serviços, resumo e legendas.</p></section>}
        <section className="measurement-section"><h2 className="section-title">Assinaturas</h2><p className="section-description">Nome e registro (CREA, CPF ou matrícula) saem abaixo da linha de assinatura no PDF e no Excel.</p><div className="measurement-signers">{signersOf(m).map(signer => <div className="signer-card" key={signer.role}><strong>{signer.role}</strong><label className="field">Nome<input value={signer.name} onChange={e => sign(signer.role, { name: e.target.value })} /></label><label className="field">Registro<input value={signer.registry} onChange={e => sign(signer.role, { registry: e.target.value })} placeholder="CREA, CPF ou matrícula" /></label></div>)}</div></section>
        <div className="measurement-actions"><Button disabled={!!busy || !m.services.length} onClick={() => void exportFile('PDF')}><Download />{busy === 'PDF' ? 'Gerando PDF...' : 'Baixar PDF com fotos'}</Button><Button variant="outline" disabled={!!busy || !m.services.length} onClick={() => void exportFile('Excel')}><Download />{busy === 'Excel' ? 'Gerando Excel...' : 'Baixar Excel'}</Button><Button variant="outline" disabled={!!busy || store.status !== 'saved'} onClick={() => { if (window.confirm('Criar o próximo boletim com o acumulado atual como anterior? Quantidades do novo período e fotos começam vazias.')) void create(nextMeasurement(m)); }}>Criar próximo período</Button></div>
      </>}
      <p className="local-note mt-6">Medições e fotos são privadas da sua conta, salvas primeiro no aparelho e sincronizadas quando a conexão volta.</p>
    </main>
    {m && service && <MeasurementServiceEditor key={service.id} suggestions={measurementSuggestions(store.measurements)} plans={m.plans ?? []} pieces={measurementPieces(m)} service={service} onClose={() => setEditing(null)} onChange={fn => update(value => ({ ...value, services: value.services.map(s => s.id === service.id ? fn(s) : s) }))} />}
  </>;
}
