// =============================================================================
// src/services/agentKnowledgeStore.js
// =============================================================================
// Base de conocimiento y documentos doctrinales del Agente.
// Permite que cada asistente (o el general) tenga archivos base permanentes
// (PDF, DOCX, TXT) que fundamentan y orientan sus respuestas.
// =============================================================================

const STORAGE_PREFIX = 'lusti_agent_docs_';

const getKey = (assistantId) => {
  const aid = assistantId == null || assistantId === '' ? 'general' : String(assistantId);
  return `${STORAGE_PREFIX}${aid}`;
};

/**
 * Lista todos los documentos base asociados a un asistente.
 */
export const listKnowledgeDocuments = (assistantId) => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getKey(assistantId));
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Error al leer documentos base del agente:', err);
    return [];
  }
};

/**
 * Agrega un nuevo documento base con su texto extraído.
 */
export const addKnowledgeDocument = (assistantId, { name, size, type, extractedText }) => {
  const docs = listKnowledgeDocuments(assistantId);
  const newDoc = {
    id: `kdoc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    assistantId: assistantId == null || assistantId === '' ? null : String(assistantId),
    name: name || 'Documento sin nombre',
    size: size || 0,
    type: type || 'application/octet-stream',
    extractedText: String(extractedText || '').trim(),
    active: true,
    createdAt: new Date().toISOString(),
  };

  const updated = [newDoc, ...docs];
  try {
    localStorage.setItem(getKey(assistantId), JSON.stringify(updated));
  } catch (err) {
    console.warn('Alerta de almacenamiento local para documentos del agente:', err);
  }
  return newDoc;
};

/**
 * Activa o desactiva un documento base.
 */
export const toggleKnowledgeDocument = (assistantId, docId, active) => {
  const docs = listKnowledgeDocuments(assistantId);
  const updated = docs.map((doc) =>
    doc.id === docId ? { ...doc, active: active !== undefined ? active : !doc.active } : doc
  );
  try {
    localStorage.setItem(getKey(assistantId), JSON.stringify(updated));
  } catch (err) {
    console.error(err);
  }
  return updated;
};

/**
 * Elimina un documento base.
 */
export const deleteKnowledgeDocument = (assistantId, docId) => {
  const docs = listKnowledgeDocuments(assistantId);
  const updated = docs.filter((doc) => doc.id !== docId);
  try {
    localStorage.setItem(getKey(assistantId), JSON.stringify(updated));
  } catch (err) {
    console.error(err);
  }
  return updated;
};

/**
 * Construye el bloque de contexto doctrinal para inyectar en el prompt de la IA.
 * Filtra solo los documentos activos y respeta un límite de caracteres.
 */
export const buildKnowledgeContext = (assistantId, maxChars = 35000) => {
  const docs = listKnowledgeDocuments(assistantId).filter((doc) => doc.active !== false);
  if (!docs.length) {
    return { contextPrompt: '', sources: [], activeCount: 0 };
  }

  const sources = docs.map((d) => d.name);
  const budgetPerDoc = Math.floor(maxChars / docs.length);

  const formattedSnippets = docs.map((doc, idx) => {
    const textSnippet = doc.extractedText.slice(0, Math.max(budgetPerDoc, 4000));
    return `--- DOCUMENTO DOCTRINAL BASE [${idx + 1}]: "${doc.name}" ---\n${textSnippet}\n[FIN DE ${doc.name}]`;
  }).join('\n\n');

  const contextPrompt = `\n\n[BASE DE CONOCIMIENTO Y DOCTRINA PERMANENTE DEL AGENTE]\n` +
    `Como agente legal especializado, cuentas con los siguientes documentos base de consulta obligatoria provistos por tu estudio.\n` +
    `Utiliza sus criterios, cláusulas, directivas y fundamentos jurídicos de forma prioritaria para formular tus análisis, recomendaciones y redacciones:\n\n` +
    formattedSnippets +
    `\n\n[FIN DE BASE DE CONOCIMIENTO. Cita estos documentos cuando utilices sus cláusulas o fundamentos.]\n\n`;

  return { contextPrompt, sources, activeCount: docs.length };
};

export default {
  listKnowledgeDocuments,
  addKnowledgeDocument,
  toggleKnowledgeDocument,
  deleteKnowledgeDocument,
  buildKnowledgeContext,
};

