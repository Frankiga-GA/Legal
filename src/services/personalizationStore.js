// =============================================================================
// src/services/personalizationStore.js
// =============================================================================
// Asistentes personalizados y prompts guardados, persistidos en Supabase.
// Cada usuario solo ve sus propios registros (RLS en el server).
// =============================================================================

import { isSupabaseConfigured, supabase } from '../utils/supabase';
import { getCurrentSession } from './authService';
import { uploadFileToStorage } from './supabaseStorageService';

const ASSISTANTS_TABLE = 'personal_assistants';
const PROMPTS_TABLE = 'personal_prompts';

const PROMPT_CATEGORIES = [
  'Analisis',
  'Redaccion',
  'Resumen',
  'Calculo',
  'Consulta general',
];

const resolveUserId = async () => {
  try {
    const session = await getCurrentSession();
    return session?.user?.id || null;
  } catch {
    return null;
  }
};

const ensureAuth = async () => {
  const userId = await resolveUserId();
  if (!isSupabaseConfigured || !supabase || !userId) {
    throw new Error('Necesitas iniciar sesion para gestionar asistentes o prompts.');
  }
  return userId;
};

const AVATAR_TAG_REGEX = /\n?<!--lusti:avatar:([\s\S]*?)-->/;

export const getCachedAvatar = (id) => {
  if (typeof window === 'undefined' || !id) return '';
  try {
    return localStorage.getItem(`lusti_assistant_avatar_${id}`) || '';
  } catch {
    return '';
  }
};

export const cacheAvatar = (id, avatarUrl) => {
  if (typeof window === 'undefined' || !id) return;
  try {
    if (avatarUrl) {
      localStorage.setItem(`lusti_assistant_avatar_${id}`, avatarUrl);
    } else {
      localStorage.removeItem(`lusti_assistant_avatar_${id}`);
    }
  } catch {}
};

export const removeCachedAvatar = (id) => {
  if (typeof window === 'undefined' || !id) return;
  try {
    localStorage.removeItem(`lusti_assistant_avatar_${id}`);
  } catch {}
};

export const parseDescriptionAndAvatar = (rawDescription, assistantId) => {
  let description = String(rawDescription || '').trim();
  let avatarUrl = '';
  const match = description.match(AVATAR_TAG_REGEX);
  if (match) {
    avatarUrl = match[1].trim();
    description = description.replace(AVATAR_TAG_REGEX, '').trim();
  }
  if (!avatarUrl && assistantId) {
    avatarUrl = getCachedAvatar(assistantId);
  }
  return { description, avatarUrl };
};

