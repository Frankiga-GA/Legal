const CHUNK_SIZE = 1600;
const OVERLAP = 200;
const STOP = new Set(('a al algo ante articulo articulos asi aun bajo cada como con contra cual cuando de del desde donde el ella en entre era es esa ese eso esta este esto fue ha hay la las le lo los mas me mi o para pero por que quien se sin sobre su sus un una uno unos unas y ya archivo documento documentos pdf adjunto adjunta favor analiza analizar analicemos analicen analice analices analicemos analisis analizalo analizame explicame explica explicar expliquemos resumen resumir resume resumeme resumamos resumelo sintetiza sintetizar revisa revisar revisemos revisalo revisame describe describir detallame quiero necesito haz hacer dime informacion informaciones decir dice saber sabes sabesme encuentrame encontrar busca buscar indica indicame muestra muestrame').split(' '));
const words = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) || [];
const stem = (word) => word.length > 5 && word.endsWith('es') && /(?:ion|ad|al|ar|er|ir)es$/.test(word)
  ? word.slice(0, -2) : word.length > 4 && word.endsWith('s') && /[aeio]s$/.test(word) ? word.slice(0, -1) : word;
const terms = (value) => words(value).filter((word) => (word.length > 2 || /^\d+$/.test(word)) && !STOP.has(word)).map(stem);
const indexCache = new Map();

// Common legal expressions, expanded locally without a model request.
const CONCEPTS = [
  ['pago', 'pagar', 'abono', 'cancelacion', 'desembolso', 'saldar'],
  ['remuneracion', 'sueldo', 'salario', 'haber', 'retribucion'],
  ['alimentos', 'pension alimenticia', 'manutencion', 'asistencia familiar'],
  ['despido', 'cese laboral', 'terminacion laboral', 'desvinculacion'],
  ['plazo', 'vencimiento', 'fecha limite', 'termino'],
  ['obligacion', 'deber', 'compromiso', 'responsabilidad'],
  ['inmueble', 'predio', 'propiedad inmueble', 'bien raiz'],
  ['arrendamiento', 'alquiler', 'renta', 'arrendar'],
  ['pretension', 'petitorio', 'solicitud', 'pedido', 'solicita'],
  ['demandante', 'actor', 'parte actora'],
  ['demandado', 'emplazado', 'parte demandada'],
  ['resolucion', 'providencia', 'decision judicial', 'auto judicial'],
  ['apelacion', 'impugnacion', 'recurso de alzada'],
  ['prueba', 'evidencia', 'medio probatorio', 'documento probatorio'],
  ['indemnizacion', 'reparacion', 'resarcimiento'],
  ['contrato', 'acuerdo', 'convenio', 'pacto'],
  ['domicilio', 'direccion', 'residencia'],
  ['monto', 'importe', 'cantidad', 'cuantia', 'suma'],
  ['juzgado', 'tribunal', 'organo jurisdiccional'],
];
const conceptWords = CONCEPTS.map((group) => new Set(group.flatMap(terms)));
const conceptsFor = (word) => conceptWords.flatMap((group, index) => group.has(word) ? [index] : []);

