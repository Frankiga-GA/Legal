import { useMemo, useState } from 'react';
import {
  ArrowRight, CheckCircle2, ChevronDown, Cpu, Download, Eye, FileSearch,
  FileText, Loader2, Sparkles, X,
} from 'lucide-react';
import { askBackend } from '../services/geminiService';
import { buildReviewParts, completedReview, reviewLabel } from '../services/caseDocumentReview';
import { isModelAllowed } from '../services/subscriptionStore';

const MODELS = [
  ['groq', 'Groq · gratis'],
  ['deepseek-flash', 'DeepSeek · pago medio'],
  ['deepseek-pro', 'DeepSeek · pago avanzado'],
];

export default function CaseDocumentReview({ documents, onSaveReview, canSave, onClose, userPlan }) {
  const [documentId, setDocumentId] = useState('');
  const [partId, setPartId] = useState('');
  const [model, setModel] = useState('groq');
  const availableModels = MODELS.filter(([id]) => isModelAllowed(id, userPlan));
  const selectedModel = availableModels.some(([id]) => id === model) ? model : (availableModels[0]?.[0] || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unsaved, setUnsaved] = useState({});
  const indexed = useMemo(() => documents.map((doc) => ({
    doc, ...buildReviewParts(doc.content || ''),
  })), [documents]);
  const current = indexed.find(({ doc }) => String(doc.id) === documentId) || indexed[0];
  const part = current?.parts.find((item) => item.id === partId) || current?.parts[0];
  const pendingKey = current && part ? `${current.doc.id}:${part.id}` : '';
  const result = unsaved[pendingKey] || completedReview(current?.doc, part || {});
  const total = indexed.reduce((sum, item) => sum + item.parts.length, 0);
  const done = indexed.reduce((sum, item) => sum + item.parts.filter((p) => completedReview(item.doc, p)).length, 0);
  const currentDone = current?.parts.filter((p) => completedReview(current.doc, p)).length || 0;
  const percentage = total ? Math.round((done / total) * 100) : 0;

  const saveResult = async (review) => {
    let saved = false;
    try {
      saved = await onSaveReview(current.doc.id, current.version, part.id, review);
    } catch {
      saved = false;
    }
    if (!saved) {
      setError('El análisis se generó, pero no se pudo guardar. Puedes volver a intentar guardarlo.');
      return;
    }
    setUnsaved((prev) => {
      const next = { ...prev };
      delete next[pendingKey];
      return next;
    });
    setError('');
  };

  const analyze = async () => {
    if (!part || busy || !canSave || !selectedModel) return;
    setBusy(true);
    setError('');
    try {
      const text = await askBackend({
        prompt: `Analiza únicamente la parte ${part.index + 1} de ${current.parts.length} del documento. Identifica hechos, fechas, argumentos, posibles inconsistencias y preguntas pendientes. Cita páginas o fragmentos cuando estén disponibles. No concluyas sobre partes no revisadas.`,
        systemPrompt: 'Eres un asistente de análisis jurídico peruano. Usa el texto proporcionado, distingue hechos de inferencias y no inventes normas ni datos. Responde de forma concisa.',
        fileName: current.doc.name || 'Documento',
        fileText: part.text,
        provider: selectedModel,
        maxOutputTokens: 768,
        temperature: 0.1,
      });
      const review = { text, model: selectedModel, reviewedAt: new Date().toISOString(), scope: reviewLabel(part) };
      setUnsaved((prev) => ({ ...prev, [pendingKey]: review }));
      await saveResult(review);
    } catch (err) {
      setError(err?.message || 'No se pudo analizar esta parte.');
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    const sections = indexed.flatMap(({ doc, parts }) => parts
      .filter((p) => completedReview(doc, p))
      .map((p) => `${doc.name} · Parte ${p.index + 1} · ${reviewLabel(p)}\n${completedReview(doc, p).text}`));
    const blob = new Blob([`Revisiones guardadas: ${done} de ${total} partes.\n\n${sections.join('\n\n---\n\n')}`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'revision-expediente.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const fieldClass = 'w-full appearance-none rounded-lg border border-brand-gray bg-brand-dark py-2.5 pl-3 pr-9 text-sm text-brand-ivory outline-none transition focus:border-brand-accent focus:ring-2 focus:ring-brand-accent disabled:opacity-60';
  const selectArrow = <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-accent" />;

  return (
    <section aria-label="Revisión por partes" className="overflow-hidden rounded-2xl border border-brand-gray bg-brand-dark text-sm text-brand-ivory shadow-sm">
      <header className="flex items-start gap-3 border-b border-brand-gray px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-gray">
          <FileSearch aria-hidden="true" className="h-5 w-5 text-brand-ivory" />
        </div>
        <div className="min-w-0 flex-1">
          <h5 className="text-lg font-bold tracking-tight">Revisión por partes</h5>
          <p className="mt-0.5 text-xs leading-relaxed text-brand-accent">Analiza secciones del expediente y conserva cada resultado.</p>
        </div>
        <button type="button" aria-label="Cerrar revisión" disabled={busy || Object.keys(unsaved).length > 0} onClick={onClose}
          className="rounded-lg p-2 text-brand-accent transition hover:bg-brand-gray hover:text-brand-ivory disabled:opacity-40">
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </header>

      <div className="space-y-5 p-4 sm:p-6">
        <div className="rounded-xl border border-brand-gray bg-brand-black p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-brand-accent">Cobertura del expediente</p>
              <p className="mt-1 font-bold">{done} de {total} {total === 1 ? 'parte guardada' : 'partes guardadas'}</p>
            </div>
            <span className="rounded-full bg-brand-gray px-3 py-1 text-xs font-bold tabular-nums">{percentage}%</span>
          </div>
          <div role="progressbar" aria-label="Cobertura guardada" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}
            className="h-2 overflow-hidden rounded-full bg-brand-gray">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${percentage}%` }} />
          </div>
        </div>

        {!canSave && <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-brand-ivory">
          Necesitas permiso para guardar revisiones de este expediente.
        </p>}
        {!indexed.length ? <p className="text-brand-accent">No hay documentos para revisar.</p> : (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="flex items-center gap-2 text-xs font-semibold text-brand-accent"><FileText className="h-4 w-4" aria-hidden="true" /> Documento</span>
              <span className="relative block">
                <select className={fieldClass} disabled={busy} value={String(current.doc.id)}
                  onChange={(e) => { setDocumentId(e.target.value); setPartId(''); setError(''); }}>
                  {indexed.map(({ doc }) => <option key={doc.id} value={String(doc.id)}>{doc.name || 'Documento'}</option>)}
                </select>
                {selectArrow}
              </span>
            </label>
            <label className="block space-y-1.5">
              <span className="flex items-center gap-2 text-xs font-semibold text-brand-accent"><Cpu className="h-4 w-4" aria-hidden="true" /> Modelo de IA</span>
              <span className="relative block">
                <select className={fieldClass} disabled={busy || !availableModels.length} value={selectedModel} onChange={(e) => setModel(e.target.value)}>
                  {!availableModels.length && <option value="">Sin modelos disponibles</option>}
                  {MODELS.map(([id, label]) => <option key={id} value={id} disabled={!isModelAllowed(id, userPlan)}>
                    {label}{!isModelAllowed(id, userPlan) ? ' · No incluido en tu plan' : ''}
                  </option>)}
                </select>
                {selectArrow}
              </span>
            </label>
          </div>
        )}
        {current && !current.parts.length && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-brand-ivory">
          Este documento no tiene texto extraído disponible.
        </p>}
        {part && (
          <div className="space-y-4 rounded-xl border border-brand-gray bg-brand-black p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-brand-accent">Documento seleccionado</p>
                <h6 className="mt-1 font-bold">Parte {part.index + 1} de {current.parts.length}</h6>
                <p className="mt-1 text-xs text-brand-accent">{reviewLabel(part)} · {currentDone} de {current.parts.length} guardadas</p>
              </div>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${result && !unsaved[pendingKey] ? 'bg-emerald-500/15 text-emerald-600' : 'bg-brand-gray text-brand-accent'}`}>
                {result && !unsaved[pendingKey] && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                {unsaved[pendingKey] ? 'Sin guardar' : result ? 'Revisada' : 'Pendiente'}
              </span>
            </div>
            {current.parts.length > 1 && (
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-accent">Elegir parte</span>
                <span className="relative block">
                  <select className={fieldClass} disabled={busy} value={part.id}
                    onChange={(e) => { setPartId(e.target.value); setError(''); }}>
                    {current.parts.map((p) => <option key={p.id} value={p.id}>
                      {p.index + 1}. {reviewLabel(p)} · {completedReview(current.doc, p) ? 'Revisada' : 'Pendiente'}
                    </option>)}
                  </select>
                  {selectArrow}
                </span>
              </label>
            )}
            <details className="rounded-lg border border-brand-gray bg-brand-dark">
              <summary className="flex cursor-pointer items-center gap-2 px-3 py-2.5 text-xs font-semibold text-brand-accent">
                <Eye className="h-4 w-4" aria-hidden="true" /> Ver texto de esta parte
              </summary>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap border-t border-brand-gray p-3 text-xs leading-relaxed">{part.text}</pre>
            </details>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy || !canSave || !selectedModel} onClick={analyze}
                className="inline-flex items-center gap-2 rounded-lg bg-brand-gold px-4 py-2.5 text-sm font-bold text-brand-black transition hover:opacity-90 disabled:opacity-50">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
                {busy ? 'Analizando…' : result ? 'Reanalizar parte' : 'Analizar esta parte'}
              </button>
              {part.index < current.parts.length - 1 && (
                <button type="button" disabled={busy}
                  onClick={() => { setPartId(current.parts[part.index + 1].id); setError(''); }}
                  className="inline-flex items-center gap-2 rounded-lg border border-brand-gray px-4 py-2.5 text-sm font-semibold transition hover:bg-brand-gray disabled:opacity-40">
                  Siguiente parte <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="text-xs text-brand-accent">El análisis puede consumir tokens del modelo elegido.</p>
            {result && <div className="rounded-lg border border-brand-gray bg-brand-dark p-4">
              <p className="mb-2 flex items-center gap-2 text-xs font-bold text-brand-accent">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> {unsaved[pendingKey] ? 'Resultado sin guardar' : 'Resultado guardado'} · {reviewLabel(part)}
              </p>
              <p className="whitespace-pre-wrap leading-relaxed">{result.text}</p>
              {unsaved[pendingKey] && <button type="button" onClick={() => saveResult(result)} className="mt-3 text-xs font-semibold underline">Guardar resultado</button>}
            </div>}
          </div>
        )}
        {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-brand-ivory">{error}</p>}
        {done > 0 && <button type="button" onClick={download}
          className="inline-flex items-center gap-2 text-xs font-semibold text-brand-accent transition hover:text-brand-ivory">
          <Download className="h-4 w-4" aria-hidden="true" /> Descargar revisiones guardadas
        </button>}
      </div>
    </section>
  );
}
