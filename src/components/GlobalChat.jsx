/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================================
// src/components/GlobalChat.jsx
// =============================================================================
// Chat IA standalone con arquitectura de Agente Inteligente:
// 1. Historial de sesiones retráctil a la izquierda (Estándar ChatGPT / Claude)
// 2. "Cerebro del Agente" retráctil a la derecha para documentos base / doctrina
// =============================================================================

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Edit3,
  FileText,
  Library,
  Loader2,
  MessageSquare,
  Mic,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
  Zap,
  ChevronDown,
  PanelLeftClose,
  PanelLeft,
  Brain,
  BookOpen,
  Upload,
  Eye,
  FileCode,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Clock,
  RotateCcw,
  Lock,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { getUserPlan, isModelAllowed, syncSubscriptionFromSupabase } from '../services/subscriptionStore';
import {
  consumePendingAiInput,
  getActiveAssistant,
  clearActiveAssistant,
} from '../services/aiBridge';
import { isGeminiConfigured, askBackend, abortActiveRequest, SYSTEM_PROMPT_LEGAL_PERU, cleanAssistantText } from '../services/geminiService';
import { isSimpleGreeting, searchLegalContext } from '../services/ragService';
import {
  loadGlobalChats,
  saveGlobalChat,
  clearGlobalChats,
  deleteGlobalChatMsg,
  deleteGlobalChatMessages,
  listGlobalChatSessions,
  createGlobalChatSession,
  updateGlobalChatSession,
  deleteGlobalChatSession,
} from '../services/chatHistoryStore';
import {
  listKnowledgeDocuments,
  addKnowledgeDocument,
  toggleKnowledgeDocument,
  deleteKnowledgeDocument,
  buildKnowledgeContext,
  fetchKnowledgeFromSupabase,
} from '../services/agentKnowledgeStore';
import { uploadDocumentToBackend } from '../services/documentBackendService';
import AiMessage from './AiMessage';
import ChatDraftEditor from './ChatDraftEditor';
import { loadChatPdf, saveChatPdf, removeChatPdf, parsePdfMessage, pdfMessageMarker } from '../services/chatPdfArtifacts';
import AssistantTemplatePicker from './AssistantTemplatePicker';
const OriginalPdfEditor = lazy(() => import('./OriginalPdfEditor'));
import CitationPanel from './CitationPanel';
import { collectCitations } from '../utils/citationParser';
import { friendlyError } from '../utils/errors';
import { safeUUID } from '../utils/uuid';
import { extractImageFromClipboard } from '../utils/clipboard';

const HISTORY_LIMIT = 8;
const ACCEPTED_TYPES = '.pdf,.docx,.doc,.txt,.md,.rtf,.jpg,.jpeg,.png,.webp';

const QUICK_ACTIONS = [
  {
    id: 'escribir',
    label: 'Escribir o editar',
    icon: Edit3,
    prompt: 'Ayúdame a redactar o mejorar el siguiente texto legal: ',
  },
  {
    id: 'buscar',
    label: 'Buscar algo',
    icon: Search,
    prompt: 'Busca jurisprudencia, normativa o doctrina peruana sobre: ',
  },
];

const formatFileSize = (bytes) => {
  if (!bytes) return '0 KB';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
};

