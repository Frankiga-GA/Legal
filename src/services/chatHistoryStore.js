// src/services/chatHistoryStore.js
// Persistencia del historial de chat por expediente en Supabase.
import { isSupabaseConfigured, supabase } from '../utils/supabase';
import { apiAuthFetch } from './orgService';

const TABLE_NAME = 'case_chats';

const getCurrentUserId = async () => {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) return null;
  return data.session.user.id;
};

export const canUseChatHistory = () => isSupabaseConfigured && Boolean(supabase);

export const loadCaseChats = async (caseId) => {
  if (!canUseChatHistory() || !caseId) return { messages: [], error: null, skipped: true };
  const userId = await getCurrentUserId();
  if (!userId) return { messages: [], error: null, skipped: true };

  try {
    const res = await apiAuthFetch(`/cases/${encodeURIComponent(caseId)}/chats`);
    if (Array.isArray(res?.messages)) {
      return {
        messages: res.messages.map((row) => ({
          id: row.id,
          role: row.role,
          content: row.content,
          created_at: row.created_at,
          actorName: row.actorName,
          actorEmail: row.actorEmail,
          actorRoleLabel: row.actorRoleLabel,
        })),
        error: null,
        skipped: false,
      };
    }
  } catch {
    /* fallback directo */
  }

  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select('id, role, content, created_at')
    .eq('case_id', caseId)
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) return { messages: [], error, skipped: false };
  return {
    messages: (data || []).map((row) => ({
      id: row.id,
      role: row.role,
      content: row.content,
      created_at: row.created_at,
    })),
    error: null,
    skipped: false,
  };
};

export const saveCaseChat = async (caseId, role, content) => {
  if (!canUseChatHistory() || !caseId || !content) {
    return { error: null, skipped: true };
  }
  const userId = await getCurrentUserId();
  if (!userId) return { error: null, skipped: true };

  const { error } = await supabase
    .from(TABLE_NAME)
    .insert({ case_id: caseId, user_id: userId, role, content });

  // Limitar a 50 mensajes por caso (borrar los mas antiguos)
  if (!error) {
    supabase
      .from(TABLE_NAME)
      .select('id')
      .eq('case_id', caseId)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(50, 999999)
      .then(({ data }) => {
        if (data?.length > 0) {
          const ids = data.map((r) => r.id);
          supabase.from(TABLE_NAME).delete().in('id', ids).then(() => {});
        }
      })
      .catch(() => {});
  }

  return { error, skipped: false };
};

export const clearCaseChats = async (caseId) => {
  if (!canUseChatHistory() || !caseId) return { error: null, skipped: true };
  const userId = await getCurrentUserId();
  if (!userId) return { error: null, skipped: true };

  const { error } = await supabase
    .from(TABLE_NAME)
    .delete()
    .eq('case_id', caseId)
    .eq('user_id', userId);

  return { error, skipped: false };
};

// =============================================================================
// Chat IA global (standalone, no atado a un expediente) con gestión de sesiones
// =============================================================================
// Cada sesión representa una conversación independiente (tipo ChatGPT).
// El historial se particiona en Supabase mediante (user_id, assistant_id::session_id).
// =============================================================================

const GLOBAL_TABLE = 'global_chats';
const SESSION_PREFIX = 'lusti_chat_sessions_';

const getSessionKey = (assistantId) => {
  const aid = assistantId == null || assistantId === '' ? 'general' : String(assistantId);
  return `${SESSION_PREFIX}${aid}`;
};

export const normalizeAssistantId = (id, sessionId = null) => {
  if (id == null || id === '') {
    return sessionId ? `general::${sessionId}` : null;
  }
  return sessionId ? `${id}::${sessionId}` : String(id);
};

