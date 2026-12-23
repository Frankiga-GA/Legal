import { retrieveDocumentFragments } from './documentRetrieval.js';

// Split the stored text without losing characters. No model calls occur here.
const encoder = new TextEncoder();
const MAX_PART_BYTES = 4300;

const fingerprint = (text) => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${text.length}-${(hash >>> 0).toString(16)}`;
};

export const buildReviewParts = (value) => {
  const text = String(value || '');
  const version = fingerprint(text);
  const pageMarkers = [...text.matchAll(/\[Página\s+(\d+)\]/giu)]
    .map((match) => ({ offset: match.index, page: Number(match[1]) }));
  const pageAt = (offset) => {
    let page = null;
    for (const marker of pageMarkers) {
      if (marker.offset > offset) break;
      page = marker.page;
    }
    return page;
  };
  const parts = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 4000, text.length);
    // Keep UTF-8 size bounded for the model context and avoid splitting a surrogate pair.
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end -= 1;
    while (encoder.encode(text.slice(start, end)).length > MAX_PART_BYTES) {
      end = start + Math.floor((end - start) * 0.9);
      if (/[\uD800-\uDBFF]/.test(text[end - 1])) end -= 1;
    }
    if (end < text.length) {
      const boundary = text.lastIndexOf('\n', end - 1);
      const space = text.lastIndexOf(' ', end - 1);
      const preferred = boundary > start + (end - start) * 0.7 ? boundary + 1 : space + 1;
      if (preferred > start + (end - start) * 0.7) end = preferred;
    }
    const index = parts.length;
    parts.push({
      id: `${version}:${index}:${start}:${end}`, index, start, end,
      firstPage: pageAt(start), lastPage: pageAt(end - 1), text: text.slice(start, end),
    });
    start = end;
  }
  return { version, parts };
};

export const reviewLabel = (part) => {
  if (part.firstPage && part.lastPage) {
    return part.firstPage === part.lastPage
      ? `Página ${part.firstPage}` : `Páginas ${part.firstPage}–${part.lastPage}`;
  }
  return `Caracteres ${part.start + 1}–${part.end}`;
};

export const completedReview = (document, part) => document?.reviewParts?.[part.id] || null;

export const buildCaseEvidence = (documents, query, maxChars = 3600) => {
  const docs = (documents || []).map((doc) => ({
    name: String(doc.name || 'Documento').slice(0, 160),
    extractedText: String(doc.content || ''),
  }));
  const totalChars = docs.reduce((sum, doc) => sum + doc.extractedText.length, 0);
  let fragments = retrieveDocumentFragments(docs, query, maxChars);
  if (!fragments.length && totalChars) {
    // An overview is a sample. The review panel can cover every part explicitly.
    const available = docs.map((doc, docIndex) => ({ ...doc, docIndex })).filter((doc) => doc.extractedText);
    const count = Math.min(3, available.length);
    fragments = Array.from({ length: count }, (_, index) => {
      const position = Math.round(index * (available.length - 1) / Math.max(1, count - 1));
      const doc = available[position];
      return { docIndex: doc.docIndex, name: doc.name, start: 0, content: doc.extractedText.slice(0, Math.floor(maxChars / count)) };
    });
  }
  return {
    totalDocumentos: docs.length,
    catalogo: docs.slice(0, 20).map((doc) => doc.name),
    catalogoIncompleto: docs.length > 20,
    fragmentos: fragments.map((part) => ({
      documento: part.name, desdeCaracter: part.start + 1,
      hastaCaracter: part.start + part.content.length, texto: part.content,
    })),
    alcance: totalChars ? 'Se incluyen únicamente los fragmentos indicados. No representan una revisión íntegra. Para revisar todo, usa Revisión por partes.' : 'No hay texto documental disponible.',
  };
};
