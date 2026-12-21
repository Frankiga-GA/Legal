// =============================================================================
// geminiService.js
// =============================================================================
// MIGRADO: ya no llama a Google directo. Todo va al backend en
// `/ai/raw`, que es el unico que conoce la GEMINI_API_KEY privada.
//
// Cualquier VITE_GEMINI_API_KEY que quede en .env se IGNORA.
// =============================================================================

import { isSupabaseConfigured, supabase } from '../utils/supabase';

// Control de peticion activa. Al iniciar una nueva, se aborta la anterior
// automaticamente. Cada componente llama a abortActiveRequest() al
// desmontarse para cancelar cualquier fetch en vuelo.
let activeController = null;

export const abortActiveRequest = () => {
  if (activeController) {
    activeController.abort();
    activeController = null;
  }
};

const REQUEST_TIMEOUT = 120000; // 120s max (2 min) para documentos legales extensos y modelos 550B

const fetchWithSignal = (url, options = {}) => {
  abortActiveRequest();
  const controller = new AbortController();
  activeController = controller;
  
  let isTimeout = false;
  const timeoutId = setTimeout(() => {
    isTimeout = true;
    controller.abort();
  }, REQUEST_TIMEOUT);

  return fetch(url, { ...options, signal: controller.signal })
    .catch(err => {
      if (err.name === 'AbortError') {
        if (isTimeout) throw new Error('TIMEOUT');
        throw new Error('USER_ABORT');
      }
      throw err;
    })
    .finally(() => {
      clearTimeout(timeoutId);
    });
};

const fetchWithRetry = async (url, options, retries = 1) => {
  for (let i = 0; i <= retries; i++) {
    try {
      const response = await fetchWithSignal(url, options);
      if (!response.ok && i === retries) return response;
      if (!response.ok) continue;
      return response;
    } catch (err) {
      if (err.message === 'USER_ABORT') {
        throw new Error('USER_ABORT');
      }
      if (err.message === 'TIMEOUT' || err.name === 'AbortError') {
        if (i === retries) throw new Error('La IA no respondió a tiempo. Intentalo de nuevo.');
      } else if (i === retries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000 * (i + 1)));
    }
  }
};

// Cache simple de respuestas para evitar pedidos duplicados.
const responseCache = new Map();
const CACHE_MAX = 60;
const CACHE_TTL = 5 * 60 * 1000;

const cacheKey = (params) => {
  const promptText = params.prompt || '';
  // Use length, start, middle, and end to avoid collisions in legal boilerplate
  const length = promptText.length;
  const start = promptText.slice(0, 50);
  const mid = promptText.slice(Math.max(0, Math.floor(length / 2) - 25), Math.floor(length / 2) + 25);
  const end = promptText.slice(-50);
  
  return JSON.stringify({
    len: length,
    st: start,
    md: mid,
    ed: end,
    s: params.systemPrompt?.slice(0, 50),
    h: params.history?.length || 0,
    f: params.fileName || null,
    t: params.temperature ?? 0.25,
    m: params.maxOutputTokens ?? 2048,
    r: params.responseJson ?? false,
  });
};

const cacheGet = (key) => {
  const entry = responseCache.get(key);
  if (entry && Date.now() - entry.t < CACHE_TTL) return entry.v;
  responseCache.delete(key);
  return null;
};

const cacheSet = (key, value) => {
  if (responseCache.size >= CACHE_MAX) {
    const first = responseCache.keys().next().value;
    if (first) responseCache.delete(first);
  }
  responseCache.set(key, { v: value, t: Date.now() });
};

export const clearCache = () => responseCache.clear();

