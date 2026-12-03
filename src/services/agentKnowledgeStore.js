// =============================================================================
// src/services/agentKnowledgeStore.js
// =============================================================================
// Base de conocimiento y documentos doctrinales del Agente.
// Permite que cada asistente (o el general) tenga archivos base permanentes
// (PDF, DOCX, TXT) que fundamentan y orientan sus respuestas.
// Persistido en Supabase Cloud Storage con caché local para sincronización multidispositivo.
// =============================================================================

import { isSupabaseConfigured, supabase } from '../utils/supabase';

const STORAGE_BUCKET = 'case-documents';
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || 'https://hpxtnzcnvtqinchqarms.supabase.co').replace(/\/+$/, '');
const BACKEND_URL = '/api';

const STORAGE_PREFIX = 'lusti_agent_docs_';

const getKey = (assistantId) => {
  const aid = assistantId == null || assistantId === '' ? 'general' : String(assistantId);
  return `${STORAGE_PREFIX}${aid}`;
};

/**
 * Guarda los documentos de un agente en Supabase Cloud Storage
 */
export const saveKnowledgeToSupabase = async (assistantId, docs) => {
  const aid = assistantId == null || assistantId === '' ? 'general' : String(assistantId);
  const path = `system/knowledge/${aid}.json`;

  // 1. Priorizar backend (/api/system/knowledge/:id) con SUPABASE_SERVICE_ROLE_KEY
  try {
    const res = await fetch(`${BACKEND_URL}/system/knowledge/${aid}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documents: docs }),
    });
    if (res.ok) return true;
  } catch (err) {
    console.warn('[agentKnowledgeStore] Error POST /api/system/knowledge:', err);
  }

  // 2. Respaldo directo a Supabase Storage
  if (isSupabaseConfigured && supabase) {
    try {
      const jsonStr = JSON.stringify(docs, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(path, blob, { upsert: true, cacheControl: '0' });
      if (!error) return true;
    } catch (err) {
      console.warn('[agentKnowledgeStore] Error subiendo a Supabase Storage:', err);
    }
  }

  return false;
};

/**
 * Descarga y sincroniza los documentos de un agente desde Supabase Cloud
 */
export const fetchKnowledgeFromSupabase = async (assistantId) => {
  if (typeof window === 'undefined') return [];
  const aid = assistantId == null || assistantId === '' ? 'general' : String(assistantId);
  const path = `system/knowledge/${aid}.json`;
  let remoteDocs = null;

  // 1. Priorizar backend autenticado y sin caché
  try {
    const res = await fetch(`${BACKEND_URL}/system/knowledge/${aid}`, { cache: 'no-store' });
    if (res.ok) {
      const body = await res.json();
      if (Array.isArray(body?.documents)) {
        remoteDocs = body.documents;
      }
    }
  } catch {}

  // 2. Respaldo desde URL pública de Supabase Storage
  if (!remoteDocs) {
    try {
      const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${path}?t=${Date.now()}`;
      const res = await fetch(publicUrl, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          remoteDocs = data;
        }
      }
    } catch {}
  }

  if (remoteDocs) {
    try {
      localStorage.setItem(getKey(assistantId), JSON.stringify(remoteDocs));
      window.dispatchEvent(new CustomEvent('lusti-agent-docs-updated', { detail: { assistantId } }));
    } catch {}
    return remoteDocs;
  }

  return listKnowledgeDocuments(assistantId);
};

/**
 * Lista todos los documentos base asociados a un asistente desde caché local.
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
export const addKnowledgeDocument = async (assistantId, { name, size, type, extractedText }) => {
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
    window.dispatchEvent(new CustomEvent('lusti-agent-docs-updated', { detail: { assistantId } }));
  } catch (err) {
    console.warn('Alerta de almacenamiento local para documentos del agente:', err);
  }

  // Sincronizar en Supabase Cloud
  const ok = await saveKnowledgeToSupabase(assistantId, updated);
  if (!ok) {
    throw new Error('No se pudo guardar el documento en la base de datos de Supabase.');
  }
  return newDoc;
};

/**
 * Activa o desactiva un documento base.
 */
export const toggleKnowledgeDocument = async (assistantId, docId, active) => {
  const docs = listKnowledgeDocuments(assistantId);
  const updated = docs.map((doc) =>
    doc.id === docId ? { ...doc, active: active !== undefined ? active : !doc.active } : doc
  );
  try {
    localStorage.setItem(getKey(assistantId), JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('lusti-agent-docs-updated', { detail: { assistantId } }));
  } catch (err) {
    console.error(err);
  }

  const ok = await saveKnowledgeToSupabase(assistantId, updated);
  if (!ok) {
    throw new Error('No se pudo actualizar el documento en Supabase.');
  }
  return updated;
};

/**
 * Elimina un documento base.
 */
export const deleteKnowledgeDocument = async (assistantId, docId) => {
  const docs = listKnowledgeDocuments(assistantId);
  const updated = docs.filter((doc) => doc.id !== docId);
  try {
    localStorage.setItem(getKey(assistantId), JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('lusti-agent-docs-updated', { detail: { assistantId } }));
  } catch (err) {
    console.error(err);
  }

  const ok = await saveKnowledgeToSupabase(assistantId, updated);
  if (!ok) {
    throw new Error('No se pudo eliminar el documento en Supabase.');
  }
  return updated;
};

/**
 * Construye el bloque de contexto doctrinal para inyectar en el prompt de la IA.
 * Filtra solo los documentos activos y respeta un límite de caracteres.
 */
export const buildKnowledgeContext = (assistantId, maxChars = 500000) => {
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
  fetchKnowledgeFromSupabase,
  saveKnowledgeToSupabase,
};
