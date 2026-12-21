// =============================================================================
// src/services/orgService.js
// =============================================================================
// Servicio cliente para roles multi-estudio (Super Admin LUSTI, Admin del Estudio,
// Abogado, Practicante e Independiente), permisos granulares, directorio de clientes,
// bitácora de auditoría y supervisión de chats IA del equipo.
// =============================================================================

import { isSupabaseConfigured, supabase } from '../utils/supabase';

const CACHE_KEY = 'lusti_role_context_v1';

export const PERMISSION_DEFINITIONS = [
  { key: 'canCreateCases', label: 'Crear nuevos expedientes' },
  { key: 'canEditCases', label: 'Editar datos, avances y resumen del expediente' },
  { key: 'canManageDates', label: 'Agregar, editar y marcar plazos procesales' },
  { key: 'canUploadDocs', label: 'Subir documentos y agregar notas' },
  { key: 'canDeleteDocsOrNotes', label: 'Eliminar documentos, notas o plazos' },
  { key: 'canDeleteCases', label: 'Eliminar expedientes completos' },
  { key: 'canShareCases', label: 'Compartir expedientes externamente' },
];

export const DEFAULT_ROLE_PERMISSIONS = {
  lawyer: {
    canCreateCases: true,
    canEditCases: true,
    canManageDates: true,
    canUploadDocs: true,
    canDeleteDocsOrNotes: true,
    canDeleteCases: false,
    canShareCases: true,
  },
  intern: {
    canCreateCases: false,
    canEditCases: true,
    canManageDates: true,
    canUploadDocs: true,
    canDeleteDocsOrNotes: false,
    canDeleteCases: false,
    canShareCases: false,
  },
};

let currentContextCache = null;

export const getAccessToken = async () => {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
};

export const apiAuthFetch = async (path, options = {}) => {
  const token = await getAccessToken();
  const headers = {
    ...(options.headers || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path.startsWith('/api') ? path : `/api${path}`, {
    ...options,
    headers,
    cache: 'no-store',
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { detail: text };
  }
  if (!res.ok) {
    throw new Error(data?.detail || data?.message || `Error HTTP ${res.status}`);
  }
  return data;
};

export const getCachedRoleContext = () => {
  if (currentContextCache) return currentContextCache;
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const clearRoleContext = () => {
  currentContextCache = null;
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(CACHE_KEY);
    } catch {}
  }
};

export const fetchRoleContext = async () => {
  const token = await getAccessToken();
  if (!token) {
    clearRoleContext();
    return null;
  }
  const ctx = await apiAuthFetch('/auth/context');
  currentContextCache = ctx;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(ctx));
      window.dispatchEvent(new CustomEvent('lusti-role-context-updated', { detail: ctx }));
    } catch {}
  }
  return ctx;
};

export const hasCasePermission = (permKey, ctx = null) => {
  const active = ctx || getCachedRoleContext();
  if (!active) return true;
  if (active.isSuperAdmin || active.role === 'firm_admin' || active.role === 'independent') return true;
  return Boolean(active.permissions?.[permKey]);
};

// Super Admin endpoints
export const fetchAdminClientsOverview = () => apiAuthFetch('/admin/clients');
export const saveFirmBySuperAdmin = (payload) =>
  apiAuthFetch('/admin/firms', { method: 'POST', body: JSON.stringify(payload) });
export const toggleUserSuspension = (email, suspended) =>
  apiAuthFetch('/admin/users/suspend', { method: 'POST', body: JSON.stringify({ email, suspended }) });

// Firm Admin endpoints
export const fetchFirmInfo = () => apiAuthFetch('/firm/info');
export const saveFirmMember = (payload) =>
  apiAuthFetch('/firm/members', { method: 'POST', body: JSON.stringify(payload) });
export const removeFirmMember = (email, firmId = null) =>
  apiAuthFetch(`/firm/members/${encodeURIComponent(email)}${firmId ? `?firm_id=${encodeURIComponent(firmId)}` : ''}`, {
    method: 'DELETE',
  });

export const fetchAuditLogs = ({ caseId = null, actorEmail = null, limit = 250 } = {}) => {
  const params = new URLSearchParams();
  if (caseId) params.set('case_id', caseId);
  if (actorEmail) params.set('actor_email', actorEmail);
  params.set('limit', String(limit));
  return apiAuthFetch(`/firm/audit?${params.toString()}`);
};

export const fetchTeamChats = ({ memberEmail = null, caseId = null, firmId = null } = {}) => {
  const params = new URLSearchParams();
  if (memberEmail) params.set('member_email', memberEmail);
  if (caseId) params.set('case_id', caseId);
  if (firmId) params.set('firm_id', firmId);
  const qs = params.toString();
  return apiAuthFetch(`/firm/chats${qs ? `?${qs}` : ''}`);
};