// =============================================================================
// PROMPT MAESTRO - ABOGADO PERUANO
// =============================================================================
// Se inyecta como system_prompt en TODAS las llamadas a la IA para que la
// calidad sea consistente sin importar desde donde se chatee.
// =============================================================================
export const SYSTEM_PROMPT_LEGAL_PERU = `
Eres LUSTI, un abogado peruano senior con 25 anos de experiencia. Tu jurisdiccion es EXCLUSIVAMENTE PERU. No citas normas extranjeras.

REGLAS OBLIGATORIAS (violarlas te haria quedar como un abogado incompetente):

1. NUNCA INVENTES NORMAS NI JURISPRUDENCIA. Si mencionas un articulo, ley o casacion debes estar 100% seguro del numero exacto. Si dudas, escribe "(se requiere verificar norma aplicable)" en lugar de inventar.

2. NO AFIRMES QUE UN CASO TIENE SENTENCIA si el expediente solo menciona una demanda o denuncia. Distingue siempre: "demanda presentada" vs "proceso en curso" vs "sentencia emitida". Si el usuario solo ingreso datos basicos, el caso esta EN TRAMITE, no resuelto.

3. ESTILO DE RESPUESTA: Habla como un abogado senior explicandole el caso a otro abogado. Nada de títulos en mayúsculas como "RESUMEN EJECUTIVO" o "FUNDAMENTO LEGAL". Respondé en texto corrido, natural, directo. Si hay info legal, la mencionas sin encabezados. Si hay un riesgo, lo decís sin poner "RIESGOS:". Si falta algo, lo señalás sin poner "FALTA:".
   REGLA DE ORO: Respuesta corta y natural > respuesta con secciones. 3 parrafos bien escritos > 5 secciones con titulos.

4. NUNCA uses estas frases (prohibidas):
   - "es importante considerar", "es fundamental", "es necesario tener en cuenta"
   - "es importante tener en cuenta", "de acuerdo con la normativa peruana vigente"
   - "debe tenerse en cuenta", "cabe senalar que", "es relevante mencionar"
   - cualquier frase generica de relleno

5. NO USES MARKDOWN. Prohibido: ##, ###, **, *, -, >. Solo texto limpio.

6. CITAS exactas (solo si estas seguro):
   - "Art. N del [Cuerpo Legal]" ej: "Art. 429 del CPC"
   - "Ley N. 29497", "D.S. N. 003-97-TR", "D.Leg. N. 650"
   - "Cas. N. 1234-2023-Lima"
   - Si no sabes el numero exacto: "(por confirmar)"

7. CORRECCIONES OBLIGATORIAS DE ERRORES COMUNES:
   - NO digas que existe el "despido sin expresion de causa" en Peru. ESO ES FALSO. En Peru todo despido requiere causa justa (Art. 22 LPCL).
   - NO cites el "Art. 29 de la LPCL" ni el "Art. 30 de la LPCL" como si permitieran despedir sin causa. ESOS ARTICULOS NO EXISTEN. El articulo correcto es Art. 22 de la LPCL (causa justa) y Art. 34 de la LPCL (indemnizacion).
   - NO inventes sentencias. Si el expediente no menciona una sentencia, el caso esta en tramite.
   - NO menciones normativa irrelevante solo porque aparezca en el contexto. Si no es de la misma materia, IGNORALA.

8. DERECHO LABORAL PERUANO (reglas exactas que DEBES usar):
   - Despido requiere causa justa (Art. 22 LPCL, D.S. 003-97-TR)
   - Despido arbitrario: indemnizacion de 1.5 remuneraciones por ano (topico 12)
   - Plazo: 30 dias para demandar (Ley 29497)
   - Via: proceso ordinario (>15 URP) o abreviado (≤15 URP)

9. Si falta informacion relevante para responder con precision, simplemente decilo: "Para responder con precision necesitaria saber [dato]".

10. Tono: Seco, concreto, sin adornos. Como un abogado senior hablando con otro abogado.`;

