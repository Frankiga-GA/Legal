import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { askBackend, cleanAssistantText } from '../services/geminiService';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const fontFamily = (item, styles) => {
  const family = String(styles[item.fontName]?.fontFamily || '').toLowerCase();
  const serif = family.includes('serif') && !family.includes('sans');
  return serif ? 'TimesRoman' : family.includes('mono') ? 'Courier' : 'Helvetica';
};

export default function OriginalPdfEditor({ file, onClose, provider, model }) {
  const canvasRef = useRef(null);
  const [pdf, setPdf] = useState(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [view, setView] = useState(null);
  const [selected, setSelected] = useState(null);
  const [replacement, setReplacement] = useState('');
  const [fontChoice, setFontChoice] = useState('Helvetica');
  const [textColor, setTextColor] = useState('#000000');
  const [instruction, setInstruction] = useState('');
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    let loading;
    (async () => {
      try {
        const data = await file.arrayBuffer();
        if (cancelled) return;
        loading = pdfjs.getDocument({ data });
        const document = await loading.promise;
        if (!cancelled) setPdf(document);
      } catch {
        if (!cancelled) setError('No se pudo abrir el PDF original.');
      }
    })();
    return () => { cancelled = true; if (loading) loading.destroy(); };
  }, [file]);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    let render;
    setView(null);
    setSelected(null);
    (async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;
        if (page.rotate !== 0) {
          setError('Esta página está girada y no admite edición localizada.');
          return;
        }
        setError('');
        const scale = 1.25;
        const viewport = page.getViewport({ scale });
        const content = await page.getTextContent();
        if (cancelled || !canvasRef.current) return;
        const canvas = canvasRef.current;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        render = page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport });
        await render.promise;
        if (cancelled) return;
        const items = content.items.flatMap((item, index) => {
          if (!item.str?.trim() || !item.transform || Math.abs(item.transform[1]) > 0.01 || Math.abs(item.transform[2]) > 0.01) return [];
          const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
          const size = Math.abs(item.transform[3]);
          if (!size || !item.width) return [];
          return [{ index, text: item.str, x, y: y - size * scale, width: item.width * scale,
            height: size * scale * 1.2, pdfX: item.transform[4], pdfY: item.transform[5],
            pdfWidth: item.width, size, family: fontFamily(item, content.styles) }];
        });
        setView({ width: viewport.width, height: viewport.height, items });
      } catch (err) {
        if (!cancelled && err?.name !== 'RenderingCancelledException') setError('No se pudo mostrar esta página.');
      }
    })();
    return () => { cancelled = true; render?.cancel(); };
  }, [pdf, pageNumber]);

  const selectItem = (item) => {
    const saved = edits[pageNumber + ':' + item.index];
    setSelected(item);
    setReplacement(saved?.text ?? item.text);
    setFontChoice(saved?.fontChoice || item.family);
    setTextColor(saved?.textColor || '#000000');
    setInstruction('');
  };

  const apply = () => {
    if (!selected || !replacement.trim()) return;
    if (/[\r\n]/.test(replacement)) {
      toast.error('Selecciona y edita un fragmento de una sola línea.');
      return;
    }
    const key = pageNumber + ':' + selected.index;
    setEdits((previous) => {
      const next = { ...previous };
      if (replacement === selected.text && fontChoice === selected.family && textColor === '#000000') delete next[key];
      else next[key] = { page: pageNumber, item: selected, text: replacement, fontChoice, textColor };
      return next;
    });
    setSelected(null);
  };

  const revise = async () => {
    if (!instruction.trim() || busy) return;
    setBusy(true);
    try {
      const result = cleanAssistantText(await askBackend({
        prompt: 'Instrucción: ' + instruction + '\nTexto seleccionado: ' + replacement,
        systemPrompt: 'Devuelve solo el texto revisado de la selección. Conserva los datos y no inventes información.',
        provider, model, maxOutputTokens: 512,
      }));
      if (!result.trim()) throw new Error('Respuesta vacía');
      setReplacement(result.trim());
    } catch { toast.error('No se pudo revisar la selección.'); }
    finally { setBusy(false); }
  };

  const download = async () => {
    setBusy(true);
    try {
      const { applyOriginalPdfEdits } = await import('../services/originalPdfEdits');
      const bytes = await applyOriginalPdfEdits(await file.arrayBuffer(), edits);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name.replace(/\.pdf$/i, '') + '_editado.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { toast.error(err?.message || 'No se pudo generar el PDF.'); }
    finally { setBusy(false); }
  };

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-2" role="dialog" aria-modal="true" aria-label="Editar PDF original">
      <div className="flex max-h-[96dvh] w-full max-w-4xl flex-col gap-3 overflow-y-auto rounded-xl border border-brand-gray bg-brand-dark p-3 text-brand-ivory sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Editar PDF original</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar"><X className="h-5 w-5" /></button>
        </div>
        <p className="text-xs text-brand-accent">Selecciona un fragmento de texto en la página. La edición cubre esa zona con fondo blanco y usa una fuente aproximada. Revisa el resultado. El texto original puede seguir presente debajo.</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button type="button" disabled={pageNumber <= 1} onClick={() => setPageNumber(pageNumber - 1)} className="rounded border border-brand-gray px-3 py-1 disabled:opacity-40">Anterior</button>
          <span>Página {pageNumber} de {pdf?.numPages || '…'}</span>
          <button type="button" disabled={!pdf || pageNumber >= pdf.numPages} onClick={() => setPageNumber(pageNumber + 1)} className="rounded border border-brand-gray px-3 py-1 disabled:opacity-40">Siguiente</button>
        </div>
        {error && <p className="text-sm text-amber-400">{error}</p>}
        <div className="max-h-[46dvh] overflow-auto rounded bg-brand-black p-2">
          <div className="relative mx-auto" style={{ width: view?.width || 1, height: view?.height || 1 }}>
            <canvas ref={canvasRef} className="block" />
            {view?.items.map((item) => <button key={item.index} type="button" title={item.text}
              aria-label={'Seleccionar: ' + item.text} onClick={() => selectItem(item)}
              className={'absolute border hover:border-blue-500 ' + (edits[pageNumber + ':' + item.index] ? 'border-green-500 bg-green-500/10' : 'border-transparent')}
              style={{ left: item.x, top: item.y, width: item.width, height: item.height }} />)}
          </div>
        </div>
        {view && !view.items.length && <p className="text-sm text-amber-400">Esta página no tiene texto horizontal seleccionable. Las páginas escaneadas no se pueden editar con este método.</p>}
        {selected && <div className="space-y-2">
          <label className="block text-xs text-brand-accent">Texto de reemplazo
            <textarea value={replacement} onChange={(event) => setReplacement(event.target.value)} className="mt-1 block w-full rounded border border-brand-gray bg-brand-black p-2 text-sm" />
          </label>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label>Fuente aproximada
              <select value={fontChoice} onChange={(event) => setFontChoice(event.target.value)}
                className="ml-2 rounded border border-brand-gray bg-brand-black px-2 py-1">
                {['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic',
                  'Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique',
                  'Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'].map((font) =>
                  <option key={font} value={font}>{font}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2">Color
              <input type="color" value={textColor} onChange={(event) => setTextColor(event.target.value)} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <input value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder="Indicación para la IA" className="min-w-0 flex-1 rounded border border-brand-gray bg-brand-black px-2 text-sm" />
            <button type="button" disabled={busy || !instruction.trim()} onClick={revise} className="rounded border border-brand-gray px-2 py-1 text-sm disabled:opacity-40">Revisar con IA</button>
            <button type="button" onClick={apply} className="rounded bg-brand-gold/20 px-3 py-1 text-sm text-brand-gold">Aplicar cambio</button>
          </div>
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-brand-accent">{Object.keys(edits).length} cambios preparados</span>
          <button type="button" disabled={busy || !pdf || !Object.keys(edits).length} onClick={download}
            className="flex items-center gap-2 rounded bg-brand-gold/20 px-3 py-2 text-sm text-brand-gold disabled:opacity-40">
            <Download className="h-4 w-4" /> Descargar PDF editado
          </button>
        </div>
      </div>
    </div>, document.body);
}