export const listGlobalChatSessions = (assistantId = null) => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getSessionKey(assistantId));
    let sessions = raw ? JSON.parse(raw) : [];
    if (!sessions.length) {
      const initial = {
        id: `sess_${Date.now()}`,
        title: 'Nueva consulta',
        assistantId: assistantId || null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      sessions = [initial];
      localStorage.setItem(getSessionKey(assistantId), JSON.stringify(sessions));
    }
    return sessions;
  } catch (err) {
    console.error('Error al leer sesiones:', err);
    return [];
  }
};

export const createGlobalChatSession = (assistantId = null, title = 'Nueva consulta') => {
  const sessions = listGlobalChatSessions(assistantId);
  const newSession = {
    id: `sess_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    title,
    assistantId: assistantId || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const updated = [newSession, ...sessions];
  try {
    localStorage.setItem(getSessionKey(assistantId), JSON.stringify(updated));
  } catch (err) {
    console.error(err);
  }
  return newSession;
};

export const updateGlobalChatSession = (assistantId = null, sessionId, patch = {}) => {
  const sessions = listGlobalChatSessions(assistantId);
  const updated = sessions.map((s) => (s.id === sessionId ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s));
  try {
    localStorage.setItem(getSessionKey(assistantId), JSON.stringify(updated));
  } catch (err) {
    console.error(err);
  }
  return updated;
};

export const deleteGlobalChatSession = async (assistantId = null, sessionId) => {
  const sessions = listGlobalChatSessions(assistantId);
  const updated = sessions.filter((s) => s.id !== sessionId);
  try {
    localStorage.setItem(getSessionKey(assistantId), JSON.stringify(updated));
    localStorage.removeItem(`lusti_local_msgs_${normalizeAssistantId(assistantId, sessionId) || 'general'}`);
  } catch (err) {
    console.error(err);
  }
  await clearGlobalChats(assistantId, sessionId);
  return updated;
};

export const loadGlobalChats = async (assistantId = null, sessionId = null) => {
  const localKey = `lusti_local_msgs_${normalizeAssistantId(assistantId, sessionId) || 'general'}`;
  let localMsgs = [];
  try {
    const raw = localStorage.getItem(localKey);
    if (raw) localMsgs = JSON.parse(raw);
  } catch {}

  if (!canUseChatHistory()) return { messages: localMsgs, error: null, skipped: true };
  const userId = await getCurrentUserId();
  if (!userId) return { messages: localMsgs, error: null, skipped: true };

  const normalized = normalizeAssistantId(assistantId, sessionId);
  let query = supabase
    .from(GLOBAL_TABLE)
    .select('id, role, content, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (normalized === null) {
    query = query.is('assistant_id', null);
  } else {
    query = query.eq('assistant_id', normalized);
  }

  const { data, error } = await query;
  if (error) return { messages: localMsgs, error, skipped: false };

  // Fallback para mensajes legacy creados antes de sesiones
  if ((!data || data.length === 0) && sessionId) {
    const legacyNormalized = normalizeAssistantId(assistantId, null);
    let legacyQuery = supabase
      .from(GLOBAL_TABLE)
      .select('id, role, content, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });
    legacyQuery = legacyNormalized === null ? legacyQuery.is('assistant_id', null) : legacyQuery.eq('assistant_id', legacyNormalized);
    const { data: legacyData } = await legacyQuery;
    if (legacyData && legacyData.length > 0) {
      return {
        messages: legacyData.map((row) => ({
          id: row.id,
          role: row.role,
          content: row.content,
          created_at: row.created_at,
        })),
        error: null,
        skipped: false,
      };
    }
  }

  const resultMessages = (data || []).map((row) => ({
    id: row.id,
    role: row.role,
    content: row.content,
    created_at: row.created_at,
  }));

  if (resultMessages.length > 0) {
    try {
      localStorage.setItem(localKey, JSON.stringify(resultMessages));
    } catch {}
  }

  return {
    messages: resultMessages.length > 0 ? resultMessages : localMsgs,
    error: null,
    skipped: false,
  };
};

export const saveGlobalChat = async (assistantId, role, content, sessionId = null) => {
  if (!content) {
    return { error: null, skipped: true };
  }
  const normalized = normalizeAssistantId(assistantId, sessionId);
  const localKey = `lusti_local_msgs_${normalized || 'general'}`;

  try {
    const raw = localStorage.getItem(localKey);
    const msgs = raw ? JSON.parse(raw) : [];
    msgs.push({ id: `local_${Date.now()}`, role, content, created_at: new Date().toISOString() });
    localStorage.setItem(localKey, JSON.stringify(msgs));
  } catch {}

  // Auto-titular la sesión con la primera pregunta
  if (role === 'user' && sessionId) {
    try {
      const sessions = listGlobalChatSessions(assistantId);
      const current = sessions.find((s) => s.id === sessionId);
      if (current && (current.title === 'Nueva consulta' || current.title === 'Nueva conversación')) {
        const cleanTitle = content.split('\n')[0].replace(/[#*`_~]/g, '').trim().slice(0, 36);
        if (cleanTitle) {
          updateGlobalChatSession(assistantId, sessionId, { title: cleanTitle });
        }
      }
    } catch {}
  }

  if (!canUseChatHistory()) return { error: null, skipped: true };
  const userId = await getCurrentUserId();
  if (!userId) return { error: null, skipped: true };

  const { error } = await supabase
    .from(GLOBAL_TABLE)
    .insert({
      user_id: userId,
      assistant_id: normalized,
      role,
      content,
    });

  return { error, skipped: false };
};