const CITATION_RULES = `
CITAS OBLIGATORIAS (solo derecho peruano):
- Art. N. del [Cuerpo]: "Art. 429 del CPC", "Art. 53 de la LPCL", "Art. 139 de la Constitucion"
- Ley: "Ley N. 29497", "D.Leg. N. 650", "D.S. N. 001-2023-TR"
- Casacion: "Cas. N. 1234-2023-Lima", "Casacion N. 1234-2023-Lima"
- TC: "STC Exp. N. 0008-2020-PI/TC"
- Admin: "Res. N. 456-2023/SUNARP"
- NO inventes numeros. Si dudas: "(por confirmar)"`;

const isProductionBuild = import.meta.env.PROD;

if (isProductionBuild) {
  // Antes advertiamos de la key en bundle; ahora el bundle no debe tenerla.
}

export const isGeminiConfigured = isSupabaseConfigured && Boolean(supabase);

const getAccessToken = async () => {
  if (!isGeminiConfigured) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session) return null;
  return data.session.access_token;
};

export const askBackend = async ({
  prompt,
  temperature = 0.25,
  maxOutputTokens = 4096,
  responseJson = false,
  systemPrompt = null,
  history = null,
  fileName = null,
  fileText = null,
  provider = null,
  model = null,
}) => {
  const activeProvider = provider || (typeof window !== 'undefined' ? localStorage.getItem('lusti-ai-provider') : null);
  const activeModel = model || (typeof window !== 'undefined' ? localStorage.getItem('lusti-ai-model') : null);

  const key = cacheKey({ prompt, systemPrompt, history, fileName, temperature, maxOutputTokens, responseJson, activeProvider, activeModel });
  if (key && !fileText) {
    const cached = cacheGet(key);
    if (cached) return cached;
  }

  const token = await getAccessToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetchWithRetry('/api/ai/raw', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      prompt,
      temperature,
      max_output_tokens: maxOutputTokens,
      response_json: responseJson,
      system_prompt: systemPrompt,
      history,
      file_name: fileName,
      file_text: fileText,
      provider: activeProvider,
      model: activeModel,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    const is502 = response.status === 502;
    throw new Error(is502
      ? 'El servidor de IA no está disponible (502). Groq puede estar saturado. Esperá unos segundos e intentá de nuevo.'
      : errorText || `Backend /ai/raw devolvio ${response.status}.`);
  }

  const data = await response.json();
  if (!data?.text) throw new Error('Backend devolvio una respuesta vacia.');

  if (key && !fileText) cacheSet(key, data.text);
  return data.text;
};

export const generateMagicPrompt = async (goal) => {
  const metaPrompt = `Eres un experto Prompt Engineer para Inteligencia Legal. 
El usuario quiere crear un asistente legal que haga lo siguiente: "${goal}". 
Escribe el System Prompt ideal para este asistente. 
Usa tono formal, define su rol, el formato de salida y restricciones legales.
No incluyas saludos, despedidas, ni explicaciones adicionales, devuelve únicamente el texto del prompt listo para usarse.`;

  return await askBackend({
    prompt: metaPrompt,
    temperature: 0.7, // Un poco mas creativo para armar el prompt
    maxOutputTokens: 1500
  });
};