const GlobalChat = ({ onBack, userId, userEmail }) => {
  const [activeAssistant, setActiveAssistant] = useState(() => getActiveAssistant());
  const [messages, setMessages] = useState([]);
  const [citationPanelOpen, setCitationPanelOpen] = useState(false);
  const allCitations = collectCitations(messages);
  const [input, setInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [error, setError] = useState('');
  const [hasInteracted, setHasInteracted] = useState(false);
  const [attachedFile, setAttachedFile] = useState(null);
  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const lastFileRef = useRef(null);
  const pdfConversationRef = useRef(null);

  // Paneles laterales retráctiles
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    return typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
  });
  const [isKnowledgeOpen, setIsKnowledgeOpen] = useState(false);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [selectedWritingTemplate, setSelectedWritingTemplate] = useState(null);

  // Gestión de sesiones (Opción A - Historial)
  const [sessions, setSessions] = useState([]);
  const [currentSessionId, setCurrentSessionId] = useState(null);

  // Documentos base / Cerebro del Agente (Opción 2)
  const [knowledgeDocs, setKnowledgeDocs] = useState([]);
  const [previewDoc, setPreviewDoc] = useState(null);

  const [selectedProvider, setSelectedProvider] = useState(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('lusti-ai-provider') : null;
    return ['groq', 'deepseek-flash', 'deepseek-pro'].includes(saved) ? saved : 'groq';
  });

  const getModelForProvider = (providerId) => {
    if (providerId === 'deepseek-flash') return 'deepseek-flash';
    if (providerId === 'deepseek-pro') return 'deepseek-v4-pro';
    return 'openai/gpt-oss-120b';
  };

  const handleProviderChange = (providerId) => {
    setSelectedProvider(providerId);
    if (typeof window !== 'undefined') {
      localStorage.setItem('lusti-ai-provider', providerId);
      localStorage.setItem('lusti-ai-model', getModelForProvider(providerId));
    }
  };

  // Inicialización de asistente y prompt pendiente
  useEffect(() => {
    const assistant = getActiveAssistant();
    if (assistant) setActiveAssistant(assistant);
    const pending = consumePendingAiInput();
    if (pending) {
      setInput(pending);
      setHasInteracted(true);
    }
    return () => abortActiveRequest();
  }, []);

  // Inicialización de sesiones y documentos del agente cuando cambia el asistente
  useEffect(() => {
    const assistantId = activeAssistant?.id || null;
    const sessList = listGlobalChatSessions(assistantId);
    setSessions(sessList);
    let savedSessId = null;
    try {
      savedSessId = localStorage.getItem(`lusti_active_session_${assistantId || 'general'}`);
    } catch {}
    const initialSession = sessList.find((s) => s.id === savedSessId) || sessList[0] || null;
    setCurrentSessionId(initialSession?.id || null);

    // Cargar documentos del agente y sincronizar desde Supabase Cloud
    const docs = listKnowledgeDocuments(assistantId);
    setKnowledgeDocs(docs);
    fetchKnowledgeFromSupabase(assistantId)
      .then((remoteDocs) => {
        if (Array.isArray(remoteDocs)) setKnowledgeDocs(remoteDocs);
      })
      .catch(() => { });
    syncSubscriptionFromSupabase().catch(() => { });
  }, [activeAssistant?.id]);

  // Carga mensajes cuando cambia la sesión activa o el asistente
  useEffect(() => {
    if (!currentSessionId) return;
    setSelectedWritingTemplate(null);
    setTemplatePickerOpen(false);
    let cancelled = false;
    (async () => {
      const { messages: stored, error: loadError } = await loadGlobalChats(
        activeAssistant?.id || null,
        currentSessionId
      );
      if (cancelled) return;
      if (loadError) {
        console.warn('Error al cargar historial de sesión:', loadError.message);
      }
      if (stored && stored.length) {
        const owner = userId || userEmail || 'local';
        const hydrated = await Promise.all(stored.map(async (message) => {
          const parsed = parsePdfMessage(message.content);
          if (!parsed.id) return message;
          const artifact = await loadChatPdf(owner, parsed.id).catch(() => null);
          return { ...message, content: parsed.content, pdfArtifactId: parsed.id,
            originalPdf: artifact?.file, editedPdf: artifact?.blob, editedPdfName: artifact?.name,
            pdfUnavailable: !artifact, pdfArtifact: artifact };
        }));
        if (cancelled) return;
        const latest = [...hydrated].reverse().find((message) => message.pdfArtifact);
        if (latest) {
          const artifact = latest.pdfArtifact;
          const scope = `${activeAssistant?.id || 'default'}:${currentSessionId}`;
          lastFileRef.current = { fileName: artifact.file.name, fileText: artifact.fileText,
            originalFile: artifact.file, scope };
          pdfConversationRef.current = { ...artifact.conversation, file: artifact.file, scope };
        }
        setMessages(hydrated);
        setHasInteracted(true);
      } else {
        setMessages([]);
        setHasInteracted(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeAssistant?.id, currentSessionId, userId, userEmail]);

  // Auto-scroll al final cuando cambian los mensajes
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ---------------------------------------------------------------------------
  // Acciones de Sesión (Historial)
  // ---------------------------------------------------------------------------
  const handleSelectSession = (sessionId) => {
    if (sessionId === currentSessionId) return;
    setCurrentSessionId(sessionId);
    try {
      localStorage.setItem(`lusti_active_session_${activeAssistant?.id || 'general'}`, sessionId);
    } catch {}
    setInput('');
    setError('');
  };

  const handleNewSession = () => {
    const assistantId = activeAssistant?.id || null;
    const newSess = createGlobalChatSession(assistantId, 'Nueva consulta');
    setSessions(listGlobalChatSessions(assistantId));
    setCurrentSessionId(newSess.id);
    try {
      localStorage.setItem(`lusti_active_session_${assistantId || 'general'}`, newSess.id);
    } catch {}
    setMessages([]);
    setHasInteracted(false);
    setInput('');
  };

  const handleRenameSession = (sessionId, newTitle) => {
    const assistantId = activeAssistant?.id || null;
    updateGlobalChatSession(assistantId, sessionId, { title: newTitle });
    setSessions(listGlobalChatSessions(assistantId));
  };

  const handleDeleteSession = async (sessionId) => {
    const assistantId = activeAssistant?.id || null;
    const remaining = await deleteGlobalChatSession(assistantId, sessionId);
    setSessions(remaining);
    if (currentSessionId === sessionId) {
      if (remaining.length > 0) {
        setCurrentSessionId(remaining[0].id);
      } else {
        handleNewSession();
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Acciones de Documentos Base (Cerebro del Agente)
  // ---------------------------------------------------------------------------
  const handleToggleDoc = async (docId) => {
    const assistantId = activeAssistant?.id || null;
    try {
      const updated = await toggleKnowledgeDocument(assistantId, docId);
      setKnowledgeDocs(updated);
    } catch (err) {
      setKnowledgeDocs(listKnowledgeDocuments(assistantId));
      toast.error(err?.message || 'No se pudo actualizar el documento.');
    }
  };

  const handleDeleteDoc = async (docId) => {
    if (!window.confirm('¿Eliminar este documento base del agente?')) return;
    const assistantId = activeAssistant?.id || null;
    try {
      const updated = await deleteKnowledgeDocument(assistantId, docId);
      setKnowledgeDocs(updated);
      toast.success('Documento eliminado de Supabase.');
    } catch (err) {
      setKnowledgeDocs(listKnowledgeDocuments(assistantId));
      toast.error(err?.message || 'No se pudo eliminar el documento.');
    }
  };

  const handleUploadKnowledge = async (file) => {
    if (!file) return;
    const loadingToast = toast.loading(`Procesando "${file.name}"...`);
    try {
      const response = await uploadDocumentToBackend(file, {
        onProgress: (message) => toast.loading(message, { id: loadingToast }),
      });
      const text = String(response?.extracted_text || '').trim();
      if (!text) {
        toast.dismiss(loadingToast);
        toast.error('No se pudo extraer texto del documento.');
        return;
      }
      const assistantId = activeAssistant?.id || null;
      await addKnowledgeDocument(assistantId, {
        name: file.name,
        size: file.size,
        type: file.type || 'application/pdf',
        extractedText: text,
      });
      setKnowledgeDocs(listKnowledgeDocuments(assistantId));
      toast.dismiss(loadingToast);
      toast.success(`"${file.name}" integrado al cerebro del agente.`);
    } catch (err) {
      toast.dismiss(loadingToast);
      toast.error('Error al procesar documento: ' + (err?.message || 'Error'));
    }
  };

  // ---------------------------------------------------------------------------
  // Envío de mensajes con inyección de doctrina del agente
  // ---------------------------------------------------------------------------
  const handleSend = async (event) => {
    event?.preventDefault();
    if (attachedFile?.status === 'uploading') {
      toast('Espera a que termine de procesarse el archivo adjunto.');
      return;
    }
    const fileContext = attachedFile && attachedFile.status === 'ready'
      ? { fileName: attachedFile.name, fileText: attachedFile.text, isImage: attachedFile.isImage, originalFile: attachedFile.originalFile }
      : null;
    const rawQuestion = input.trim();
    const writingTemplate = selectedWritingTemplate;
    const question = rawQuestion || (fileContext ? (fileContext.isImage ? 'Analiza esta imagen adjunta.' : 'Analiza este documento adjunto.') : '');
    if (!question || isThinking) return;

    setHasInteracted(true);
    setInput('');
    setSelectedWritingTemplate(null);
    setIsThinking(true);
    setError('');

    if (attachedFile?.previewUrl) {
      try { URL.revokeObjectURL(attachedFile.previewUrl); } catch {}
    }
    const attachmentScope = `${activeAssistant?.id || 'default'}:${currentSessionId || 'new'}`;
    if (fileContext) lastFileRef.current = { ...fileContext, scope: attachmentScope };
    const referenceFile = fileContext || (lastFileRef.current?.scope === attachmentScope ? lastFileRef.current : null);
    if (fileContext) pdfConversationRef.current = null;
    setAttachedFile(null);

    const history = messages
      .filter((m) => m.role === 'user' || m.role === 'ai')
      .filter((m) => !m.pending && m.content)
      .map((m) => ({ role: m.role === 'ai' ? 'assistant' : m.role, content: m.content }))
      .slice(-HISTORY_LIMIT);

    const pendingId = safeUUID();
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: fileContext ? `${question}\n\n📎 ${fileContext.fileName}` : question },
      { role: 'ai', content: '', pending: true, pendingId },
    ]);

    // Persistir mensaje del usuario
    saveGlobalChat(activeAssistant?.id || null, 'user', fileContext ? `${question}\n\n📎 ${fileContext.fileName}` : question, currentSessionId).catch((err) => {
      console.warn('No se pudo guardar el mensaje.', err?.message);
    });

    try {
      if (referenceFile?.originalFile) {
        const { requestsPdfEdit, editPdfByConversation } = await import('../services/pdfConversationEditing');
        const prior = pdfConversationRef.current;
        const sameDocument = prior?.scope === attachmentScope && prior.file === referenceFile.originalFile;
        if (requestsPdfEdit(question) || (sameDocument && prior.awaitingAnswer)) {
          const instructions = [...(sameDocument ? prior.instructions : []), question].slice(-8);
          const result = await editPdfByConversation(referenceFile.originalFile, instructions.join('\n'),
            sameDocument ? prior.edits : {}, askBackend,
            { provider: selectedProvider, model: getModelForProvider(selectedProvider) });
          pdfConversationRef.current = { scope: attachmentScope, file: referenceFile.originalFile,
            instructions, edits: result.edits, awaitingAnswer: result.status === 'clarify' };
          const text = result.message + (result.blob ? '\n\nEl PDF conserva las páginas originales. Revisa los cambios visuales antes de usarlo.' : '');
          const name = referenceFile.fileName.replace(/\.pdf$/i, '') + '_editado.pdf';
          let marker = '';
          const artifactId = safeUUID();
          try {
            await saveChatPdf(userId || userEmail || 'local', artifactId, {
              file: referenceFile.originalFile, fileText: referenceFile.fileText, blob: result.blob, name,
              conversation: { instructions, edits: result.edits, awaitingAnswer: result.status === 'clarify' },
            });
            marker = pdfMessageMarker(artifactId);
          } catch {
            toast.error('El PDF está disponible en este chat abierto, pero no se pudo conservar en este navegador.');
          }
          setMessages((prev) => prev.map((m) => m.pending && m.pendingId === pendingId
            ? { role: 'ai', content: text, originalPdf: referenceFile.originalFile,
                editedPdf: result.blob, editedPdfName: name, pdfArtifactId: marker ? artifactId : null }
            : m));
          saveGlobalChat(activeAssistant?.id || null, 'ai', text + marker, currentSessionId).catch(() => {});
          return;
        }
      }
      const baseSystemPrompt = activeAssistant?.systemPrompt || SYSTEM_PROMPT_LEGAL_PERU;

      // Inyección de doctrina / conocimiento base del agente
      const greeting = isSimpleGreeting(question) && !referenceFile;
      const { contextPrompt, sources: agentDocSources } = greeting
        ? { contextPrompt: '', sources: [] }
        : buildKnowledgeContext(activeAssistant?.id || null, question);
      const baseWithKnowledge = greeting
        ? `Eres ${activeAssistant?.name || 'LUSTI'}. Responde al saludo de forma natural y breve en español.`
        : contextPrompt ? `${baseSystemPrompt}\n\n${contextPrompt}` : baseSystemPrompt;
      const systemPrompt = writingTemplate
        ? `${baseWithKnowledge}\n\nPlantilla seleccionada: ${writingTemplate.title}. Usa esta estructura como guía. Sustituye los campos con datos confirmados del chat y marca los faltantes por confirmar. No inventes hechos ni citas.\n${writingTemplate.prompt}`
        : baseWithKnowledge;

      // Enriquecimiento con El Peruano si aplica
      const legalContext = await searchLegalContext(question);
      const enrichedPrompt = legalContext ? `${legalContext}\n\nPregunta del usuario:\n${question}` : question;

      const raw = await askBackend({
        prompt: enrichedPrompt,
        retrievalQuery: question,
        temperature: 0.15,
        maxOutputTokens: 3072,
        systemPrompt,
        history,
        fileName: referenceFile?.fileName || null,
        fileText: referenceFile?.fileText || null,
        provider: selectedProvider,
        model: getModelForProvider(selectedProvider),
      });

      const text = cleanAssistantText(raw);
      setMessages((prev) =>
        prev.map((m) =>
          m.pending && m.pendingId === pendingId
            ? { role: 'ai', content: text, agentSources: agentDocSources, originalPdf: referenceFile?.originalFile }
            : m
        )
      );

      saveGlobalChat(activeAssistant?.id || null, 'ai', text, currentSessionId).catch((err) => {
        console.warn('No se pudo guardar la respuesta.', err?.message);
      });

      // Refresca títulos de sesiones
      setSessions(listGlobalChatSessions(activeAssistant?.id || null));
    } catch (err) {
      if (err.message === 'USER_ABORT') return;
      const msg = friendlyError(err);
      setError(msg);
      setMessages((prev) =>
        prev.map((m) =>
          m.pending && m.pendingId === pendingId
            ? { role: 'ai', content: `Hubo un error: ${msg}` }
            : m
        )
      );
    } finally {
      setIsThinking(false);
    }
  };

  const handleAttachClick = () => {
    fileInputRef.current?.click();
  };

  const processAttachmentFile = async (file) => {
    if (!file) return;
    if (attachedFile?.previewUrl) {
      try { URL.revokeObjectURL(attachedFile.previewUrl); } catch {}
    }
    const isImage = Boolean(file.type?.startsWith('image/'));
    const previewUrl = isImage ? URL.createObjectURL(file) : null;

    setAttachedFile({ name: file.name, text: '', status: 'uploading', previewUrl, isImage });
    const toastId = toast.loading(`Procesando "${file.name}"...`);
    try {
      const response = await uploadDocumentToBackend(file, {
        onProgress: (message) => toast.loading(message, { id: toastId }),
      });
      const text = String(response?.extracted_text || '').trim();
      setAttachedFile({
        name: file.name,
        originalFile: file.type === 'application/pdf' || /\.pdf$/i.test(file.name) ? file : null,
        text,
        status: text ? 'ready' : 'empty',
        previewUrl,
        isImage,
      });
      toast.dismiss(toastId);
      if (text) {
        toast.success(`"${file.name}" procesado y listo para consultar.`);
      } else {
        toast.error('No se encontró texto en el documento.');
      }
    } catch (err) {
      toast.dismiss(toastId);
      toast.error('Error al procesar archivo: ' + (err?.message || 'Error'));
      setAttachedFile({ name: file.name, text: '', status: 'error', error: err?.message, previewUrl, isImage });
    }
  };

  const handleFileSelected = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    await processAttachmentFile(file);
  };

  const handlePaste = (event) => {
    const imageFile = extractImageFromClipboard(event);
    if (!imageFile) return;
    event.preventDefault();
    processAttachmentFile(imageFile);
  };

  const handleRemoveAttachment = () => {
    if (attachedFile?.previewUrl) {
      try { URL.revokeObjectURL(attachedFile.previewUrl); } catch {}
    }
    setAttachedFile(null);
  };

  const handleClear = async () => {
    if (!window.confirm('¿Borrar los mensajes de esta conversación?')) return;
    await clearGlobalChats(activeAssistant?.id || null, currentSessionId);
    await Promise.all(messages.filter((message) => message.pdfArtifactId)
      .map((message) => removeChatPdf(userId || userEmail || 'local', message.pdfArtifactId).catch(() => {})));
    pdfConversationRef.current = null;
    lastFileRef.current = null;
    setMessages([]);
    setHasInteracted(false);
  };

  const handleEditMessage = async (index, newText) => {
    if (!newText.trim() || isThinking) return;

    const pendingId = safeUUID();
    const msgsToDelete = messages.slice(index).map((m) => m.id).filter(Boolean);

    const originalMsg = messages[index];
    const hasAttachment = originalMsg?.content?.includes('\n\n📎 ');
    const fileName = hasAttachment ? originalMsg.content.split('\n\n📎 ')[1] : null;

    setMessages((prev) => [
      ...prev.slice(0, index),
      { role: 'user', content: hasAttachment ? `${newText}\n\n📎 ${fileName}` : newText },
      { role: 'ai', content: '', pending: true, pendingId },
    ]);
    setIsThinking(true);

    if (msgsToDelete.length) deleteGlobalChatMessages(msgsToDelete).catch(() => { });

    try {
      const baseSystemPrompt = activeAssistant?.systemPrompt || SYSTEM_PROMPT_LEGAL_PERU;
      const greeting = isSimpleGreeting(newText) && !hasAttachment;
      const { contextPrompt, sources: agentDocSources } = greeting
        ? { contextPrompt: '', sources: [] }
        : buildKnowledgeContext(activeAssistant?.id || null, newText);
      const systemPrompt = greeting
        ? `Eres ${activeAssistant?.name || 'LUSTI'}. Responde al saludo de forma natural y breve en español.`
        : contextPrompt ? `${baseSystemPrompt}\n\n${contextPrompt}` : baseSystemPrompt;

      const history = messages.slice(0, index).slice(-HISTORY_LIMIT);
      const legalContext = await searchLegalContext(newText);
      const enrichedPrompt = legalContext ? `${legalContext}\n\nPregunta del usuario:\n${newText}` : newText;
      const raw = await askBackend({
        prompt: enrichedPrompt,
        retrievalQuery: newText,
        temperature: 0.15,
        maxOutputTokens: 3072,
        systemPrompt,
        history,
        fileName: hasAttachment ? fileName : null,
        fileText: hasAttachment && lastFileRef.current?.fileName === fileName ? lastFileRef.current.fileText : null,
        provider: selectedProvider,
        model: getModelForProvider(selectedProvider),
      });
      const text = cleanAssistantText(raw);
      setMessages((prev) =>
        prev.map((m) =>
          m.pending && m.pendingId === pendingId
            ? { role: 'ai', content: text, agentSources: agentDocSources }
            : m
        )
      );
    } catch (err) {
      if (err.message === 'USER_ABORT') return;
      const msg = friendlyError(err);
      setMessages((prev) =>
        prev.map((m) =>
          m.pending && m.pendingId === pendingId
            ? { role: 'ai', content: `Hubo un error: ${msg}` }
            : m
        )
      );
    } finally {
      setIsThinking(false);
    }
  };

  const handleDeleteMessage = (index) => {
    const msg = messages[index];
    setMessages((prev) => prev.filter((_, i) => i !== index));
    if (msg?.pdfArtifactId) removeChatPdf(userId || userEmail || 'local', msg.pdfArtifactId).catch(() => {});
    if (msg?.id) deleteGlobalChatMsg(msg.id).catch(() => { });
  };

  const handleDeactivateAssistant = () => {
    clearActiveAssistant();
    setActiveAssistant(null);
  };

  const handleQuickAction = (action) => {
    setInput(action.prompt);
  };

  const showEmptyState = !hasInteracted && messages.length === 0;
  const activeKnowledgeCount = knowledgeDocs.filter((d) => d.active).length;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-brand-black text-brand-ivory overflow-hidden">
      {/* HEADER SUPERIOR */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-brand-dark px-2 py-2 z-30 sm:gap-3 sm:px-4 sm:py-3">
        <div className="flex min-w-0 items-center gap-1 sm:gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg p-2 text-brand-accent transition-colors hover:bg-white/[0.05] hover:text-brand-ivory"
            aria-label="Volver"
            title="Volver"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          {/* Toggle Sidebar Historial (Opción A) */}
          <button
            type="button"
            onClick={() => { setIsSidebarOpen((prev) => !prev); setIsKnowledgeOpen(false); }}
            className={`rounded-lg p-2 transition-colors ${isSidebarOpen
              ? 'bg-brand-gold/15 text-brand-gold'
              : 'text-brand-accent hover:bg-white/[0.05] hover:text-brand-ivory'
              }`}
            title={isSidebarOpen ? 'Ocultar historial' : 'Mostrar historial'}
            aria-label={isSidebarOpen ? 'Ocultar historial' : 'Mostrar historial'}
          >
            {isSidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
          </button>

          <div>
            <h1 className="flex items-center gap-2 text-base font-serif font-medium text-brand-ivory">
              <Bot className="h-4 w-4 text-brand-gold" />
              Asistentes IA
            </h1>
            <p className="hidden sm:block text-[11px] font-light text-brand-accent/70 truncate max-w-[260px]">
              {activeAssistant ? `Agente activo: ${activeAssistant.name}` : 'Conversación libre'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setTemplatePickerOpen(true)}
            title="Plantillas del asistente" aria-label="Plantillas del asistente"
            className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] px-2 py-1.5 text-xs text-brand-accent hover:text-brand-ivory sm:px-3">
            <FileText className="h-4 w-4" /><span className="hidden sm:inline">Plantillas</span>
          </button>
          {/* Botón Documentos base (Opción 2) */}
          <button
            type="button"
            onClick={() => { setIsKnowledgeOpen((prev) => !prev); if (window.innerWidth < 1280) setIsSidebarOpen(false); }}
            className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all shadow-sm ${isKnowledgeOpen
                ? 'border-brand-gold bg-brand-gold text-brand-black'
                : activeKnowledgeCount > 0
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                  : 'border-white/[0.08] bg-white/[0.02] text-brand-accent hover:border-white/[0.15] hover:text-brand-ivory'
              }`}
            title="Documentos base de consulta y doctrina del asistente"
          >
            <Brain className="h-4 w-4" />
            <span className="hidden sm:inline">Documentos base</span>
            {knowledgeDocs.length > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${isKnowledgeOpen ? 'bg-brand-black text-brand-gold' : 'bg-white/[0.1] text-brand-ivory'
                  }`}
              >
                {activeKnowledgeCount}
              </span>
            )}
          </button>

          {/* Badge de Asistente Activo (sin botón de quitar) */}
          {activeAssistant ? (
            <div className="flex items-center gap-2 rounded-full border border-brand-gold/30 bg-brand-gold/10 py-1 px-3">
              {activeAssistant.avatarUrl ? (
                <img
                  src={activeAssistant.avatarUrl}
                  alt={activeAssistant.name}
                  className="h-5 w-5 rounded-full object-cover border border-brand-gold/40"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : (
                <Bot className="h-3.5 w-3.5 text-brand-gold" />
              )}
              <span className="text-xs font-medium text-brand-gold truncate max-w-[85px] sm:max-w-[140px]">
                {activeAssistant.name}
              </span>
            </div>
          ) : null}

          {allCitations.length > 0 && (
            <button
              type="button"
              onClick={() => setCitationPanelOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 transition-colors hover:bg-amber-500/20"
              title="Ver todas las fuentes citadas"
            >
              <Library className="h-3.5 w-3.5" />
              Fuentes ({allCitations.length})
            </button>
          )}
        </div>
      </header>

      {/* CONTENEDOR PRINCIPAL MULTI-PANEL */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* PANEL IZQUIERDO: HISTORIAL RETRÁCTIL (OPCIÓN A) */}
        {isSidebarOpen && (
          <ChatHistorySidebar
            sessions={sessions}
            currentSessionId={currentSessionId}
            onSelectSession={handleSelectSession}
            onNewSession={handleNewSession}
            onRenameSession={handleRenameSession}
            onDeleteSession={handleDeleteSession}
            onClose={() => setIsSidebarOpen(false)}
            assistantName={activeAssistant?.name}
          />
        )}

        {/* ÁREA CENTRAL: CHAT Y CONVERSACIÓN */}
        <main className="flex flex-1 flex-col min-w-0 h-full relative bg-brand-black">
          {/* Banner de Doctrina Activa del Agente */}
          {activeKnowledgeCount > 0 && (
            <div className="flex shrink-0 items-center justify-between border-b border-emerald-500/15 bg-emerald-500/[0.04] px-4 py-1.5 text-xs text-emerald-400 z-10">
              <div className="flex items-center gap-2 truncate">
                <Brain className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate text-[11px] font-medium">
                  Documentos base activos ({activeKnowledgeCount}):{' '}
                  <span className="font-light text-emerald-300/80">
                    {knowledgeDocs
                      .filter((d) => d.active)
                      .map((d) => d.name)
                      .join(', ')}
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsKnowledgeOpen(true)}
                className="ml-2 shrink-0 text-[11px] underline hover:text-emerald-300 transition-colors"
              >
                Gestionar
              </button>
            </div>
          )}

          {showEmptyState ? (
            <EmptyState
              input={input}
              setInput={setInput}
              onSend={handleSend}
              isThinking={isThinking}
              onQuickAction={handleQuickAction}
              error={error}
              attachedFile={attachedFile}
              onAttachClick={handleAttachClick}
              onRemoveAttachment={handleRemoveAttachment}
              onFileSelected={handleFileSelected}
              onPaste={handlePaste}
              fileInputRef={fileInputRef}
              selectedProvider={selectedProvider}
              onSelectProvider={handleProviderChange}
              userId={userId}
              userEmail={userEmail}
            />
          ) : (
            <>
              <div className="flex-1 overflow-y-auto px-5 py-6 custom-scrollbar">
                <div className="mx-auto flex max-w-3xl flex-col gap-4">
                  {messages.map((message, index) => (
                    <MessageBubble
                      key={index}
                      role={message.role}
                      content={message.content}
                      pending={message.pending}
                      agentSources={message.agentSources}
                      originalPdf={message.originalPdf}
                      editedPdf={message.editedPdf}
                      editedPdfName={message.editedPdfName}
                      pdfUnavailable={message.pdfUnavailable}
                      assistant={activeAssistant}
                      provider={selectedProvider}
                      model={getModelForProvider(selectedProvider)}
                      onEdit={(newText) => handleEditMessage(index, newText)}
                      onDelete={() => handleDeleteMessage(index)}
                    />
                  ))}
                  <div ref={messagesEndRef} />
                </div>
              </div>
              <ChatFooter
                input={input}
                setInput={setInput}
                onSend={handleSend}
                onClear={handleClear}
                isThinking={isThinking}
                error={error}
                attachedFile={attachedFile}
                onAttachClick={handleAttachClick}
                onRemoveAttachment={handleRemoveAttachment}
                onFileSelected={handleFileSelected}
                onPaste={handlePaste}
                fileInputRef={fileInputRef}
                selectedProvider={selectedProvider}
                onSelectProvider={handleProviderChange}
                userId={userId}
                userEmail={userEmail}
              />
            </>
          )}
        </main>

        {/* PANEL DERECHO: CEREBRO DEL AGENTE / DOCUMENTOS BASE (OPCIÓN 2) */}
        {isKnowledgeOpen && (
          <AgentKnowledgeDrawer
            assistant={activeAssistant}
            documents={knowledgeDocs}
            onToggleDoc={handleToggleDoc}
            onDeleteDoc={handleDeleteDoc}
            onUploadDoc={handleUploadKnowledge}
            onPreviewDoc={(doc) => setPreviewDoc(doc)}
            onClose={() => setIsKnowledgeOpen(false)}
          />
        )}
      </div>

      {/* MODAL DE FUENTES */}
      <CitationPanel
        open={citationPanelOpen}
        onClose={() => setCitationPanelOpen(false)}
        citations={allCitations}
      />
      {templatePickerOpen && <AssistantTemplatePicker assistant={activeAssistant}
        onClose={() => setTemplatePickerOpen(false)}
        onSelect={(template) => {
          setSelectedWritingTemplate(template);
          setInput(`Prepara un borrador de ${template.title} con los datos disponibles. `);
          setTemplatePickerOpen(false);
        }} />}

      {/* MODAL DE VISTA PREVIA DE TEXTO DEL DOCUMENTO BASE */}
      {previewDoc && (
        <DocumentPreviewModal
          doc={previewDoc}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
};

// =============================================================================
// SUB-COMPONENTE: Barra Lateral de Historial (Opción A)
// =============================================================================
const ChatHistorySidebar = ({
  sessions,
  currentSessionId,
  onSelectSession,
  onNewSession,
  onRenameSession,
  onDeleteSession,
  onClose,
  assistantName,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');

  const filteredSessions = useMemo(() => {
    if (!searchTerm.trim()) return sessions;
    const term = searchTerm.toLowerCase();
    return sessions.filter((s) => s.title.toLowerCase().includes(term));
  }, [sessions, searchTerm]);

  // Agrupamiento cronológico
  const grouped = useMemo(() => {
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const lastWeek = new Date();
    lastWeek.setDate(lastWeek.getDate() - 7);

    const groups = {
      today: [],
      yesterday: [],
      lastWeek: [],
      older: [],
    };

    filteredSessions.forEach((sess) => {
      const date = new Date(sess.updatedAt || sess.createdAt || Date.now());
      if (date.toDateString() === today.toDateString()) {
        groups.today.push(sess);
      } else if (date.toDateString() === yesterday.toDateString()) {
        groups.yesterday.push(sess);
      } else if (date >= lastWeek) {
        groups.lastWeek.push(sess);
      } else {
        groups.older.push(sess);
      }
    });

    return [
      { label: 'Hoy', items: groups.today },
      { label: 'Ayer', items: groups.yesterday },
      { label: 'Últimos 7 días', items: groups.lastWeek },
      { label: 'Anteriores', items: groups.older },
    ].filter((g) => g.items.length > 0);
  }, [filteredSessions]);

  const handleStartRename = (sess, e) => {
    e.stopPropagation();
    setEditingId(sess.id);
    setEditTitle(sess.title);
  };

  const handleSaveRename = (sessionId) => {
    if (editTitle.trim()) {
      onRenameSession(sessionId, editTitle.trim());
    }
    setEditingId(null);
  };

  return (
    <aside className="absolute inset-y-0 left-0 w-[min(85vw,18rem)] xl:static border-r border-white/[0.08] bg-brand-dark flex flex-col h-full shrink-0 z-20 shadow-xl">
      {/* Cabecera del historial */}
      <div className="p-3 border-b border-white/[0.06] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accent/70">
            {assistantName ? `Historial: ${assistantName}` : 'Historial de chats'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-brand-accent hover:bg-white/[0.05] hover:text-brand-ivory lg:hidden"
            title="Ocultar historial"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Botón "+ Nueva consulta" */}
        <button
          type="button"
          onClick={onNewSession}
          className="w-full flex items-center justify-center gap-2 rounded-xl border border-brand-gold/30 bg-brand-gold/15 py-2 px-3 text-xs font-semibold text-brand-gold transition-all hover:bg-brand-gold/25 shadow-sm active:scale-[0.99]"
        >
          <Plus className="h-3.5 w-3.5" />
          Nueva consulta
        </button>

        {/* Buscador de sesiones */}
        {sessions.length > 3 && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-brand-accent/50" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar en historial..."
              className="w-full rounded-lg border border-white/[0.08] bg-white/[0.02] py-1.5 pl-8 pr-3 text-xs text-brand-ivory outline-none placeholder:text-brand-accent/40 focus:border-brand-gold/40"
            />
          </div>
        )}
      </div>

      {/* Lista de conversaciones */}
      <div className="flex-1 overflow-y-auto p-2 space-y-4 custom-scrollbar">
        {grouped.length === 0 ? (
          <div className="py-8 text-center text-xs text-brand-accent/50">
            No hay conversaciones previas.
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.label} className="space-y-1">
              <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-brand-accent/50">
                {group.label}
              </p>
              {group.items.map((sess) => {
                const isActive = sess.id === currentSessionId;
                const isEditing = editingId === sess.id;

                return (
                  <div
                    key={sess.id}
                    onClick={() => onSelectSession(sess.id)}
                    className={`group relative flex items-center justify-between rounded-xl px-2.5 py-2 text-xs cursor-pointer transition-all ${isActive
                      ? 'bg-brand-gold/15 text-brand-ivory font-medium border border-brand-gold/30 shadow-xs'
                      : 'text-brand-accent hover:bg-white/[0.04] hover:text-brand-ivory border border-transparent'
                      }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1 pr-1">
                      <MessageSquare className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-brand-gold' : 'text-brand-accent/60'}`} />
                      {isEditing ? (
                        <input
                          type="text"
                          value={editTitle}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setEditTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveRename(sess.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          onBlur={() => handleSaveRename(sess.id)}
                          className="w-full rounded border border-brand-gold/40 bg-brand-black px-1.5 py-0.5 text-xs text-brand-ivory outline-none"
                        />
                      ) : (
                        <span className="truncate">{sess.title || 'Consulta sin título'}</span>
                      )}
                    </div>

                    {/* Acciones en hover */}
                    {!isEditing && (
                      <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleStartRename(sess, e)}
                          className="p-1 rounded text-brand-accent hover:text-brand-ivory hover:bg-white/[0.08]"
                          title="Renombrar título"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`¿Eliminar la conversación "${sess.title}"?`)) {
                              onDeleteSession(sess.id);
                            }
                          }}
                          className="p-1 rounded text-brand-accent hover:text-red-400 hover:bg-red-500/10"
                          title="Eliminar chat"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* Pie del historial */}
      <div className="p-3 border-t border-white/[0.06] text-center">
        <span className="text-[11px] font-light text-brand-accent/60">
          {sessions.length} {sessions.length === 1 ? 'conversación guardada' : 'conversaciones guardadas'}
        </span>
      </div>
    </aside>
  );
};

// =============================================================================
// SUB-COMPONENTE: Drawer "Cerebro del Agente" (Opción 2)
// =============================================================================
const AgentKnowledgeDrawer = ({
  assistant,
  documents,
  onToggleDoc,
  onDeleteDoc,
  onUploadDoc,
  onPreviewDoc,
  onClose,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadDoc(file);
  };

  const activeCount = documents.filter((d) => d.active).length;

  return (
    <aside className="absolute inset-y-0 right-0 w-[min(92vw,24rem)] xl:static border-l border-white/[0.08] bg-brand-dark flex flex-col h-full shrink-0 z-20 shadow-2xl transition-all duration-300">
      {/* Header del drawer */}
      <div className="p-4 border-b border-white/[0.08] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
            <Brain className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-brand-ivory">Documentos base</h3>
            <p className="text-[10px] text-brand-accent/70">
              Base de conocimiento para {assistant?.name || 'Asistente General'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-brand-accent hover:bg-white/[0.06] hover:text-brand-ivory"
          title="Cerrar panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
        {/* Zona de carga de documentos base */}
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accent/70 block mb-2">
            Subir documento base (PDF, Word, TXT)
          </span>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer border-2 border-dashed rounded-xl p-4 text-center transition-all ${isDragging
              ? 'border-emerald-500 bg-emerald-500/10 scale-[1.01]'
              : 'border-white/[0.1] bg-white/[0.015] hover:border-emerald-500/40 hover:bg-white/[0.03]'
              }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.doc,.txt,.md"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) onUploadDoc(file);
              }}
            />
            <Upload className="mx-auto h-6 w-6 text-emerald-400 mb-1.5" />
            <p className="text-xs font-semibold text-brand-ivory">
              Arrastra o haz clic para subir
            </p>
            <p className="text-[10px] font-light text-brand-accent/60 mt-1">
              Contratos modelo, leyes, directivas o doctrina jurídica propia
            </p>
          </div>
        </div>

        {/* Lista de documentos del agente */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accent/70">
              Archivos en memoria ({documents.length})
            </span>
            <span className="text-[10px] font-semibold text-emerald-400">
              {activeCount} activos
            </span>
          </div>

          {documents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.08] bg-white/[0.01] p-6 text-center">
              <BookOpen className="mx-auto h-7 w-7 text-brand-accent/30 mb-2" />
              <p className="text-xs font-light text-brand-accent">
                Este agente aún no tiene documentos base de cabecera.
              </p>
              <p className="text-[10px] text-brand-accent/50 mt-1">
                Sube tus formatos o leyes clave para que responda fundamentándose en ellos.
              </p>
            </div>
          ) : (
            documents.map((doc) => {
              const isPdf = doc.name.toLowerCase().endsWith('.pdf');
              const isDocx = doc.name.toLowerCase().endsWith('.docx') || doc.name.toLowerCase().endsWith('.doc');

              return (
                <div
                  key={doc.id}
                  className={`flex flex-col gap-2 rounded-xl border p-3 transition-all ${doc.active
                    ? 'border-emerald-500/30 bg-emerald-500/[0.03]'
                    : 'border-white/[0.06] bg-white/[0.01] opacity-60'
                    }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${isPdf
                          ? 'bg-red-500/10 text-red-400'
                          : isDocx
                            ? 'bg-blue-500/10 text-blue-400'
                            : 'bg-emerald-500/10 text-emerald-400'
                          }`}
                      >
                        <FileText className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-brand-ivory" title={doc.name}>
                          {doc.name}
                        </p>
                        <p className="text-[10px] text-brand-accent/60">
                          {formatFileSize(doc.size)} · {doc.extractedText?.length || 0} caracteres
                        </p>
                      </div>
                    </div>

                    {/* Toggle de activación */}
                    <button
                      type="button"
                      onClick={() => onToggleDoc(doc.id)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${doc.active ? 'bg-emerald-500' : 'bg-zinc-700'
                        }`}
                      title={doc.active ? 'Desactivar de la memoria' : 'Activar en la memoria'}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${doc.active ? 'translate-x-4' : 'translate-x-0'
                          }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/[0.04] pt-2 text-[10px]">
                    <span className={doc.active ? 'text-emerald-400 font-medium' : 'text-brand-accent/50'}>
                      {doc.active ? '✓ Activo en doctrina' : 'Inactivo'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onPreviewDoc(doc)}
                        className="inline-flex items-center gap-1 text-brand-accent hover:text-brand-ivory transition-colors"
                        title="Ver texto extraído"
                      >
                        <Eye className="h-3 w-3" />
                        Ver texto
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDoc(doc.id)}
                        className="text-red-400/80 hover:text-red-300 transition-colors"
                        title="Eliminar archivo"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Pie explicativo */}
      <div className="p-3 border-t border-white/[0.08] bg-white/[0.01]">
        <div className="flex items-start gap-2">
          <Brain className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-[11px] font-light leading-relaxed text-brand-accent/80">
            Toda consulta a este asistente incorporará automáticamente estos documentos base para fundamentar y redactar según tus criterios.
          </p>
        </div>
      </div>
    </aside>
  );
};

// =============================================================================
// SUB-COMPONENTE: Modal de Previsualización de Texto del Documento Base
// =============================================================================
const DocumentPreviewModal = ({ doc, onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-black/80 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-brand-dark shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] p-4">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-brand-ivory truncate max-w-md">{doc.name}</h3>
          </div>
          <button onClick={onClose} className="rounded p-1 text-brand-accent hover:bg-white/[0.06]">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
          <pre className="whitespace-pre-wrap font-sans text-xs font-light leading-relaxed text-brand-accent/90">
            {doc.extractedText}
          </pre>
        </div>
        <div className="border-t border-white/[0.08] p-3 text-right">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/[0.05] px-4 py-1.5 text-xs font-semibold text-brand-ivory hover:bg-white/[0.1]"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// SUB-COMPONENTE: Selector de Modelos de IA
// =============================================================================
const ModelSelectorMenu = ({ selectedProvider, onSelectProvider, userId, userEmail }) => {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  const [userPlan, setUserPlan] = useState(() => getUserPlan(userId, userEmail));

  useEffect(() => {
    const handlePlanChange = () => setUserPlan(getUserPlan(userId, userEmail));
    handlePlanChange();
    window.addEventListener('lusti-plans-updated', handlePlanChange);
    window.addEventListener('lusti-user-plan-changed', handlePlanChange);
    return () => {
      window.removeEventListener('lusti-plans-updated', handlePlanChange);
      window.removeEventListener('lusti-user-plan-changed', handlePlanChange);
    };
  }, [userId, userEmail]);

  const models = [
    {
      id: 'groq',
      name: 'Gratis',
      desc: 'Respuestas rápidas para redacción y consultas ágiles',
    },
    {
      id: 'deepseek-flash',
      name: 'Pago medio',
      desc: 'Alta velocidad y precisión con ventana de 1M tokens',
    },
    {
      id: 'deepseek-pro',
      name: 'Pago avanzado',
      desc: 'Máxima capacidad de razonamiento legal y análisis complejo',
    },
  ];

  const current = models.find((m) => m.id === selectedProvider) || models[0];

  return (
    <div className="relative inline-flex items-center" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="group flex items-center gap-1.5 rounded-full border border-brand-gray bg-brand-dark px-3 py-1 text-xs font-medium text-brand-ivory shadow-sm transition-all hover:border-brand-accent/50 hover:bg-brand-gray/30 focus:outline-none"
        title="Cambiar modelo de IA"
      >
        <span className="text-xs font-medium text-brand-ivory">
          {current.name}
        </span>
        <ChevronDown className={`h-3 w-3 text-brand-accent transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute bottom-full right-0 mb-2.5 w-64 rounded-2xl border border-brand-gray bg-brand-dark p-2 shadow-2xl z-50">
          <div className="flex items-center justify-between px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase text-brand-accent border-b border-brand-gray/60 mb-1.5">
            <span>Modelo de IA</span>
            <span className="text-[9px] text-brand-gold">{userPlan?.name}</span>
          </div>
          <div className="space-y-1">
            {models.map((m) => {
              const isSelected = selectedProvider === m.id;
              const isAllowed = isModelAllowed(m.id, userPlan);

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (!isAllowed) {
                      toast.error(`"${m.name}" requiere un plan superior. No está incluido en tu ${userPlan?.name}.`);
                      return;
                    }
                    onSelectProvider(m.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between rounded-xl p-2.5 text-left transition-all ${isSelected
                      ? 'bg-brand-gray/50 border border-brand-gray text-brand-ivory font-medium shadow-sm'
                      : isAllowed
                        ? 'hover:bg-brand-gray/25 text-brand-accent hover:text-brand-ivory border border-transparent'
                        : 'opacity-50 text-brand-accent/50 hover:bg-white/[0.02] border border-transparent'
                    }`}
                >
                  <div className="flex-1 min-w-0 pr-2">
                    <p className={`text-xs flex items-center gap-1.5 ${isSelected ? 'font-semibold text-brand-ivory' : 'font-medium text-brand-ivory/90'}`}>
                      {m.name}
                      {!isAllowed && (
                        <Lock className="h-3 w-3 text-brand-accent/60" />
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] text-brand-accent/70 font-normal leading-snug">
                      {m.desc}
                    </p>
                  </div>
                  {isSelected && (
                    <Check className="h-4 w-4 text-brand-gold shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

// =============================================================================
// SUB-COMPONENTE: Empty State
// =============================================================================
const EmptyState = ({
  input,
  setInput,
  onSend,
  isThinking,
  onQuickAction,
  error,
  attachedFile,
  onAttachClick,
  onRemoveAttachment,
  onFileSelected,
  onPaste,
  fileInputRef,
  selectedProvider,
  onSelectProvider,
  userId,
  userEmail,
}) => {
  const textareaRef = useRef(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-5 pb-10">
      <div className="w-full max-w-2xl space-y-8 text-center">
        <h2 className="font-serif text-4xl font-light tracking-tight text-brand-ivory md:text-5xl">
          {input.trim() ? 'Listo para enviar' : '¿En qué estás trabajando?'}
        </h2>

        <form
          onSubmit={onSend}
          className="rounded-2xl border border-white/[0.08] bg-brand-dark/80 px-4 py-3 shadow-xl backdrop-blur-sm"
        >
          <AttachmentChip
            attachedFile={attachedFile}
            onRemove={onRemoveAttachment}
          />
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onPaste={onPaste}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                onSend();
              }
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                event.preventDefault();
                onSend();
              }
            }}
            placeholder="Pregunta lo que quieras"
            rows={1}
            className="w-full resize-none bg-transparent px-1 py-2 text-base text-brand-ivory outline-none placeholder:text-brand-accent/40"
          />
          <div className="mt-2 flex items-center justify-between">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES}
              onChange={onFileSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={onAttachClick}
              className="rounded-lg p-2 text-brand-accent transition-colors hover:bg-white/[0.05] hover:text-brand-ivory"
              aria-label="Adjuntar archivo para esta pregunta"
              title="Adjuntar archivo puntual para esta consulta"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2">
              <ModelSelectorMenu
                selectedProvider={selectedProvider}
                onSelectProvider={onSelectProvider}
                userId={userId}
                userEmail={userEmail}
              />
              <button
                type="submit"
                disabled={(!input.trim() && attachedFile?.status !== 'ready') || isThinking || attachedFile?.status === 'uploading'}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gold text-brand-black transition-colors hover:bg-white disabled:opacity-40"
                aria-label="Enviar pregunta"
              >
                {isThinking ? (
                  <Loader2 className="h-4 w-4 animate-spin text-brand-black" />
                ) : (
                  <Send className="h-4 w-4 text-brand-black" />
                )}
              </button>
            </div>
          </div>
        </form>

        {error && <p className="text-sm text-red-400">{error}</p>}

        <div className="flex flex-wrap items-center justify-center gap-3">
          {QUICK_ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => onQuickAction(action)}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.02] px-4 py-2 text-xs font-light text-brand-accent transition-colors hover:border-brand-gold/40 hover:bg-white/[0.04] hover:text-brand-ivory"
              >
                <Icon className="h-3.5 w-3.5" />
                {action.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// SUB-COMPONENTE: Chat Footer
// =============================================================================
const ChatFooter = ({
  input,
  setInput,
  onSend,
  onClear,
  isThinking,
  error,
  attachedFile,
  onAttachClick,
  onRemoveAttachment,
  onFileSelected,
  onPaste,
  fileInputRef,
  selectedProvider,
  onSelectProvider,
  userId,
  userEmail,
}) => {
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef(null);

  const startListening = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Tu navegador no soporta dictado por voz.');
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'es-PE';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  return (
    <div className="border-t border-white/[0.05] bg-brand-dark/80 px-5 py-4 backdrop-blur-sm">
      <div className="mx-auto max-w-3xl space-y-2">
        <form
          onSubmit={onSend}
          className="rounded-2xl border border-white/[0.08] bg-brand-dark px-4 py-3 shadow-lg"
        >
          <AttachmentChip
            attachedFile={attachedFile}
            onRemove={onRemoveAttachment}
          />
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onPaste={onPaste}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                onSend();
              }
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                event.preventDefault();
                onSend();
              }
            }}
            placeholder="Pregunta lo que quieras"
            rows={1}
            className="w-full resize-none bg-transparent px-1 py-1 text-sm text-brand-ivory outline-none placeholder:text-brand-accent/40"
          />
          <div className="mt-2 flex items-center justify-between">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES}
              onChange={onFileSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={onAttachClick}
              className="rounded-lg p-2 text-brand-accent transition-colors hover:bg-white/[0.05] hover:text-brand-ivory"
              aria-label="Adjuntar archivo puntual"
              title="Adjuntar archivo puntual para esta consulta"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2">
              <ModelSelectorMenu
                selectedProvider={selectedProvider}
                onSelectProvider={onSelectProvider}
                userId={userId}
                userEmail={userEmail}
              />
              <button
                type="button"
                onClick={startListening}
                className={`rounded-lg p-2 transition-colors ${isListening
                  ? 'bg-red-500/20 text-red-400 animate-pulse'
                  : 'text-brand-accent hover:bg-white/[0.05] hover:text-brand-ivory'
                  }`}
                aria-label="Dictar por voz"
                title="Dictar por voz"
              >
                <Mic className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onClear}
                className="rounded-lg p-2 text-brand-accent transition-colors hover:bg-white/[0.05] hover:text-red-400"
                aria-label="Limpiar conversacion"
                title="Limpiar conversación actual"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                type="submit"
                disabled={(!input.trim() && attachedFile?.status !== 'ready') || isThinking || attachedFile?.status === 'uploading'}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gold text-brand-black transition-colors hover:bg-white disabled:opacity-40"
                aria-label="Enviar pregunta"
              >
                {isThinking ? (
                  <Loader2 className="h-4 w-4 animate-spin text-brand-black" />
                ) : (
                  <Send className="h-4 w-4 text-brand-black" />
                )}
              </button>
            </div>
          </div>
        </form>
        {error && <p className="text-center text-xs text-red-400">{error}</p>}
      </div>
    </div>
  );
};

// =============================================================================
// SUB-COMPONENTE: Attachment Chip
// =============================================================================
const AttachmentChip = ({ attachedFile, onRemove }) => {
  const [pdfOpen, setPdfOpen] = useState(false);
  if (!attachedFile) return null;
  return (
    <div className="mb-2 flex items-center gap-2.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs text-brand-ivory">
      {attachedFile.previewUrl ? (
        <img
          src={attachedFile.previewUrl}
          alt={attachedFile.name}
          className="h-9 w-9 rounded-md object-cover border border-white/[0.12] shrink-0"
        />
      ) : (
        <FileText className="h-3.5 w-3.5 text-brand-gold shrink-0" />
      )}
      <span className="truncate max-w-[200px]">{attachedFile.name}</span>
      {attachedFile.originalFile && <button type="button" onClick={() => setPdfOpen(true)}
        className="shrink-0 rounded border border-brand-gray px-2 py-1 text-brand-gold">Editar PDF</button>}
      {pdfOpen && attachedFile.originalFile && <Suspense fallback={<span>Cargando…</span>}>
        <OriginalPdfEditor file={attachedFile.originalFile} onClose={() => setPdfOpen(false)} />
      </Suspense>}
      {attachedFile.status === 'uploading' && (
        <span className="text-[10px] text-brand-accent animate-pulse">leyendo...</span>
      )}
      {attachedFile.status === 'ready' && (
        <span className="text-[10px] text-emerald-400">listo</span>
      )}
      {attachedFile.status === 'empty' && (
        <span className="text-[10px] text-amber-400">sin texto extraible</span>
      )}
      {attachedFile.status === 'error' && (
        <span className="text-[10px] text-red-400">error</span>
      )}
      <button
        type="button"
        onClick={onRemove}
        className="ml-auto rounded p-0.5 text-brand-accent hover:text-brand-ivory"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
};

// =============================================================================
// SUB-COMPONENTE: Message Bubble
// =============================================================================
const MessageBubble = ({ role, content, pending, agentSources, assistant, provider, model, originalPdf, editedPdf, editedPdfName, pdfUnavailable, onEdit, onDelete }) => {
  const isUser = role === 'user';
  const [draftOpen, setDraftOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [draftText, setDraftText] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(content);
  const editRef = useRef(null);

  useEffect(() => {
    if (isEditing) editRef.current?.focus();
  }, [isEditing]);

  const handleSaveEdit = () => {
    if (!editText.trim() || editText === content) {
      setIsEditing(false);
      setEditText(content);
      return;
    }
    setIsEditing(false);
    onEdit(editText);
  };

  return (
    <div className={`group flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className="relative max-w-[85%]">
        {/* Botones de acción en hover */}
        <div className={`absolute ${isUser ? '-left-10' : '-right-10'} top-2 hidden gap-1 group-hover:flex`}>
          {isUser && !pending && (
            <button
              type="button"
              onClick={() => {
                setEditText(content);
                setIsEditing(true);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-dark/80 text-slate-500 hover:bg-brand-dark hover:text-brand-ivory transition-colors"
              title="Editar mensaje"
            >
              <Pencil className="h-3 w-3" />
            </button>
          )}
          {!pending && (
            <button
              type="button"
              onClick={onDelete}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-dark/80 text-slate-500 hover:bg-red-500/20 hover:text-red-400 transition-colors"
              title="Borrar mensaje"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>

        <div
          className={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${isUser
            ? 'rounded-br-sm border border-white/[0.05] bg-brand-dark text-brand-ivory'
            : 'rounded-bl-sm border border-white/[0.05] bg-brand-dark text-brand-ivory'
            }`}
        >
          {!isUser && (
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-brand-gold">
                {assistant?.avatarUrl ? (
                  <img
                    src={assistant.avatarUrl}
                    alt={assistant.name}
                    className="h-4 w-4 rounded-full object-cover border border-brand-gold/40 shrink-0"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <img src="/logo.jpg" alt="LUSTI" className="h-3.5 w-3.5 rounded object-contain bg-white p-0.5 shadow-2xs" />
                )}
                <span>{assistant?.name || 'LUSTI'}</span>
              </div>
              {agentSources && agentSources.length > 0 && (
                <div className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400 border border-emerald-500/20">
                  <Brain className="h-3 w-3 shrink-0" />
                  <span className="truncate max-w-[180px]">
                    Doc. base: {agentSources.join(', ')}
                  </span>
                </div>
              )}
            </div>
          )}
          {isEditing ? (
            <div className="flex flex-col gap-2">
              <textarea
                ref={editRef}
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveEdit();
                  }
                  if (e.key === 'Escape') {
                    setIsEditing(false);
                    setEditText(content);
                  }
                }}
                className="w-full resize-none bg-transparent text-sm text-brand-ivory outline-none"
                rows={2}
              />
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setEditText(content);
                  }}
                  className="px-3 py-1 text-[11px] text-slate-400 hover:text-brand-ivory transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="flex items-center gap-1 rounded-lg bg-brand-gold/20 px-3 py-1 text-[11px] font-medium text-brand-gold hover:bg-brand-gold/30 transition-colors"
                >
                  <Check className="h-3 w-3" />
                  Guardar
                </button>
              </div>
            </div>
          ) : !isUser && pending ? (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: '0ms' }} />
                <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: '150ms' }} />
                <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: '300ms' }} />
              </div>
              <span className="text-[11px] font-light text-slate-500">
                {assistant?.name ? `${assistant.name} está respondiendo...` : 'Pensando con doctrina jurídica...'}
              </span>
            </div>
          ) : !isUser ? (
            <>
              <AiMessage content={content} author="ai" />
              {pdfUnavailable && <p className="mt-2 text-xs text-brand-accent">Este archivo no está disponible en este navegador. Vuelve a subir el PDF para editarlo.</p>}
              {editedPdf && <button type="button" onClick={() => {
                const url = URL.createObjectURL(editedPdf);
                const link = document.createElement('a');
                link.href = url;
                link.download = editedPdfName || 'PDF_editado.pdf';
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }} className="mt-3 mr-2 inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
                <FileText className="h-4 w-4" /> Descargar {editedPdfName || 'PDF editado'}
              </button>}
              {originalPdf && <button type="button" onClick={() => setPdfOpen(true)}
                className="mt-3 mr-2 inline-flex items-center gap-1.5 rounded-lg border border-brand-gold/40 px-2.5 py-1.5 text-xs text-brand-gold">
                <FileText className="h-3.5 w-3.5" /> Editar PDF original
              </button>}
              {pdfOpen && <Suspense fallback={<span>Cargando editor PDF…</span>}>
                <OriginalPdfEditor file={originalPdf} provider={provider} model={model} onClose={() => setPdfOpen(false)} />
              </Suspense>}
              {content && (
                <button type="button" onClick={() => setDraftOpen(true)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-brand-gray px-2.5 py-1.5 text-xs text-brand-accent hover:text-brand-ivory">
                  <Pencil className="h-3.5 w-3.5" /> Editar y descargar
                </button>
              )}
              {draftOpen && <ChatDraftEditor initialText={draftText ?? content} onChange={setDraftText}
                provider={provider} model={model} onClose={() => setDraftOpen(false)} />}
            </>
          ) : (
            <p className="whitespace-pre-wrap font-light">{content}</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default GlobalChat;