export const compressImage = (file, maxSize = 256, quality = 0.85) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          }
        } else {
          if (height > maxSize) {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        try {
          const webp = canvas.toDataURL('image/webp', quality);
          if (webp.startsWith('data:image/webp')) {
            return resolve(webp);
          }
        } catch {}
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

export const dataUrlToBlob = (dataUrl) => {
  try {
    const parts = dataUrl.split(',');
    const mime = parts[0].match(/:(.*?);/)?.[1] || 'image/webp';
    const bstr = atob(parts[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  } catch {
    return null;
  }
};

export const uploadAssistantAvatar = async (file) => {
  if (typeof file === 'string' && (file.startsWith('http://') || file.startsWith('https://'))) {
    return file;
  }
  const dataUrl = await compressImage(file, 300, 0.85);
  const blob = dataUrlToBlob(dataUrl);
  const webpFile = blob ? new File([blob], `avatar_${Date.now()}.webp`, { type: 'image/webp' }) : file;

  // 1. Priorizar backend /api/upload-avatar (usa SUPABASE_SERVICE_ROLE_KEY, funciona en LAN y producción)
  try {
    const formData = new FormData();
    formData.append('file', webpFile);
    const res = await fetch('/api/upload-avatar', {
      method: 'POST',
      body: formData,
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.publicUrl) {
        return data.publicUrl;
      }
    }
  } catch (backendErr) {
    console.warn('[personalization] Error en backend /api/upload-avatar:', backendErr);
  }

  // 2. Respaldo directo a Supabase Storage con supabase client
  try {
    const storageResult = await uploadFileToStorage(webpFile, 'assistant-avatars');
    if (storageResult?.publicUrl) {
      return storageResult.publicUrl;
    }
  } catch (err) {
    console.warn('[personalization] Error en uploadFileToStorage:', err);
  }

  return dataUrl;
};

const fromAssistantRow = (row) => {
  const { description, avatarUrl: parsedAvatar } = parseDescriptionAndAvatar(row.description, row.id);
  return {
    id: row.id,
    name: row.name,
    description,
    avatarUrl: parsedAvatar || row.avatar_url || '',
    systemPrompt: row.system_prompt || '',
    specialty: row.specialty || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

const fromPromptRow = (row) => ({
  id: row.id,
  name: row.name,
  content: row.content || '',
  category: row.category || 'Consulta general',
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

// =============================================================================
// Asistentes personalizados
// =============================================================================

export const listAssistants = async () => {
  const userId = await resolveUserId();
  if (!isSupabaseConfigured || !supabase || !userId) return [];

  const { data, error } = await supabase
    .from(ASSISTANTS_TABLE)
    .select('id, name, description, system_prompt, specialty, created_at, updated_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('[personalization] No se pudieron cargar los asistentes.', error.message);
    return [];
  }
  return (data || []).map(fromAssistantRow);
};

export const createAssistant = async ({ name, description = '', systemPrompt = '', specialty = '', avatarUrl = '' }) => {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('El asistente necesita un nombre.');
  const userId = await ensureAuth();

  const cleanDesc = String(description || '').trim();
  const finalDescription = avatarUrl
    ? `${cleanDesc}\n<!--lusti:avatar:${avatarUrl}-->`
    : cleanDesc;

  const { data, error } = await supabase
    .from(ASSISTANTS_TABLE)
    .insert({
      user_id: userId,
      name: cleanName,
      description: finalDescription,
      system_prompt: String(systemPrompt || '').trim(),
      specialty: String(specialty || '').trim(),
    })
    .select('id, name, description, system_prompt, specialty, created_at, updated_at')
    .single();

  if (error) throw new Error(`No se pudo guardar el asistente: ${error.message}`);
  if (data?.id && avatarUrl) {
    cacheAvatar(data.id, avatarUrl);
  }
  return fromAssistantRow(data);
};

export const updateAssistant = async (id, patch) => {
  const userId = await ensureAuth();
  const update = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) update.name = String(patch.name).trim();
  if (patch.systemPrompt !== undefined) update.system_prompt = String(patch.systemPrompt).trim();
  if (patch.specialty !== undefined) update.specialty = String(patch.specialty).trim();

  if (patch.description !== undefined || patch.avatarUrl !== undefined) {
    const rawDesc = patch.description !== undefined ? patch.description : '';
    const cleanDesc = String(rawDesc || '').replace(AVATAR_TAG_REGEX, '').trim();
    const avatar = patch.avatarUrl !== undefined ? patch.avatarUrl : getCachedAvatar(id);
    update.description = avatar ? `${cleanDesc}\n<!--lusti:avatar:${avatar}-->` : cleanDesc;
    if (avatar) {
      cacheAvatar(id, avatar);
    } else {
      removeCachedAvatar(id);
    }
  }

  const { data, error } = await supabase
    .from(ASSISTANTS_TABLE)
    .update(update)
    .eq('id', id)
    .eq('user_id', userId)
    .select('id, name, description, system_prompt, specialty, created_at, updated_at')
    .single();

  if (error) throw new Error(`No se pudo actualizar el asistente: ${error.message}`);
  return fromAssistantRow(data);
};

export const deleteAssistant = async (id) => {
  const userId = await ensureAuth();
  removeCachedAvatar(id);
  const { error } = await supabase
    .from(ASSISTANTS_TABLE)
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw new Error(`No se pudo eliminar el asistente: ${error.message}`);
  return true;
};

// =============================================================================
// Prompts guardados
// =============================================================================

export { PROMPT_CATEGORIES };

export const listSavedPrompts = async () => {
  const userId = await resolveUserId();
  if (!isSupabaseConfigured || !supabase || !userId) return [];

  const { data, error } = await supabase
    .from(PROMPTS_TABLE)
    .select('id, name, content, category, created_at, updated_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('[personalization] No se pudieron cargar los prompts.', error.message);
    return [];
  }
  return (data || []).map(fromPromptRow);
};

export const createSavedPrompt = async ({ name, content, category = 'Consulta general' }) => {
  const cleanName = String(name || '').trim();
  const cleanContent = String(content || '').trim();
  if (!cleanName) throw new Error('El prompt necesita un nombre.');
  if (!cleanContent) throw new Error('El contenido del prompt no puede estar vacio.');
  const userId = await ensureAuth();

  const safeCategory = PROMPT_CATEGORIES.includes(category) ? category : 'Consulta general';

  const { data, error } = await supabase
    .from(PROMPTS_TABLE)
    .insert({
      user_id: userId,
      name: cleanName,
      content: cleanContent,
      category: safeCategory,
    })
    .select('id, name, content, category, created_at, updated_at')
    .single();

  if (error) throw new Error(`No se pudo guardar el prompt: ${error.message}`);
  return fromPromptRow(data);
};

export const updateSavedPrompt = async (id, patch) => {
  const userId = await ensureAuth();
  const update = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) update.name = String(patch.name).trim();
  if (patch.content !== undefined) update.content = String(patch.content).trim();
  if (patch.category !== undefined) {
    update.category = PROMPT_CATEGORIES.includes(patch.category) ? patch.category : 'Consulta general';
  }

  const { data, error } = await supabase
    .from(PROMPTS_TABLE)
    .update(update)
    .eq('id', id)
    .eq('user_id', userId)
    .select('id, name, content, category, created_at, updated_at')
    .single();

  if (error) throw new Error(`No se pudo actualizar el prompt: ${error.message}`);
  return fromPromptRow(data);
};

export const deleteSavedPrompt = async (id) => {
  const userId = await ensureAuth();
  const { error } = await supabase
    .from(PROMPTS_TABLE)
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw new Error(`No se pudo eliminar el prompt: ${error.message}`);
  return true;
};

export const copyPromptToClipboard = async (id) => {
  const list = await listSavedPrompts();
  const found = list.find((item) => item.id === id);
  if (!found) return false;
  if (typeof navigator === 'undefined' || !navigator.clipboard) return false;
  try {
    await navigator.clipboard.writeText(found.content);
    return true;
  } catch {
    return false;
  }
};
