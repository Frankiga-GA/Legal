// Local text retrieval. No model or embedding service is called.
const CHUNK_SIZE = 1600;
const OVERLAP = 200;
const STOP = new Set(('a al algo ante articulo articulos asi aun bajo cada como con contra cual cuando de del desde donde el ella en entre era es esa ese eso esta este esto fue ha hay la las le lo los mas me mi o para pero por que quien se sin sobre su sus un una uno unos unas y ya archivo documento documentos pdf adjunto adjunta favor analiza analizar analicemos analicen analice analices analicemos analisis analizalo analizame analizalo explicame explica explicar expliquemos resumen resumir resume resumeme resumamos resumelo sintetiza sintetizar revisa revisar revisemos revisalo revisame describe describir detallame quiero necesito haz hacer').split(' '));
const words = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) || [];
const stem = (word) => word.length > 5 && word.endsWith('es') && /(?:ion|ad|al|ar|er|ir)es$/.test(word)
  ? word.slice(0, -2) : word.length > 4 && word.endsWith('s') && /[aeio]s$/.test(word) ? word.slice(0, -1) : word;
const terms = (value) => words(value).filter((word) => (word.length > 2 || /^\d+$/.test(word)) && !STOP.has(word)).map(stem);
const indexCache = new Map();

const indexText = (text) => {
  if (indexCache.has(text)) return indexCache.get(text);
  const chunks = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + CHUNK_SIZE, text.length);
    if (end < text.length) {
      const boundary = text.lastIndexOf(' ', end);
      if (boundary > start + CHUNK_SIZE * 0.7) end = boundary;
    }
    const content = text.slice(start, end).trim();
    const counts = new Map();
    for (const word of terms(content)) counts.set(word, (counts.get(word) || 0) + 1);
    chunks.push({ content, start, counts });
    if (end === text.length) break;
    start = Math.max(start + 1, end - OVERLAP);
  }
  // Bound the cache; the original documents remain in storage.
  if (indexCache.size >= 64) indexCache.delete(indexCache.keys().next().value);
  indexCache.set(text, chunks);
  return chunks;
};

export const retrieveDocumentFragments = (documents, query, maxChars = 4800) => {
  const candidates = [];
  documents.forEach((doc, docIndex) => {
    const text = String(doc.extractedText || '').trim();
    if (!text) return;
    const titleTerms = new Set(terms(doc.name));
    for (const chunk of indexText(text)) candidates.push({ ...chunk, docIndex, name: doc.name || 'Documento', titleTerms });
  });
  if (!candidates.length) return [];
  const queryTerms = [...new Set(terms(query))];
  const frequency = new Map();
  for (const chunk of candidates) {
    for (const term of queryTerms) {
      if (chunk.counts.has(term) || chunk.titleTerms.has(term)) frequency.set(term, (frequency.get(term) || 0) + 1);
    }
  }
  const ranked = candidates.map((chunk, index) => {
    let score = 0;
    for (const term of queryTerms) {
      const count = chunk.counts.get(term) || 0;
      if (!count && !chunk.titleTerms.has(term)) continue;
      const weight = Math.log(1 + (candidates.length + 1) / (1 + (frequency.get(term) || 0)));
      score += weight * (Math.min(count, 3) + (chunk.titleTerms.has(term) ? 1 : 0));
    }
    return { ...chunk, score, index };
  }).filter((chunk) => chunk.score > 0).sort((a, b) => b.score - a.score || a.index - b.index);

  const selected = [];
  let remaining = maxChars;
  for (const chunk of ranked) {
    // Avoid sending overlapping passages from the same document twice.
    if (selected.some((other) => other.docIndex === chunk.docIndex && Math.abs(other.start - chunk.start) < CHUNK_SIZE / 2)) continue;
    if (chunk.content.length > remaining) continue;
    selected.push({ docIndex: chunk.docIndex, name: chunk.name, start: chunk.start, content: chunk.content });
    remaining -= chunk.content.length;
    if (remaining < 200) break;
  }
  return selected;
};

export const formatFragments = (fragments) => fragments.map((part) =>
  `[${part.name}, posición ${part.start}]\n${part.content}`
).join('\n\n');

export const prepareAttachment = (text, name, query, maxChars = 4800) => {
  if (!text || text.length <= maxChars) return text;
  let fragments = retrieveDocumentFragments([{ name, extractedText: text }], query, maxChars);
  if (!terms(query).length) {
    // A broad request gets excerpts from across the file, with an explicit scope warning.
    const chunks = indexText(text);
    const count = Math.max(1, Math.floor(maxChars / CHUNK_SIZE));
    fragments = Array.from({ length: Math.min(count, chunks.length) }, (_, i) => {
      const index = Math.round(i * (chunks.length - 1) / Math.max(1, Math.min(count, chunks.length) - 1));
      return { name: name || 'Documento', start: chunks[index].start, content: chunks[index].content };
    });
  }
  if (!fragments.length) {
    const error = new Error('El archivo es largo y no se encontraron fragmentos relacionados. Indica el tema o artículo que deseas consultar.');
    error.isAiServiceError = true;
    throw error;
  }
  return `Se muestran fragmentos seleccionados del archivo, no su contenido completo. Indica esta limitación al usuario y no afirmes haber revisado todo el documento.\n\n${formatFragments(fragments)}`;
};