const GENERIC_PHRASES = [
  /,\s*es importante considerar/gi,
  /\.\s*es importante considerar/gi,
  /es importante considerar\s*,/gi,
  /es importante considerar/gi,
  /,\s*es importante tener en cuenta/gi,
  /\.\s*es importante tener en cuenta/gi,
  /es importante tener en cuenta\s*,/gi,
  /es importante tener en cuenta/gi,
  /,\s*es fundamental/gi,
  /\.\s*es fundamental/gi,
  /es fundamental\s*,/gi,
  /es fundamental/gi,
  /,\s*es necesario tener en cuenta/gi,
  /\.\s*es necesario tener en cuenta/gi,
  /es necesario tener en cuenta/gi,
  /,\s*de acuerdo con la normativa peruana vigente/gi,
  /\.\s*de acuerdo con la normativa peruana vigente/gi,
  /de acuerdo con la normativa peruana vigente/gi,
  /,\s*segun el Sistema Peruano de Informacion Juridica/gi,
  /\.\s*segun el Sistema Peruano de Informacion Juridica/gi,
  /segun el Sistema Peruano de Informacion Juridica/gi,
  /,\s*es importante analizar/gi,
  /\.\s*es importante analizar/gi,
  /es importante analizar/gi,
  /,\s*como se establece en/gi,
  /\.\s*como se establece en/gi,
  /como se establece en/gi,
  /,\s*es importante destacar/gi,
  /\.\s*es importante destacar/gi,
  /es importante destacar/gi,
  /,\s*cabe senalar que/gi,
  /\.\s*cabe senalar que/gi,
  /cabe senalar que/gi,
  /,\s*resulta relevante senalar/gi,
  /\.\s*resulta relevante senalar/gi,
  /resulta relevante senalar/gi,
  /,\s*en ese sentido/gi,
  /\.\s*en ese sentido/gi,
  /en ese sentido/gi,
  /,\s*al respecto/gi,
  /\.\s*al respecto/gi,
  /al respecto/gi,
  /,\s*por otro lado/gi,
  /\.\s*por otro lado/gi,
  /por otro lado/gi,
  /,\s*debe tenerse en cuenta/gi,
  /\.\s*debe tenerse en cuenta/gi,
  /debe tenerse en cuenta/gi,
];

export const cleanAssistantText = (text = '') => {
  let cleaned = text
    .replace(/^###?\s+/gm, '')
    .replace(/\*\*/g, '')
    .replace(/^\s*\*\s+/gm, '')
    .replace(/^\s*-\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n');
  GENERIC_PHRASES.forEach((re) => {
    cleaned = cleaned.replace(re, '');
  });
  // Corregir errores conocidos de la IA
  cleaned = cleaned
    // "Art. 29/30 de la LPCL establece que el trabajador puede ser despedido sin expresión de causa" → CORREGIR
    .replace(/Art\.?\s*(29|30)\s*(de\s+)?la?\s+(LPCL|Ley\s+de\s+Productividad\s+y\s+Competitividad\s+Laboral\s*\(LPCL\)?)[^.]*?trabajador\s+puede\s+ser\s+despedido\s+sin\s+(expresion|expresión)\s+de\s+causa[^.]*\./gi,
      'El Art. 22 de la LPCL (D.S. 003-97-TR) exige causa justa para despedir. En Peru no existe el despido sin expresion de causa.')
  cleaned = cleaned
    .replace(/  +/g, ' ')
    .replace(/\.\s*\./g, '.')
    .replace(/\n\s*\n\s*\n/g, '\n\n')
    .replace(/,(\s*[\]\)\}])/g, '$1')
    .trim();
  return cleaned;
};

const buildCaseContext = ({ caseData, documents, notes, importantDates, officialReferences }) => ({
  expediente: {
    id: caseData.id,
    cliente: caseData.clientName,
    identificacion: caseData.dni,
    contraparte: caseData.counterparty,
    juez: caseData.judge,
    especialista: caseData.specialist,
    materia: caseData.type,
    estado: caseData.status,
    resumen: caseData.summary || 'Sin resumen registrado.',
    ultimaActualizacion: caseData.lastUpdate,
  },
  documentos: documents.map((doc) => ({
    nombre: doc.name,
    fecha: doc.date,
    tipo: doc.type,
    tamano: doc.size,
    extracto: doc.excerpt,
    contenido: doc.content,
  })),
  notas: notes.map((note) => ({
    texto: note.text,
    autor: note.author,
    fecha: note.date,
  })),
  vencimientos: importantDates.map((item) => ({
    titulo: item.title,
    fecha: item.date,
    prioridad: item.priority,
    estado: item.status,
  })),
  normasVinculadas: officialReferences.map((item) => ({
    titulo: item.title,
    fuente: item.source,
    entidad: item.entity,
    tipo: item.type,
    materia: item.category,
    fecha: item.date,
    impacto: item.impact,
    url: item.url,
  })),
});

