import { useState } from 'react';
import { X, Download } from 'lucide-react';
import toast from 'react-hot-toast';

export default function ChatDraftEditor({ initialText, onClose, onChange }) {
  const [text, setText] = useState(initialText);
  const [busy, setBusy] = useState(false);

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4" role="dialog" aria-modal="true" aria-label="Editar borrador">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col gap-4 rounded-2xl border border-brand-gray bg-brand-dark p-5 text-brand-ivory shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Editar borrador</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar editor"><X className="h-5 w-5" /></button>
        </div>
        <p className="text-xs text-brand-accent">Revisa los datos antes de usar el escrito. Los cambios se conservan mientras este chat esté abierto.</p>
        <textarea value={text} onChange={(event) => { setText(event.target.value); onChange(event.target.value); }}
          className="min-h-[40vh] w-full resize-y rounded-xl border border-brand-gray bg-black/15 p-4 text-sm outline-none focus:border-brand-gold"
          aria-label="Texto del borrador" />
        <div className="flex flex-wrap justify-end gap-2">
          {['word', 'pdf'].map((format) => (
            <button key={format} type="button" disabled={busy || !text.trim()} onClick={() => download(format)}
              className="flex items-center gap-2 rounded-lg border border-brand-gray px-3 py-2 text-sm disabled:opacity-50">
              <Download className="h-4 w-4" /> Descargar {format === 'word' ? 'Word' : 'PDF'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