export const clearGlobalChats = async (assistantId = null, sessionId = null) => {
  const normalized = normalizeAssistantId(assistantId, sessionId);
  const localKey = `lusti_local_msgs_${normalized || 'general'}`;
  try {
    localStorage.removeItem(localKey);
  } catch {}

  if (!canUseChatHistory()) return { error: null, skipped: true };
  const userId = await getCurrentUserId();
  if (!userId) return { error: null, skipped: true };

  let query = supabase
    .from(GLOBAL_TABLE)
    .delete()
    .eq('user_id', userId);
  query = normalized === null
    ? query.is('assistant_id', null)
    : query.eq('assistant_id', normalized);

  const { error } = await query;
  return { error, skipped: false };
};

// ---------------------------------------------------------------------------
// Borrado individual de un mensaje (usado por editar/borrar mensaje)
// ---------------------------------------------------------------------------
export const deleteCaseChatMsg = async (msgId) => {
  if (!canUseChatHistory() || !msgId) return { error: null, skipped: true };
  const userId = await getCurrentUserId();
  if (!userId) return { error: null, skipped: true };
  const { error } = await supabase.from(TABLE_NAME).delete().eq('id', msgId).eq('user_id', userId);
  return { error, skipped: false };
};

export const deleteGlobalChatMsg = async (msgId) => {
  if (!canUseChatHistory() || !msgId) return { error: null, skipped: true };
  const userId = await getCurrentUserId();
  if (!userId) return { error: null, skipped: true };
  const { error } = await supabase.from(GLOBAL_TABLE).delete().eq('id', msgId).eq('user_id', userId);
  return { error, skipped: false };
};

export const deleteCaseChatMessages = async (ids) => {
  if (!canUseChatHistory() || !ids?.length) return { error: null, skipped: true };
  const userId = await getCurrentUserId();
  if (!userId) return { error: null, skipped: true };

  const { error } = await supabase
    .from(TABLE_NAME)
    .delete()
    .in('id', ids)
    .eq('user_id', userId);

  return { error, skipped: false };
};

export const deleteGlobalChatMessages = async (ids) => {
  if (!canUseChatHistory() || !ids?.length) return { error: null, skipped: true };
  const userId = await getCurrentUserId();
  if (!userId) return { error: null, skipped: true };

  const { error } = await supabase
    .from(GLOBAL_TABLE)
    .delete()
    .in('id', ids)
    .eq('user_id', userId);

  return { error, skipped: false };
};
