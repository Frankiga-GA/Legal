import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const readPageText = (items) => items
  .map((item) => typeof item.str === 'string' ? item.str + (item.hasEOL ? '\n' : ' ') : '')
  .join('').trim();

const createSpanishOcr = async () => {
  const [{ createWorker }, { default: workerUrl }, { default: coreUrl }] = await Promise.all([
    import('tesseract.js'),
    import('tesseract.js/dist/worker.min.js?url'),
    import('tesseract.js-core/tesseract-core-lstm.wasm.js?url'),
  ]);
  const assetUrl = (path) => new URL(path, window.location.href).href;
  return createWorker('spa', 1, {
    workerPath: assetUrl(workerUrl),
    corePath: assetUrl(coreUrl),
    langPath: assetUrl(`${import.meta.env.BASE_URL}ocr`),
  });
};

export const extractPdfLocally = async (file, onProgress = () => {}) => {
  const loading = pdfjs.getDocument({ data: await file.arrayBuffer() });
  let pdf;
  let ocr;
  try {
    pdf = await loading.promise;
    const pages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      let text = readPageText(content.items);
      let needsOcr = !text;
      if (text && text.length < 40) {
        // A scanned page can contain a selectable page number or heading.
        const operators = await page.getOperatorList();
        const imageOps = new Set([
          pdfjs.OPS.paintImageXObject,
          pdfjs.OPS.paintInlineImageXObject,
          pdfjs.OPS.paintImageXObjectRepeat,
        ]);
        needsOcr = operators.fnArray.some((operator) => imageOps.has(operator));
      }
      if (needsOcr) {
        onProgress(`Reconociendo página ${pageNumber} de ${pdf.numPages}…`);
        if (!ocr) ocr = await createSpanishOcr();
        const initial = page.getViewport({ scale: 1 });
        const scale = Math.min(2, Math.sqrt(12_000_000 / (initial.width * initial.height)));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        try {
          const context = canvas.getContext('2d');
          if (!context) throw new Error('No se pudo preparar la página para OCR.');
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          const recognized = String((await ocr.recognize(canvas)).data.text || '').trim();
          if (recognized.length > text.length) text = recognized;
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      } else {
        onProgress(`Leyendo página ${pageNumber} de ${pdf.numPages}…`);
      }
      if (text) pages.push(`[Página ${pageNumber}]\n${text}`);
      page.cleanup();
    }
    return pages.join('\n\n').trim();
  } finally {
    if (ocr) await ocr.terminate();
    await loading.destroy();
  }
};