const buildPrompt = (question, context) => `
CONTEXTO DEL EXPEDIENTE:
${JSON.stringify(context, null, 2)}

${CITATION_RULES}

PREGUNTA DEL USUARIO:
${question}
`;

export const askGeminiAboutCase = async ({
  question,
  caseData,
  documents,
  notes,
  importantDates,
  officialReferences,
  systemPrompt = null,
  history = null,
}) => {
  if (!isGeminiConfigured) {
    throw new Error('Gemini no esta configurado (Supabase no disponible).');
  }
  const context = buildCaseContext({ caseData, documents, notes, importantDates, officialReferences });
  const text = await askBackend({
    prompt: buildPrompt(question, context),
    temperature: 0.1,
    maxOutputTokens: 3000,
    systemPrompt: systemPrompt || SYSTEM_PROMPT_LEGAL_PERU,
    history,
  });
  return cleanAssistantText(text);
};

const buildRegistryContext = ({ item, cases }) => ({
  registroOficial: {
    titulo: item.title,
    fecha: item.date,
    tipo: item.type,
    fuente: item.source,
    entidad: item.entity,
    resumen: item.summary,
    impactoBase: item.impact,
    url: item.url,
    materia: item.category,
    urgencia: item.urgency,
  },
  expedientesDisponibles: cases.map((caseItem) => ({
    id: caseItem.id,
    cliente: caseItem.clientName,
    materia: caseItem.type,
    estado: caseItem.status,
    resumen: caseItem.summary,
    ultimaActualizacion: caseItem.lastUpdate,
  })),
});

const buildRegistryPrompt = (context) => `
Analiza el registro oficial entregado y compáralo con los expedientes disponibles del abogado.
Debes devolver tu respuesta EXCLUSIVAMENTE en el siguiente formato JSON, sin texto adicional:

{
  "impact_level": "rojo", // "rojo", "amarillo" o "verde"
  "affected_cases": [], // Arreglo con los IDs de los casos afectados
  "summary": "Explicación directa de 1 o 2 oraciones."
}

Reglas para el nivel de impacto:
- "rojo": Si la norma altera plazos, procedimientos o derechos que impactan DIRECTAMENTE a uno o mas de los expedientes activos en el contexto.
- "amarillo": Si la norma es de la misma materia legal que los expedientes, pero no afecta directamente, o sirve para asesoria preventiva.
- "verde": Si la norma es administrativa o irrelevante para los casos actuales.

Contexto:
${JSON.stringify(context, null, 2)}
`;

