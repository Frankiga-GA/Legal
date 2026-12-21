// =============================================================================
// src/services/agentKnowledgeStore.js
// =============================================================================
// Base de conocimiento y documentos doctrinales del Agente.
// Permite que cada asistente (o el general) tenga archivos base permanentes
// (PDF, DOCX, TXT) que fundamentan y orientan sus respuestas.
// Persistido en Supabase Cloud Storage con caché local para sincronización multidispositivo.
// =============================================================================

import { isSupabaseConfigured, supabase } from '../utils/supabase';
import { formatFragments, retrieveDocumentFragments } from './documentRetrieval';

const STORAGE_BUCKET = 'case-documents';
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || 'https://hpxtnzcnvtqinchqarms.supabase.co').replace(/\/+$/, '');
const BACKEND_URL = '/api';

const STORAGE_PREFIX = 'lusti_agent_docs_';
const documentCache = new Map();

const knowledgeHeaders = async () => {
  const headers = { 'Content-Type': 'application/json' };
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data?.session?.access_token) headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  return headers;
};

const saveKnowledgeItem = async (assistantId, document) => {
  const aid = assistantId == null || assistantId === '' ? 'general' : String(assistantId);
  const response = await fetch(`${BACKEND_URL}/system/knowledge-items/${encodeURIComponent(aid)}/${encodeURIComponent(document.id)}`, {
    method: 'POST', headers: await knowledgeHeaders(), body: JSON.stringify({ document }),
  });
  if (!response.ok) throw new Error('No se pudo guardar el documento en Supabase.');
};

const getKey = (assistantId) => {
  const aid = assistantId == null || assistantId === '' ? 'general' : String(assistantId);
  return `${STORAGE_PREFIX}${aid}`;
};

const storeLocalDocuments = (assistantId, docs) => {
  const key = getKey(assistantId);
  documentCache.set(key, docs);
  try {
    localStorage.setItem(key, JSON.stringify(docs));
  } catch {
    // Large libraries may exceed browser storage. Supabase remains the source of truth.
    try { localStorage.removeItem(key); } catch {}
  }
  window.dispatchEvent(new CustomEvent('lusti-agent-docs-updated', { detail: { assistantId } }));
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

  // New documents are stored separately. Legacy libraries remain readable.
  try {
    const headers = await knowledgeHeaders();
    const base = `${BACKEND_URL}/system/knowledge-items/${encodeURIComponent(aid)}`;
    const response = await fetch(base, { headers, cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudo listar la biblioteca.');
    const { ids } = await response.json();
    if (!Array.isArray(ids)) throw new Error('Biblioteca no válida.');
    const items = [];
    for (let i = 0; i < ids.length; i += 6) {
      const batch = await Promise.all(ids.slice(i, i + 6).map(async (id) => {
        const item = await fetch(`${base}/${encodeURIComponent(id)}`, { headers, cache: 'no-store' });
        if (!item.ok) throw new Error('No se pudo leer un documento base.');
        return (await item.json()).document;
      }));
      items.push(...batch);
    }
    const merged = new Map((remoteDocs || []).map((doc) => [doc.id, doc]));
    for (const item of items) {
      if (item.deleted) merged.delete(item.id);
      else merged.set(item.id, item);
    }
    remoteDocs = [...merged.values()];
  } catch (error) {
    console.warn('No se pudo sincronizar la biblioteca de documentos.', error?.message);
    return listKnowledgeDocuments(assistantId);
  }

  if (remoteDocs) {
    storeLocalDocuments(assistantId, remoteDocs);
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
    const key = getKey(assistantId);
    if (documentCache.has(key)) return documentCache.get(key);
    const raw = localStorage.getItem(key);
    const docs = raw ? JSON.parse(raw) : [];
    documentCache.set(key, docs);
    return docs;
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
  await saveKnowledgeItem(assistantId, newDoc);
  storeLocalDocuments(assistantId, updated);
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
  const changed = updated.find((doc) => doc.id === docId);
  if (!changed) throw new Error('Documento no encontrado.');
  await saveKnowledgeItem(assistantId, changed);
  storeLocalDocuments(assistantId, updated);
  return updated;
};

/**
 * Elimina un documento base.
 */
export const deleteKnowledgeDocument = async (assistantId, docId) => {
  const docs = listKnowledgeDocuments(assistantId);
  const updated = docs.filter((doc) => doc.id !== docId);
  await saveKnowledgeItem(assistantId, { id: docId, deleted: true });
  storeLocalDocuments(assistantId, updated);
  return updated;
};

/**
 * Construye el bloque de contexto doctrinal para inyectar en el prompt de la IA.
 * Filtra solo los documentos activos y respeta un límite de caracteres.
 */
export const buildKnowledgeContext = (assistantId, query, maxChars = 4800) => {
  const docs = listKnowledgeDocuments(assistantId).filter((doc) => doc.active !== false);
  if (!docs.length) {
    return { contextPrompt: '', sources: [], activeCount: 0 };
  }

  const fragments = retrieveDocumentFragments(docs, query, maxChars);
  const sources = [...new Set(fragments.map((fragment) => fragment.name))];
  const contextPrompt = fragments.length
    ? `\n\nFragmentos de la base del agente relacionados con la consulta. Cita la fuente cuando la uses. Son extractos parciales, no una revisión íntegra.\n\n${formatFragments(fragments)}\n\n`
    : '\n\nNo se encontraron fragmentos de la base del agente para esta consulta. No atribuyas conclusiones a esa base.\n\n';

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