const indexText = (text) => {
  if (indexCache.has(text)) return indexCache.get(text);
  const chunks = [];
  const markers = [...text.matchAll(/\[Página\s+(\d+)\]/giu)];
  const sections = markers.length
    ? [...(markers[0].index ? [{ index: 0, page: null }] : []), ...markers.map((m) => ({ index: m.index, page: Number(m[1]) }))]
    : [{ index: 0, page: null }];
  for (let section = 0; section < sections.length; section += 1) {
    const { index, page } = sections[section];
    const limit = sections[section + 1]?.index ?? text.length;
    for (let start = index; start < limit;) {
      let end = Math.min(start + CHUNK_SIZE, limit);
      if (end < limit) {
        const boundary = text.lastIndexOf(' ', end);
        if (boundary > start + CHUNK_SIZE * 0.7) end = boundary;
      }
      const content = text.slice(start, end).trim();
      const counts = new Map();
      for (const word of terms(content)) counts.set(word, (counts.get(word) || 0) + 1);
      if (content) chunks.push({ content, start, counts, page });
      if (end === limit) break;
      start = Math.max(start + 1, end - OVERLAP);
    }
  }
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
  const requestedPages = new Set([...String(query || '').matchAll(/\bp[aá]g(?:ina)?s?\.?\s*(\d+)/giu)].map((match) => Number(match[1])));
  const hasRequestedPages = candidates.some((chunk) => requestedPages.has(chunk.page));
  const queryTerms = [...new Set(terms(query))];
  const queryConcepts = new Set(queryTerms.flatMap(conceptsFor));
  const frequency = new Map();
  for (const chunk of candidates) {
    for (const term of queryTerms) {
      if (chunk.counts.has(term) || chunk.titleTerms.has(term)) frequency.set(term, (frequency.get(term) || 0) + 1);
    }
  }
  const ranked = candidates.map((chunk, index) => {
    let score = 0;
    if (hasRequestedPages && !requestedPages.has(chunk.page)) return { ...chunk, score: 0, index };
    if (hasRequestedPages) score += 5;
    for (const term of queryTerms) {
      const count = chunk.counts.get(term) || 0;
      if (!count && !chunk.titleTerms.has(term)) continue;
      const weight = Math.log(1 + (candidates.length + 1) / (1 + (frequency.get(term) || 0)));
      score += weight * (Math.min(count, 3) + (chunk.titleTerms.has(term) ? 1 : 0));
    }
    if (queryConcepts.size) {
      const found = new Set([...chunk.counts.keys()].flatMap(conceptsFor));
      for (const concept of queryConcepts) if (found.has(concept)) score += 0.8;
    }
    return { ...chunk, score, index };
  }).filter((chunk) => chunk.score > 0).sort((a, b) => b.score - a.score || a.index - b.index);

  const selected = [];
  let remaining = maxChars;
  for (const chunk of ranked) {
    if (selected.some((other) => other.docIndex === chunk.docIndex && Math.abs(other.start - chunk.start) < CHUNK_SIZE / 2)) continue;
    if (chunk.content.length > remaining) continue;
    selected.push({ docIndex: chunk.docIndex, name: chunk.name, start: chunk.start, page: chunk.page, content: chunk.content });
    remaining -= chunk.content.length;
    if (remaining < 200) break;
  }
  return selected;
};

export const formatFragments = (fragments) => fragments.map((part) =>
  `[${part.name}, ${part.page ? 'página ' + part.page : 'posición ' + part.start}]\n${part.content}`
).join('\n\n');

export const prepareAttachment = (text, name, query, maxChars = 4800) => {
  if (!text || text.length <= maxChars) return text;
  const broad = !terms(query).length;
  let fragments = broad ? [] : retrieveDocumentFragments([{ name, extractedText: text }], query, maxChars);
  let sample = broad ? 'overview' : false;
  if (!fragments.length) {
    if (!sample) sample = 'unmatched';
    const chunks = indexText(text);
    const count = Math.min(Math.max(1, Math.floor(maxChars / CHUNK_SIZE)), chunks.length);
    fragments = Array.from({ length: count }, (_, i) => {
      const index = Math.round(i * (chunks.length - 1) / Math.max(1, count - 1));
      const chunk = chunks[index];
      return { name: name || 'Documento', start: chunk.start, page: chunk.page, content: chunk.content };
    });
  }
  const scope = sample === 'overview'
    ? 'Se muestran fragmentos seleccionados de distintas partes del archivo. Son una muestra parcial. No afirmes haber revisado todo el documento.'
    : sample
    ? 'No se localizaron coincidencias claras para la consulta. Se muestran muestras distribuidas. Si no contienen la respuesta, explica que no se pudo localizar el dato y pide un término más específico. No afirmes que el dato no existe.'
    : 'Se muestran fragmentos seleccionados del archivo, no su contenido completo. Indica esta limitación cuando corresponda y no afirmes haber revisado todo el documento.';
  return `${scope} Cita el documento y la página indicada cuando uses un fragmento.\n\n${formatFragments(fragments)}`;
};
