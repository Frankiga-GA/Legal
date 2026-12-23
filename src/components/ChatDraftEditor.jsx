import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { askBackend, cleanAssistantText } from '../services/geminiService';

export default function ChatDraftEditor({ initialText, onClose, onChange, provider, model }) {
  const [text, setText] = useState(initialText);
  const [busy, setBusy] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [previous, setPrevious] = useState(null);

  const revise = async () => {
    if (!instruction.trim() || !text.trim() || busy) return;
    if (text.length > 12000) {
      toast.error('El borrador es muy largo. Trabaja una sección de hasta 12.000 caracteres.');
      return;
    }
    setBusy(true);
    try {
      const result = cleanAssistantText(await askBackend({
        prompt: `Instrucción de edición: ${instruction}\n\nBorrador actual:\n${text}`,
        systemPrompt: 'Eres un asistente de redacción legal peruana. Aplica la instrucción al borrador completo. Conserva los hechos y datos existentes salvo cambios solicitados. No inventes hechos ni citas. Devuelve únicamente el borrador revisado.',
        maxOutputTokens: 4096, provider, model,
      }));
      if (!result?.trim()) throw new Error('Respuesta vacía');
      setPrevious(text);
      setText(result);
      onChange(result);
      setInstruction('');
    } catch (error) {
      toast.error(error?.message || 'No se pudo revisar el borrador.');
    } finally {
      setBusy(false);
    }
  };

  const download = async (format) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      if (format === 'word') {
        const { exportToDocx } = await import('../services/docxExportService');
        await exportToDocx(text, 'Borrador_LUSTI.docx');
      } else {
        const [{ pdf, Document, Page, Text, StyleSheet }, React] = await Promise.all([
          import('@react-pdf/renderer'), import('react'),
        ]);
        const styles = StyleSheet.create({
          page: { padding: 55, fontFamily: 'Times-Roman', fontSize: 12, lineHeight: 1.5 },
        });
        const document = React.createElement(Document, null,
          React.createElement(Page, { size: 'A4', style: styles.page },
            React.createElement(Text, null, text)));
        const blob = await pdf(document).toBlob();
        const url = URL.createObjectURL(blob);
        const link = window.document.createElement('a');
        link.href = url;
        link.download = 'Borrador_LUSTI.pdf';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      toast.error('No se pudo descargar el borrador. Intenta nuevamente.');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-2 sm:p-4" role="dialog" aria-modal="true" aria-label="Editar borrador">
      <div className="flex max-h-[calc(100dvh-1rem)] w-full min-w-0 max-w-3xl flex-col gap-3 overflow-y-auto rounded-2xl border border-brand-gray bg-brand-dark p-3 text-brand-ivory shadow-xl sm:gap-4 sm:p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Editar borrador</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar editor"><X className="h-5 w-5" /></button>
        </div>
        <p className="text-xs text-brand-accent">Revisa los datos antes de usar el escrito. Los cambios se conservan mientras este chat esté abierto.</p>
        <textarea value={text} disabled={busy} onChange={(event) => { setText(event.target.value); onChange(event.target.value); }}
          className="min-h-[25dvh] w-full shrink-0 resize-y rounded-xl border border-brand-gray bg-black/15 p-3 text-sm outline-none focus:border-brand-gold sm:min-h-[40vh] sm:p-4"
          aria-label="Texto del borrador" />
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <input value={instruction} onChange={(event) => setInstruction(event.target.value)}
            placeholder="Pide a la IA un cambio, por ejemplo, hazlo más formal"
            className="min-w-0 flex-1 rounded-lg border border-brand-gray bg-black/15 px-3 py-2 text-sm" />
          <button type="button" disabled={busy || !instruction.trim()} onClick={revise}
            className="rounded-lg bg-brand-gold/20 px-3 py-2 text-sm text-brand-gold disabled:opacity-50">
            {busy ? 'Procesando…' : 'Pedir cambios a la IA'}
          </button>
          {previous !== null && <button type="button" disabled={busy} onClick={() => {
            setText(previous); onChange(previous); setPrevious(null);
          }} className="rounded-lg border border-brand-gray px-3 py-2 text-sm">Deshacer revisión</button>}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {['word', 'pdf'].map((format) => (
            <button key={format} type="button" disabled={busy || !text.trim()} onClick={() => download(format)}
              className="flex items-center gap-2 rounded-lg border border-brand-gray px-3 py-2 text-sm disabled:opacity-50">
              <Download className="h-4 w-4" /> Descargar {format === 'word' ? 'Word' : 'PDF'}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