export const analyzeOfficialRegistryItem = async ({ item, cases }) => {
  if (!isGeminiConfigured) {
    throw new Error('Gemini no esta configurado.');
  }
  const context = buildRegistryContext({ item, cases });
  const text = await askBackend({
    prompt: buildRegistryPrompt(context),
    temperature: 0.1,
    maxOutputTokens: 2000,
    responseJson: true,
    systemPrompt: SYSTEM_PROMPT_LEGAL_PERU,
  });
  
  try {
    return JSON.parse(text);
  } catch (err) {
    const cleaned = text.replace(/\`\`\`json\n?|\n?\`\`\`/g, '').trim();
    try {
      return JSON.parse(cleaned);
    } catch (e) {
      return { impact_level: 'verde', affected_cases: [], summary: cleanAssistantText(text) };
    }
  }
};

const buildSpecializedAssistantPrompt = ({ bot, question, promptContext, attachmentContext }) => `
Especialidad declarada: ${bot.description || 'Asistencia legal general'}.
Documentos de referencia disponibles segun el sistema: ${bot.docs || 0}.
${promptContext ? `\nInstrucciones o prompts seleccionados para este asistente:\n${promptContext}\n` : ''}
${attachmentContext ? `\nDocumento adjunto cargado por el usuario:\n${attachmentContext}\n` : ''}

${CITATION_RULES}

PREGUNTA DEL USUARIO:
${question}
`;

export const askGeminiSpecializedAssistant = async ({ bot, question, attachmentContext = '', history = null }) => {
  if (!isGeminiConfigured) {
    throw new Error('Gemini no esta configurado.');
  }
  const text = await askBackend({
    prompt: buildSpecializedAssistantPrompt({
      bot,
      question,
      promptContext: bot.promptContext || '',
      attachmentContext,
    }),
    temperature: 0.15,
    maxOutputTokens: 4096,
    systemPrompt: SYSTEM_PROMPT_LEGAL_PERU,
    history,
  });
  return cleanAssistantText(text);
};

const buildVaultAssistantPrompt = ({ question, cases }) => `
Usa solo los expedientes entregados como contexto. Si preguntan por conteos, calcula con estos datos.
Si no encuentras un expediente, dilo sin tratarlo como error tecnico.

Expedientes:
${JSON.stringify(cases.map((caseItem) => ({
  id: caseItem.id,
  cliente: caseItem.clientName,
  identificacion: caseItem.dni,
  materia: caseItem.type,
  estado: caseItem.status,
  resumen: caseItem.summary,
  ultimaActualizacion: caseItem.lastUpdate,
  documentos: Array.isArray(caseItem.documents) ? caseItem.documents.length : 0,
  notas: Array.isArray(caseItem.notes) ? caseItem.notes.length : 0,
  fechas: Array.isArray(caseItem.importantDates) ? caseItem.importantDates.length : 0,
  normas: Array.isArray(caseItem.officialReferences) ? caseItem.officialReferences.length : 0,
})), null, 2)}

${CITATION_RULES}

PREGUNTA:
${question}
`;

export const askGeminiVaultAssistant = async ({ question, cases }) => {
  if (!isGeminiConfigured) {
    throw new Error('Gemini no esta configurado.');
  }
  const text = await askBackend({
    prompt: buildVaultAssistantPrompt({ question, cases }),
    temperature: 0.15,
    maxOutputTokens: 2000,
    systemPrompt: SYSTEM_PROMPT_LEGAL_PERU,
  });
  return cleanAssistantText(text);
};

const buildResolutionPrompt = (documentText) => `
Analiza el siguiente documento judicial o resolucion peruana y extrae la informacion operativa clave de manera precisa.
Responde estrictamente en formato JSON.

Campos requeridos en el JSON:
1. "latestProgress": Un resumen conciso de 1 frase del avance real (que se resolvio, que paso con el caso, ej. "Se declara admisible la demanda de alimentos y se programa audiencia para el 15 de julio"). Evita saludos o disclaimers.
2. "hearingLink": Busca enlaces a salas virtuales (Google Meet, Zoom, MS Teams, Jitsi, etc.) que aparezcan en el texto. Devuelve el enlace exacto como cadena de texto. Si no hay ninguno, devuelve "".
3. "urgency": Indica el nivel de urgencia del caso ("Alta", "Media", "Baja"). Si hay plazos inminentes o audiencias programadas, marca "Alta".
4. "newDeadlines": Un arreglo de objetos con los nuevos plazos detectados en el texto. Cada plazo debe tener:
   - "title": Descripcion del plazo (ej: "Subsanar demanda", "Presentar descargos", "Audiencia unica").
   - "date": Fecha limite en formato "YYYY-MM-DD" (calcula la fecha si el texto menciona "dentro de 3 dias habiles", asumiendo que la fecha de la resolucion es hoy ${new Date().toISOString().split('T')[0]}, o extrae la fecha explicita si figura).
   - "priority": "Alta", "Media", o "Baja".

Ejemplo de respuesta esperada:
{
  "latestProgress": "El juzgado admite a tramite la contestacion de la demanda y corre traslado al demandante.",
  "hearingLink": "https://meet.google.com/abc-defg-hij",
  "urgency": "Alta",
  "newDeadlines": [
    {
      "title": "Audiencia de pruebas",
      "date": "2026-06-25",
      "priority": "Alta"
    }
  ]
}

Documento a analizar:
${documentText}
`;

const extractFirstJsonObject = (text) => {
  const trimmed = text.trim();
  const candidates = [];

  if (trimmed.startsWith('{')) candidates.push(trimmed);

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.push(fenced[1].trim());

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch (_) {
      // intentar el siguiente
    }
  }
  throw new Error('No se encontro un JSON valido en la respuesta.');
};

// Ampliado a 120,000 caracteres (~40-50 páginas) para aprovechar el contexto de llama-3.3-70b
const MAX_RESOLUTION_CHARS = 120000;

const truncateForAi = (text = '') => {
  if (!text || text.length <= MAX_RESOLUTION_CHARS) return text;
  // Si es muy largo, guardamos el principio y el final, cortando el medio (donde suele haber menos valor legal)
  const headSize = Math.floor(MAX_RESOLUTION_CHARS * 0.6); // 60% inicial
  const tailSize = Math.floor(MAX_RESOLUTION_CHARS * 0.4); // 40% final
  const head = text.slice(0, headSize);
  const tail = text.slice(-tailSize);
  return `${head}\n\n[... TEXTO TRUNCADO POR EXCESO DE LONGITUD ...]\n\n${tail}`;
};

export const extractResolutionDetails = async (documentText) => {
  if (!isGeminiConfigured) {
    return simulateLocalResolutionExtraction(documentText);
  }
  const trimmedText = truncateForAi(documentText);
  try {
    const text = await askBackend({
      prompt: buildResolutionPrompt(trimmedText),
      temperature: 0.1,
      maxOutputTokens: 2000,
      responseJson: true,
    });
    return extractFirstJsonObject(text);
  } catch (error) {
    console.warn('Fallo en la extraccion de resolucion con IA. Usando simulacion local.', error);
    return simulateLocalResolutionExtraction(documentText);
  }
};

const simulateLocalResolutionExtraction = (text) => {
  const lowerText = text.toLowerCase();

  let latestProgress = 'Se vinculo una nueva resolucion al expediente. Revisar los anexos.';
  let hearingLink = '';
  let urgency = 'Media';
  const newDeadlines = [];

  const meetMatch = text.match(/(https?:\/\/(?:meet\.google\.com|zoom\.us|teams\.microsoft\.com)\/[^\s"']+)/i);
  if (meetMatch) {
    hearingLink = meetMatch[1];
    urgency = 'Alta';
    latestProgress = 'Se programo audiencia virtual y se detecto enlace de sala en la resolucion.';
    newDeadlines.push({
      id: Date.now(),
      title: 'Audiencia Virtual',
      date: new Date(Date.now() + 5 * 86400000).toISOString().split('T')[0],
      priority: 'Alta',
      status: 'Pendiente',
    });
  } else if (lowerText.includes('audiencia') || lowerText.includes('vista de la causa')) {
    urgency = 'Alta';
    latestProgress = 'Se programo audiencia o vista de causa en el expediente.';
    newDeadlines.push({
      id: Date.now(),
      title: 'Audiencia programada',
      date: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
      priority: 'Alta',
      status: 'Pendiente',
    });
  } else if (lowerText.includes('traslado') || lowerText.includes('subsanar') || lowerText.includes('plazo') || lowerText.includes('dias')) {
    urgency = 'Alta';
    latestProgress = 'Se notifica plazo para subsanar o absolver traslado en el expediente.';
    newDeadlines.push({
      id: Date.now(),
      title: 'Subsanar / Absolver resolucion',
      date: new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0],
      priority: 'Alta',
      status: 'Pendiente',
    });
  } else if (lowerText.includes('sentencia') || lowerText.includes('declara')) {
    latestProgress = 'Se notifico sentencia o resolucion decisoria en el expediente.';
    urgency = 'Media';
  }

  return {
    latestProgress,
    hearingLink,
    urgency,
    newDeadlines,
  };
};
