import { useMemo, useState } from 'react';
import { askBackend } from '../services/geminiService';
import { buildReviewParts, completedReview, reviewLabel } from '../services/caseDocumentReview';

const MODELS = [
  ['groq', 'Groq · gratis'],
  ['deepseek-flash', 'DeepSeek · pago medio'],
  ['deepseek-pro', 'DeepSeek · pago avanzado'],
];

export default function CaseDocumentReview({ documents, onSaveReview, canSave, onClose }) {
  const [documentId, setDocumentId] = useState('');
  const [partId, setPartId] = useState('');
  const [model, setModel] = useState('groq');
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
    if (!part || busy || !canSave) return;
    setBusy(true);
    setError('');
    try {
      const text = await askBackend({
        prompt: `Analiza únicamente la parte ${part.index + 1} de ${current.parts.length} del documento. Identifica hechos, fechas, argumentos, posibles inconsistencias y preguntas pendientes. Cita páginas o fragmentos cuando estén disponibles. No concluyas sobre partes no revisadas.`,
        systemPrompt: 'Eres un asistente de análisis jurídico peruano. Usa el texto proporcionado, distingue hechos de inferencias y no inventes normas ni datos. Responde de forma concisa.',
        fileName: current.doc.name || 'Documento',
        fileText: part.text,
        provider: model,
        maxOutputTokens: 768,
        temperature: 0.1,
      });
      const review = { text, model, reviewedAt: new Date().toISOString(), scope: reviewLabel(part) };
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

  return (
    <section className="space-y-4 rounded-xl border border-brand-gold/30 bg-brand-dark p-4 text-sm text-brand-ivory">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h5 className="font-bold">Revisión por partes</h5>
          <button type="button" disabled={busy || Object.keys(unsaved).length > 0} onClick={onClose}
            className="text-xs underline disabled:opacity-40">Cerrar</button>
        </div>
        <p className="mt-1 text-xs text-brand-accent">Cobertura guardada del expediente: {done} de {total} partes. Cada análisis usa una llamada al modelo seleccionado.</p>
        {!canSave && <p className="mt-2 text-xs text-amber-300">Necesitas permiso para guardar revisiones de este expediente.</p>}
      </div>
      <progress className="w-full" value={done} max={total || 1} />
      {!indexed.length ? <p>No hay documentos para revisar.</p> : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs">Documento
            <select className="block w-full rounded bg-brand-black p-2" disabled={busy} value={String(current.doc.id)}
              onChange={(e) => { setDocumentId(e.target.value); setPartId(''); setError(''); }}>
              {indexed.map(({ doc }) => <option key={doc.id} value={String(doc.id)}>{doc.name || 'Documento'}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs">Modelo
            <select className="block w-full rounded bg-brand-black p-2" disabled={busy} value={model} onChange={(e) => setModel(e.target.value)}>
              {MODELS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        </div>
      )}
      {current && !current.parts.length && <p className="text-amber-300">Este documento no tiene texto extraído disponible.</p>}
      {part && (
        <>
          <label className="block space-y-1 text-xs">Parte del documento · {currentDone}/{current.parts.length} guardadas
            <select className="block w-full rounded bg-brand-black p-2" disabled={busy} value={part.id}
              onChange={(e) => { setPartId(e.target.value); setError(''); }}>
              {current.parts.map((p) => <option key={p.id} value={p.id}>
                {p.index + 1}. {reviewLabel(p)} {completedReview(current.doc, p) ? '✓ Revisada' : '· Pendiente'}
              </option>)}
            </select>
          </label>
          <details className="text-xs text-brand-accent">
            <summary className="cursor-pointer">Ver texto de esta parte</summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap">{part.text}</pre>
          </details>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || !canSave} onClick={analyze}
              className="rounded-lg bg-brand-gold px-4 py-2 font-bold text-brand-black disabled:opacity-50">
              {busy ? 'Analizando…' : result ? 'Reanalizar parte' : 'Analizar esta parte'}
            </button>
            <button type="button" disabled={busy || part.index >= current.parts.length - 1}
              onClick={() => { setPartId(current.parts[part.index + 1].id); setError(''); }}
              className="rounded-lg border border-white/15 px-4 py-2 disabled:opacity-40">Siguiente parte</button>
          </div>
          {result && <div className="rounded-lg bg-white/5 p-3">
            <p className="mb-2 text-xs text-brand-accent">{unsaved[pendingKey] ? 'Resultado sin guardar' : 'Resultado guardado'} · {reviewLabel(part)}</p>
            <p className="whitespace-pre-wrap">{result.text}</p>
            {unsaved[pendingKey] && <button type="button" onClick={() => saveResult(result)} className="mt-3 underline">Guardar resultado</button>}
          </div>}
        </>
      )}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      <button type="button" disabled={!done} onClick={download} className="text-xs underline disabled:opacity-40">Descargar revisiones guardadas</button>
    </section>
  );
}
