import { isSupabaseConfigured, supabase } from '../utils/supabase';
import { apiAuthFetch } from './orgService';

const TABLE_NAME = 'cases';

const getCurrentUserId = async () => {
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) return null;
  return data.session.user.id;
};

const toAppCase = (row) => ({
  id: row.id,
  clientName: row.client_name,
  clientEmail: row.client_email || row.metadata?.client_email || row.metadata?.clientEmail || '',
  dni: row.dni,
  type: row.type,
  status: row.status,
  summary: row.summary || '',
  lastUpdate: row.last_update,
  latestProgress: row.latest_progress || '',
  hearingLink: row.hearing_link || '',
  counterparty: row.counterparty || '',
  urgency: row.urgency || 'Media',
  documents: Array.isArray(row.documents) ? row.documents : [],
  notes: Array.isArray(row.notes) ? row.notes : [],
  importantDates: Array.isArray(row.important_dates) ? row.important_dates : [],
  officialReferences: Array.isArray(row.official_references) ? row.official_references : [],
  judge: row.judge || '',
  specialist: row.specialist || '',
  cuaderno: row.cuaderno || '',
  escritoNro: row.escrito_nro || '',
  metadata: row.metadata || {},
  permissions: row._permissions || null,
  isOwner: row._isOwner !== undefined ? row._isOwner : undefined,
});

const toDbCase = (caseData) => ({
  id: caseData.id,
  client_name: caseData.clientName,
  dni: caseData.dni,
  type: caseData.type,
  status: caseData.status,
  summary: caseData.summary || '',
  last_update: caseData.lastUpdate || new Date().toISOString().split('T')[0],
  latest_progress: caseData.latestProgress || '',
  hearing_link: caseData.hearingLink || '',
  counterparty: caseData.counterparty || '',
  urgency: caseData.urgency || 'Media',
  documents: caseData.documents || [],
  notes: caseData.notes || [],
  important_dates: caseData.importantDates || [],
  official_references: caseData.officialReferences || [],
  judge: caseData.judge || '',
  specialist: caseData.specialist || '',
  cuaderno: caseData.cuaderno || '',
  escrito_nro: caseData.escritoNro || '',
  metadata: {
    ...(caseData.metadata || {}),
    client_email: caseData.clientEmail || caseData.metadata?.client_email || '',
  },
  updated_at: new Date().toISOString(),
});

export const canUseSupabaseCases = () => isSupabaseConfigured && Boolean(supabase);

export const fetchSupabaseCases = async () => {
  if (!canUseSupabaseCases()) return { cases: [], error: null, skipped: true };

  const userId = await getCurrentUserId();
  if (!userId) return { cases: [], error: null, skipped: true };

  // Ruta autoritativa multi-estudio (devuelve expedientes propios, del estudio y compartidos + permisos)
  try {
    const res = await apiAuthFetch('/cases');
    if (Array.isArray(res?.cases)) {
      const mappedCases = res.cases.map((row) => ({
        ...toAppCase(row),
        isOwner: row._isOwner !== undefined ? row._isOwner : row.user_id === userId,
        isShared: row.user_id !== userId,
      }));
      const uniqueCases = Array.from(new Map(mappedCases.map((c) => [c.id, c])).values());
      return { cases: uniqueCases, error: null, skipped: false };
    }
  } catch (apiErr) {
    if (apiErr?.message?.includes('suspendida') || apiErr?.message?.includes('403')) {
      return { cases: [], error: apiErr, skipped: false };
    }
    console.warn('[supabaseCaseStore] Fallback a consulta directa:', apiErr?.message);
  }

  // Fallback directo si backend no responde
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select('*')
    .order('last_update', { ascending: false });

  if (error) return { cases: [], error, skipped: false };
  
  const mappedCases = (data || []).map((row) => ({
    ...toAppCase(row),
    isOwner: row.user_id === userId,
    isShared: row.user_id !== userId,
  }));
  
  const uniqueCases = Array.from(new Map(mappedCases.map(c => [c.id, c])).values());
  
  return { cases: uniqueCases, error: null, skipped: false };
};

export const updateSupabaseCase = async (oldCaseId, caseData) => {
  if (!canUseSupabaseCases()) return { error: null, skipped: true };

  const userId = await getCurrentUserId();
  if (!userId) return { error: null, skipped: true };

  const payload = {
    ...toDbCase(caseData),
  };

  try {
    const res = await apiAuthFetch(`/cases/${encodeURIComponent(oldCaseId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return { data: res?.case ? toAppCase(res.case) : null, error: null, skipped: false };
  } catch (apiErr) {
    return { error: apiErr, skipped: false };
  }
};

export const upsertSupabaseCase = async (caseData) => {
  return updateSupabaseCase(caseData.id, caseData);
};

export const insertSupabaseCase = async (caseData) => {
  if (!canUseSupabaseCases()) {
    return { data: { ...caseData, id: `temp-${Date.now()}` }, error: null, skipped: true };
  }

  const userId = await getCurrentUserId();
  if (!userId) return { data: null, error: null, skipped: true };

  const payload = {
    ...toDbCase(caseData),
  };

  try {
    const res = await apiAuthFetch('/cases', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res?.case) {
      const mapped = toAppCase(res.case);
      mapped.isOwner = true;
      return { data: mapped, error: null, skipped: false };
    }
    return { data: null, error: new Error('No se recibió el expediente creado.'), skipped: false };
  } catch (apiErr) {
    return { data: null, error: apiErr, skipped: false };
  }
};

export const replaceSupabaseCases = async (cases) => {
  if (!canUseSupabaseCases()) return { error: null, skipped: true };

  const userId = await getCurrentUserId();
  if (!userId) return { error: null, skipped: true };

  const { error: deleteError } = await supabase
    .from(TABLE_NAME)
    .delete()
    .eq('user_id', userId);

  if (deleteError) return { error: deleteError, skipped: false };

  const { error } = await supabase
    .from(TABLE_NAME)
    .insert(cases.map((caseData) => ({ ...toDbCase(caseData), user_id: userId })));

  return { error, skipped: false };
};

export const deleteSupabaseCase = async (caseId) => {
  if (!canUseSupabaseCases()) return { error: null, skipped: true };

  const userId = await getCurrentUserId();
  if (!userId) return { error: null, skipped: true };

  try {
    await apiAuthFetch(`/cases/${encodeURIComponent(caseId)}`, { method: 'DELETE' });
    return { error: null, skipped: false };
  } catch (apiErr) {
    return { error: apiErr, skipped: false };
  }
};
