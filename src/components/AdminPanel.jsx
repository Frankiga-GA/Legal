// =============================================================================
// src/components/AdminPanel.jsx
// =============================================================================
// Panel de Control para Super Administradores de Lusti
// Permite crear y editar planes de suscripción, módulos habilitados, agentes
// base del sistema y asignación de usuarios.
// =============================================================================

import { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Package,
  Bot,
  Users,
  Plus,
  Edit3,
  Trash2,
  Check,
  X,
  Sparkles,
  Layers,
  Scale,
  Brain,
  Cpu,
  RefreshCw,
  Eye,
  Sliders,
  DollarSign,
  AlertCircle,
  FolderLock,
  Upload,
  FileText,
  FileCheck,
  BookOpen,
  Image as ImageIcon,
  Building2,
  Search,
  Ban,
  CheckCircle2,
  UserPlus,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { uploadAssistantAvatar } from '../services/personalizationStore';
import { uploadDocumentToBackend } from '../services/documentBackendService';
import {
  fetchAdminClientsOverview,
  saveFirmBySuperAdmin,
  toggleUserSuspension,
} from '../services/orgService';
import {
  listKnowledgeDocuments,
  addKnowledgeDocument,
  deleteKnowledgeDocument,
  toggleKnowledgeDocument,
  fetchKnowledgeFromSupabase,
} from '../services/agentKnowledgeStore';
import {
  SYSTEM_MODULES,
  SYSTEM_AI_MODELS,
  loadPlans,
  savePlan,
  deletePlan,
  resetDefaultPlans,
  loadBaseAgents,
  saveBaseAgent,
  toggleBaseAgentActive,
  deleteBaseAgent,
  assignPlanToUser,
  setSimulatorPlanOverride,
  getSimulatorPlanOverride,
  syncSubscriptionFromSupabase,
} from '../services/subscriptionStore';

const SPECIALTY_OPTIONS = [
  'Civil',
  'Penal',
  'Laboral',
  'Familia',
  'Constitucional',
  'Administrativo',
  'Tributario',
  'Comercial',
  'General',
];

export default function AdminPanel({ userEmail }) {
  const [activeTab, setActiveTab] = useState('plans'); // 'plans' | 'agents' | 'users'
  const [plans, setPlans] = useState(loadPlans);
  const [baseAgents, setBaseAgents] = useState(loadBaseAgents);
  const [simulatorPlan, setSimulatorPlan] = useState(getSimulatorPlanOverride);

  // Estados de edición de Planes
  const [editingPlan, setEditingPlan] = useState(null);
  const [planForm, setPlanForm] = useState(null);

  // Estados de edición de Agentes
  const [editingAgent, setEditingAgent] = useState(null);
  const [agentForm, setAgentForm] = useState(null);
  const [agentDocs, setAgentDocs] = useState([]);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);

  // Estados de asignación de usuarios
  const [assignEmail, setAssignEmail] = useState('');
  const [assignPlanId, setAssignPlanId] = useState('profesional');
  const [assignedUsers, setAssignedUsers] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('lusti_user_plans_v1') || '{}');
    } catch {
      return {};
    }
  });

  // Estados de Clientes y Estudios (Directorio LUSTI)
  const [clientsOverview, setClientsOverview] = useState(null);
  const [loadingClients, setLoadingClients] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [clientRoleFilter, setClientRoleFilter] = useState('all');
  const [editingFirm, setEditingFirm] = useState(null);
  const [firmForm, setFirmForm] = useState(null);

  const loadClientsData = async () => {
    setLoadingClients(true);
    try {
      const data = await fetchAdminClientsOverview();
      setClientsOverview(data);
    } catch (err) {
      toast.error(err?.message || 'Error cargando directorio de clientes.');
    } finally {
      setLoadingClients(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'clients' || activeTab === 'users') {
      loadClientsData();
    }
  }, [activeTab]);

  const handleOpenFirmModal = (firm = null) => {
    if (firm) {
      setEditingFirm(firm);
      setFirmForm({
        id: firm.id,
        name: firm.name || '',
        ruc: firm.ruc || '',
        ownerEmail: firm.ownerEmail || '',
        ownerName: firm.ownerName || '',
        ownerPassword: '',
        planId: firm.planId || 'estudio',
        customMaxMembers: firm.customMaxMembers ?? '',
        active: firm.active !== false,
      });
    } else {
      setEditingFirm({ isNew: true });
      setFirmForm({
        name: '',
        ruc: '',
        ownerEmail: '',
        ownerName: '',
        ownerPassword: '',
        planId: 'estudio',
        customMaxMembers: '',
        active: true,
      });
    }
  };

  const handleSaveFirm = async (e) => {
    e.preventDefault();
    if (!firmForm.name?.trim() || !firmForm.ownerEmail?.trim()) {
      toast.error('Nombre del estudio y correo del administrador son obligatorios.');
      return;
    }
    const toastId = toast.loading('Guardando estudio jurídico en Supabase...');
    try {
      const res = await saveFirmBySuperAdmin({
        ...firmForm,
        customMaxMembers: firmForm.customMaxMembers === '' ? null : Number(firmForm.customMaxMembers),
      });
      toast.dismiss(toastId);
      toast.success(
        res?.createdAccount
          ? `Estudio "${firmForm.name}" y cuenta principal creados correctamente.`
          : `Estudio "${firmForm.name}" guardado en Supabase.`
      );
      setEditingFirm(null);
      setFirmForm(null);
      await loadClientsData();
      syncSubscriptionFromSupabase().catch(() => {});
    } catch (err) {
      toast.dismiss(toastId);
      toast.error(err?.message || 'Error al guardar estudio');
    }
  };

  const handleToggleSuspend = async (client) => {
    const nextSuspended = !client.suspended;
    const toastId = toast.loading(nextSuspended ? 'Suspendiendo cuenta...' : 'Reactivando cuenta...');
    try {
      await toggleUserSuspension(client.email, nextSuspended);
      toast.dismiss(toastId);
      toast.success(nextSuspended ? `Cuenta ${client.email} suspendida` : `Cuenta ${client.email} reactivada`);
      await loadClientsData();
    } catch (err) {
      toast.dismiss(toastId);
      toast.error(err?.message || 'Error al actualizar estado');
    }
  };

  const reloadData = () => {
    setPlans(loadPlans());
    setBaseAgents(loadBaseAgents());
    setSimulatorPlan(getSimulatorPlanOverride());
    try {
      setAssignedUsers(JSON.parse(localStorage.getItem('lusti_user_plans_v1') || '{}'));
    } catch {}
  };

  useEffect(() => {
    syncSubscriptionFromSupabase();
    window.addEventListener('lusti-plans-updated', reloadData);
    window.addEventListener('lusti-base-agents-updated', reloadData);
    window.addEventListener('lusti-user-plan-changed', reloadData);
    return () => {
      window.removeEventListener('lusti-plans-updated', reloadData);
      window.removeEventListener('lusti-base-agents-updated', reloadData);
      window.removeEventListener('lusti-user-plan-changed', reloadData);
    };
  }, []);

  // Handlers de Plan
  const handleOpenPlanModal = (plan = null) => {
    if (plan) {
      setEditingPlan(plan);
      setPlanForm({ ...plan });
    } else {
      setEditingPlan({ isNew: true });
      setPlanForm({
        id: `plan_${Date.now()}`,
        name: 'Nuevo Plan',
        badge: 'Nuevo',
        description: 'Descripción del nuevo plan...',
        priceMonthly: 50,
        maxCases: 20,
        maxMembers: 5,
        modules: ['dashboard', 'library', 'ai-chat', 'elperuano'],
        allowedAgents: ['civis', 'penalis', 'laboris'],
        allowedModels: ['groq', 'bluesminds'],
        active: true,
      });
    }
  };

  const handleSavePlan = async () => {
    if (!planForm.name?.trim()) {
      toast.error('El nombre del plan es obligatorio');
      return;
    }
    const toastId = toast.loading('Guardando y sincronizando plan en Supabase Cloud...');
    try {
      await savePlan(planForm);
      toast.dismiss(toastId);
      toast.success(`Plan "${planForm.name}" guardado y sincronizado en Supabase`);
      setEditingPlan(null);
      setPlanForm(null);
      reloadData();
    } catch (err) {
      toast.dismiss(toastId);
      toast.error('Error al guardar plan: ' + (err?.message || 'Error'));
    }
  };

  const handleDeletePlan = async (planId) => {
    try {
      await deletePlan(planId);
      toast.success('Plan eliminado y sincronizado en Supabase');
      reloadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Handlers de Agente
  const handleOpenAgentModal = (agent = null) => {
    if (agent) {
      setEditingAgent(agent);
      setAgentForm({ ...agent });
      setAgentDocs(listKnowledgeDocuments(agent.id));
      // Sincronizar documentos actualizados desde Supabase Cloud
      fetchKnowledgeFromSupabase(agent.id).then((docs) => {
        if (Array.isArray(docs)) setAgentDocs(docs);
      }).catch(() => {});
    } else {
      const newId = `agente_${Date.now()}`;
      setEditingAgent({ isNew: true });
      setAgentForm({
        id: newId,
        name: '',
        specialty: 'General',
        badge: 'Especialista',
        description: '',
        systemPrompt: '',
        avatarUrl: '',
        active: true,
      });
      setAgentDocs([]);
    }
    setShowUrlInput(false);
  };

  const handleAvatarFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Selecciona una imagen válida (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('La imagen no debe superar los 5MB.');
      return;
    }
    setIsUploadingAvatar(true);
    const toastId = toast.loading('Subiendo imagen a Supabase Storage...');
    try {
      const url = await uploadAssistantAvatar(file);
      setAgentForm((prev) => ({ ...prev, avatarUrl: url }));
      toast.dismiss(toastId);
      toast.success('Imagen del agente guardada en Supabase Storage.');
    } catch (err) {
      toast.dismiss(toastId);
      toast.error('Error al procesar la imagen: ' + (err?.message || 'Error'));
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleDocUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      toast.error('El documento no debe superar los 25MB.');
      return;
    }
    setIsUploadingDoc(true);
    const toastId = toast.loading(`Extrayendo texto y guardando "${file.name}" en Supabase...`);
    try {
      let extractedText = '';
      try {
        const res = await uploadDocumentToBackend(file);
        extractedText = res?.extracted_text || '';
      } catch (backendErr) {
        if (file.name.endsWith('.txt') || file.name.endsWith('.md')) {
          extractedText = await file.text();
        } else {
          throw backendErr;
        }
      }

      if (!extractedText.trim()) {
        toast.dismiss(toastId);
        toast.error('No se pudo extraer texto del documento.');
        return;
      }

      await addKnowledgeDocument(agentForm.id, {
        name: file.name,
        size: file.size,
        type: file.type || 'application/pdf',
        extractedText,
      });

      setAgentDocs(listKnowledgeDocuments(agentForm.id));
      toast.dismiss(toastId);
      toast.success(`Documento "${file.name}" guardado y sincronizado en Supabase Cloud.`);
    } catch (err) {
      toast.dismiss(toastId);
      toast.error('Error al subir documento: ' + (err?.message || 'Error'));
    } finally {
      setIsUploadingDoc(false);
      e.target.value = '';
    }
  };

  const handleDeleteDoc = async (docId) => {
    await deleteKnowledgeDocument(agentForm.id, docId);
    setAgentDocs(listKnowledgeDocuments(agentForm.id));
    toast.success('Documento eliminado de Supabase.');
  };

  const handleToggleDoc = async (docId) => {
    await toggleKnowledgeDocument(agentForm.id, docId);
    setAgentDocs(listKnowledgeDocuments(agentForm.id));
  };

  const handleSaveAgent = async () => {
    if (!agentForm.name?.trim()) {
      toast.error('El nombre del agente es obligatorio');
      return;
    }
    const toastId = toast.loading('Guardando agente en Supabase Cloud...');
    try {
      await saveBaseAgent(agentForm);
      toast.dismiss(toastId);
      toast.success(`Agente base "${agentForm.name}" guardado y sincronizado en Supabase Cloud`);
      setEditingAgent(null);
      setAgentForm(null);
      reloadData();
    } catch (err) {
      toast.dismiss(toastId);
      toast.error('Error al guardar: ' + (err?.message || 'Error'));
    }
  };

  const handleDeleteAgent = async (agentId) => {
    try {
      await deleteBaseAgent(agentId);
      toast.success('Agente base eliminado de Supabase');
      reloadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleToggleAgent = async (agentId) => {
    try {
      await toggleBaseAgentActive(agentId);
      reloadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Asignar Plan a Usuario
  const handleAssignUser = async (e) => {
    e.preventDefault();
    if (!assignEmail.trim()) {
      toast.error('Ingresa un correo electrónico');
      return;
    }
    const toastId = toast.loading('Asignando plan en Supabase Cloud...');
    try {
      await assignPlanToUser(assignEmail.trim(), assignPlanId);
      toast.dismiss(toastId);
      toast.success(`Plan asignado a ${assignEmail} y sincronizado en Supabase`);
      setAssignEmail('');
      setAssignedUsers(JSON.parse(localStorage.getItem('lusti_user_plans_v1') || '{}'));
    } catch (err) {
      toast.dismiss(toastId);
      toast.error('Error al asignar plan: ' + err.message);
    }
  };

  // Simulador de plan
  const handleSimulatorChange = (planId) => {
    setSimulatorPlanOverride(planId || null);
    setSimulatorPlan(planId || null);
    if (planId) {
      toast(`Simulando vista con ${plans.find((p) => p.id === planId)?.name || planId}`, { icon: '🧪' });
    } else {
      toast.success('Restaurado a modo Super Administrador completo');
    }
  };

  return (
    <div className="min-h-full bg-brand-black text-brand-ivory p-6 md:p-10 space-y-8 animate-fade-in">
      {/* Header Superior */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-gold/15 text-brand-gold border border-brand-gold/30 shadow-sm">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-serif text-2xl font-bold text-brand-ivory">Panel Super Administrador</h1>
                <span className="rounded-full bg-brand-gold/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-gold border border-brand-gold/40">
                  Lusti Master
                </span>
              </div>
              <p className="text-xs text-brand-accent mt-0.5">
                Control central de planes de suscripción, módulos autorizados, catálogo de agentes IA y permisos.
              </p>
            </div>
          </div>
        </div>

        {/* Simulador de Plan para Testing */}
        <div className="flex items-center gap-2.5 bg-brand-dark border border-white/[0.08] rounded-2xl p-2 px-3 shadow-inner">
          <Eye className="h-4 w-4 text-brand-gold shrink-0" />
          <div className="text-left">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-brand-accent/70">
              Simulador de Rol
            </span>
            <select
              value={simulatorPlan || ''}
              onChange={(e) => handleSimulatorChange(e.target.value)}
              className="bg-transparent text-xs font-semibold text-brand-ivory focus:outline-none cursor-pointer"
            >
              <option value="" className="bg-brand-dark text-brand-ivory">
                👑 Super Admin (Sin restricciones)
              </option>
              {plans.map((p) => (
                <option key={p.id} value={p.id} className="bg-brand-dark text-brand-ivory">
                  👤 Simular: {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Tabs Principales */}
      <div className="flex items-center gap-2 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => setActiveTab('plans')}
          className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'plans'
              ? 'border-brand-gold text-brand-gold bg-brand-gold/5 rounded-t-lg'
              : 'border-transparent text-brand-accent hover:text-brand-ivory hover:bg-white/[0.02]'
          }`}
        >
          <Package className="h-4 w-4" />
          Planes de Suscripción ({plans.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('agents')}
          className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'agents'
              ? 'border-brand-gold text-brand-gold bg-brand-gold/5 rounded-t-lg'
              : 'border-transparent text-brand-accent hover:text-brand-ivory hover:bg-white/[0.02]'
          }`}
        >
          <Bot className="h-4 w-4" />
          Agentes Base del Sistema ({baseAgents.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'users'
              ? 'border-brand-gold text-brand-gold bg-brand-gold/5 rounded-t-lg'
              : 'border-transparent text-brand-accent hover:text-brand-ivory hover:bg-white/[0.02]'
          }`}
        >
          <Users className="h-4 w-4" />
          Asignación de Usuarios
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('clients')}
          className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'clients'
              ? 'border-brand-gold text-brand-gold bg-brand-gold/5 rounded-t-lg'
              : 'border-transparent text-brand-accent hover:text-brand-ivory hover:bg-white/[0.02]'
          }`}
        >
          <Building2 className="h-4 w-4" />
          Clientes y Estudios
        </button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: PLANES DE SUSCRIPCIÓN */}
      {/* ===================================================================== */}
      {activeTab === 'plans' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-brand-ivory">Planes Activos en el Sistema</h2>
              <p className="text-xs text-brand-accent">
                Configura los módulos autorizados, agentes disponibles y modelos de IA para cada nivel de suscripción.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetDefaultPlans}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-brand-accent hover:text-brand-ivory border border-white/[0.08] rounded-xl hover:bg-white/[0.04] transition-colors"
                title="Restaurar planes recomendados"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Valores por defecto
              </button>
              <button
                type="button"
                onClick={() => handleOpenPlanModal()}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-brand-gold text-brand-black rounded-xl hover:bg-brand-gold/90 transition-all shadow-md active:scale-95"
              >
                <Plus className="h-4 w-4" />
                Nuevo Plan
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {plans.map((plan) => {
              const activeModules = SYSTEM_MODULES.filter((m) => plan.modules?.includes(m.id));
              const activeAgents = baseAgents.filter((a) => plan.allowedAgents?.includes('all') || plan.allowedAgents?.includes(a.id));

              return (
                <div
                  key={plan.id}
                  className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-brand-dark p-6 shadow-xl relative overflow-hidden group hover:border-brand-gold/40 transition-all"
                >
                  {plan.badge && (
                    <span className="absolute top-4 right-4 rounded-full bg-brand-gold/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-gold border border-brand-gold/30">
                      {plan.badge}
                    </span>
                  )}

                  <div className="space-y-4">
                    <div>
                      <h3 className="text-lg font-bold text-brand-ivory">{plan.name}</h3>
                      <p className="text-xs text-brand-accent mt-1 line-clamp-2">{plan.description}</p>
                    </div>

                    <div className="flex flex-wrap items-baseline gap-2 py-2 border-y border-white/[0.06]">
                      <span className="text-2xl font-bold font-serif text-brand-ivory">
                        {plan.priceMonthly === 0 ? 'Gratis' : `S/ ${plan.priceMonthly}`}
                      </span>
                      {plan.priceMonthly > 0 && <span className="text-xs text-brand-accent">/ mes</span>}
                      <div className="ml-auto flex flex-wrap gap-1.5">
                        <span className="text-[10px] text-brand-accent bg-white/[0.04] px-2 py-0.5 rounded-md border border-white/[0.06]">
                          {plan.maxCases >= 9999 ? 'Casos ilimitados' : `Hasta ${plan.maxCases} casos`}
                        </span>
                        <span className="text-[10px] text-brand-gold bg-brand-gold/10 px-2 py-0.5 rounded-md border border-brand-gold/25 font-semibold">
                          {(plan.maxMembers ?? 0) === 0
                            ? 'Solo titular (1 usuario)'
                            : (plan.maxMembers ?? 0) >= 9999
                              ? 'Equipo ilimitado'
                              : `Hasta ${plan.maxMembers} abogados/pract.`}
                        </span>
                      </div>
                    </div>

                    {/* Módulos */}
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accent/80 block mb-1.5">
                        Módulos Habilitados ({activeModules.length})
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {activeModules.map((m) => (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1 rounded-md bg-white/[0.03] border border-white/[0.08] px-2 py-0.5 text-[10px] text-brand-ivory font-medium"
                          >
                            <Check className="h-2.5 w-2.5 text-emerald-400" />
                            {m.label}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Agentes IA */}
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accent/80 block mb-1.5">
                        Agentes IA Autorizados ({plan.allowedAgents?.includes('all') ? 'Todos' : activeAgents.length})
                      </span>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto custom-scrollbar p-1 rounded-lg bg-black/20 border border-white/[0.04]">
                        {plan.allowedAgents?.includes('all') ? (
                          <span className="text-[11px] font-semibold text-brand-gold px-1.5 py-0.5">
                            ⚡ Todos los 15 agentes base oficiales
                          </span>
                        ) : (
                          activeAgents.map((a) => (
                            <span
                              key={a.id}
                              className="rounded-full bg-brand-gold/10 border border-brand-gold/25 px-2 py-0.5 text-[10px] text-brand-ivory font-medium"
                            >
                              {a.name}
                            </span>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Modelos IA */}
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accent/80 block mb-1.5">
                        Modelos IA
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {SYSTEM_AI_MODELS.filter((m) => plan.allowedModels?.includes(m.id)).map((m) => (
                          <span
                            key={m.id}
                            className="rounded-md bg-brand-gray/40 border border-white/[0.08] px-2 py-0.5 text-[10px] text-brand-ivory"
                          >
                            {m.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-white/[0.06] flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenPlanModal(plan)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-brand-ivory bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded-lg transition-colors"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-brand-gold" />
                      Editar Plan
                    </button>
                    {plans.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeletePlan(plan.id)}
                        className="p-1.5 text-brand-accent hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                        title="Eliminar plan"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: AGENTES BASE DEL SISTEMA */}
      {/* ===================================================================== */}
      {activeTab === 'agents' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-brand-ivory">Agentes Base del Sistema (Oficiales de Lusti)</h2>
              <p className="text-xs text-brand-accent">
                Estos agentes pertenecen a Lusti y no a un usuario individual. Puedes configurar sus prompts, especialidad y estado activo.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleOpenAgentModal()}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-brand-gold text-brand-black rounded-xl hover:bg-brand-gold/90 transition-all shadow-md active:scale-95"
              >
                <Plus className="h-4 w-4" />
                Nuevo Agente Base
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {baseAgents.map((agent) => {
              const docCount = listKnowledgeDocuments(agent.id).length;
              return (
                <div
                  key={agent.id}
                  className={`rounded-2xl border bg-brand-dark p-5 shadow-lg flex flex-col justify-between transition-all ${
                    agent.active ? 'border-white/[0.08] hover:border-brand-gold/30' : 'border-white/[0.04] opacity-60'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-gold/15 text-brand-gold border border-brand-gold/30 font-serif font-bold text-base overflow-hidden">
                          {agent.avatarUrl ? (
                            <img src={agent.avatarUrl} alt={agent.name} className="h-full w-full object-cover" />
                          ) : (
                            agent.name.slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-brand-ivory flex items-center gap-2">
                            {agent.name}
                            {!agent.active && (
                              <span className="text-[9px] bg-red-500/20 text-red-300 px-1.5 py-0.5 rounded border border-red-500/30">
                                Inactivo
                              </span>
                            )}
                          </h4>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[10px] font-semibold text-brand-gold uppercase tracking-wider">
                              {agent.badge || agent.specialty}
                            </span>
                            {docCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded bg-white/[0.05] border border-white/[0.08] px-1.5 py-0.2 text-[9px] text-brand-accent">
                                <BookOpen className="h-2.5 w-2.5 text-brand-gold" />
                                {docCount} {docCount === 1 ? 'doc' : 'docs'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Switch activo */}
                      <button
                        type="button"
                        onClick={() => handleToggleAgent(agent.id)}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          agent.active ? 'bg-emerald-500' : 'bg-brand-gray'
                        }`}
                        title={agent.active ? 'Desactivar agente' : 'Activar agente'}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                            agent.active ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    <p className="mt-3 text-xs text-brand-accent line-clamp-3 leading-relaxed">
                      {agent.description}
                    </p>
                  </div>

                  <div className="mt-5 pt-3 border-t border-white/[0.06] flex items-center justify-end text-xs">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenAgentModal(agent)}
                        className="p-1.5 text-brand-accent hover:text-brand-ivory hover:bg-white/[0.05] rounded-lg transition-colors"
                        title="Editar directivas, avatar y documentos base"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAgent(agent.id)}
                        className="p-1.5 text-brand-accent hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                        title="Eliminar agente"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: ASIGNACIÓN DE USUARIOS */}
      {/* ===================================================================== */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          <div className="max-w-xl">
            <h2 className="text-base font-bold text-brand-ivory">Asignación Manual de Planes</h2>
            <p className="text-xs text-brand-accent mt-1">
              Vincula cualquier correo de usuario con un plan de suscripción específico para habilitar o restringir sus módulos y agentes.
            </p>
          </div>

          <form onSubmit={handleAssignUser} className="bg-brand-dark border border-white/[0.08] rounded-2xl p-6 max-w-xl space-y-4">
            <div>
              <label className="block text-xs font-semibold text-brand-accent uppercase tracking-wider mb-1.5">
                Correo Electrónico del Usuario
              </label>
              <input
                type="email"
                required
                placeholder="ejemplo@estudiolegal.pe"
                value={assignEmail}
                onChange={(e) => setAssignEmail(e.target.value)}
                className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-brand-ivory placeholder:text-brand-accent/40 focus:outline-none focus:border-brand-gold/50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-accent uppercase tracking-wider mb-1.5">
                Plan a Asignar
              </label>
              <select
                value={assignPlanId}
                onChange={(e) => setAssignPlanId(e.target.value)}
                className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-brand-ivory focus:outline-none focus:border-brand-gold/50 cursor-pointer"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.priceMonthly === 0 ? 'Gratis' : `S/ ${p.priceMonthly}/mes`})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="w-full bg-brand-gold text-brand-black font-bold text-xs py-2.5 rounded-xl hover:bg-brand-gold/90 transition-all shadow-md active:scale-98"
            >
              Guardar Asignación
            </button>
          </form>

          {/* Lista de usuarios con plan asignado */}
          <div className="bg-brand-dark border border-white/[0.08] rounded-2xl p-6 max-w-2xl space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-accent">
              Usuarios con Asignación Específica ({Object.keys(assignedUsers).length})
            </h3>
            {Object.keys(assignedUsers).length === 0 ? (
              <p className="text-xs text-brand-accent/60 italic">No hay usuarios asignados manualmente aún. Por defecto usan el Plan Básico.</p>
            ) : (
              <div className="divide-y divide-white/[0.04]">
                {Object.entries(assignedUsers).map(([email, planId]) => {
                  const plan = plans.find((p) => p.id === planId);
                  return (
                    <div key={email} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="text-xs font-medium text-brand-ivory">{email}</p>
                        <span className="text-[10px] text-brand-gold font-semibold uppercase tracking-wider">
                          {plan?.name || planId}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const updated = { ...assignedUsers };
                          delete updated[email];
                          localStorage.setItem('lusti_user_plans_v1', JSON.stringify(updated));
                          setAssignedUsers(updated);
                          toast.success('Asignación eliminada');
                        }}
                        className="text-brand-accent hover:text-red-400 p-1.5 rounded-lg"
                        title="Quitar asignación personalizada"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: CLIENTES Y ESTUDIOS JURÍDICOS DE LUSTI                         */}
      {/* ===================================================================== */}
      {activeTab === 'clients' && (
        <div className="space-y-8 animate-fade-in">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-brand-ivory">Directorio Global de Clientes y Estudios Jurídicos</h2>
              <p className="text-xs text-brand-accent mt-0.5">
                Supervisa todas las cuentas registradas en LUSTI, administra estudios jurídicos, sus administradores principales y límites de miembros.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadClientsData}
                disabled={loadingClients}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-brand-accent hover:text-brand-ivory border border-white/[0.08] rounded-xl hover:bg-white/[0.04] transition-colors"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingClients ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
              <button
                type="button"
                onClick={() => handleOpenFirmModal()}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-brand-gold text-brand-black rounded-xl hover:bg-brand-gold/90 transition-all shadow-md active:scale-95"
              >
                <UserPlus className="h-4 w-4" />
                Nuevo Estudio Jurídico
              </button>
            </div>
          </div>

          {/* KPIs */}
          {clientsOverview?.stats && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-white/[0.08] bg-brand-dark p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-accent">Total Cuentas LUSTI</p>
                <p className="mt-1 text-2xl font-bold font-serif text-brand-ivory">{clientsOverview.stats.totalUsers}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-brand-dark p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-accent">Estudios Jurídicos</p>
                <p className="mt-1 text-2xl font-bold font-serif text-brand-gold">{clientsOverview.stats.totalFirms}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-brand-dark p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-accent">Cuentas Activas</p>
                <p className="mt-1 text-2xl font-bold font-serif text-emerald-400">{clientsOverview.stats.activeUsers}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-brand-dark p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-accent">Expedientes Totales</p>
                <p className="mt-1 text-2xl font-bold font-serif text-brand-ivory">{clientsOverview.stats.totalCases}</p>
              </div>
            </div>
          )}

          {/* Estudios Jurídicos */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-gold flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              Estudios Jurídicos Registrados ({clientsOverview?.firms?.length || 0})
            </h3>
            {(!clientsOverview?.firms || clientsOverview.firms.length === 0) ? (
              <div className="rounded-2xl border border-dashed border-white/[0.1] bg-brand-dark/50 p-6 text-center text-xs text-brand-accent">
                Aún no has creado ningún Estudio Jurídico. Haz clic en <strong>Nuevo Estudio Jurídico</strong> para vincular una cuenta principal y habilitar su equipo.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {clientsOverview.firms.map((firm) => (
                  <div key={firm.id} className="rounded-2xl border border-white/[0.08] bg-brand-dark p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-brand-ivory truncate">{firm.name}</h4>
                        <p className="text-[11px] text-brand-accent truncate">Titular: {firm.ownerName} ({firm.ownerEmail})</p>
                        {firm.ruc && <p className="text-[10px] text-brand-accent/70">RUC: {firm.ruc}</p>}
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase border ${
                        firm.active !== false
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                          : 'bg-red-500/10 text-red-400 border-red-500/30'
                      }`}>
                        {firm.active !== false ? 'Activo' : 'Suspendido'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-brand-black/40 border border-white/[0.05] p-2.5 text-center">
                      <div>
                        <p className="text-[9px] uppercase text-brand-accent/70">Plan</p>
                        <p className="text-[11px] font-bold text-brand-gold truncate">{firm.planName}</p>
                      </div>
                      <div>
                        <p className="text-[9px] uppercase text-brand-accent/70">Equipo</p>
                        <p className="text-[11px] font-bold text-brand-ivory">
                          {firm.seatCount} / {firm.seatLimit >= 9999 ? '∞' : firm.seatLimit}
                        </p>
                      </div>
                      <div>
                        <p className="text-[9px] uppercase text-brand-accent/70">Casos</p>
                        <p className="text-[11px] font-bold text-brand-ivory">{firm.caseCount}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleOpenFirmModal(firm)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] px-3 py-1.5 text-[11px] font-semibold text-brand-ivory hover:bg-white/[0.05] transition-colors"
                      >
                        <Edit3 className="h-3 w-3" />
                        Configurar / Cupos
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tabla de Clientes */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-accent">
                Todos los Usuarios y Clientes de LUSTI ({clientsOverview?.clients?.length || 0})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-brand-accent/60 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Buscar nombre, correo o estudio..."
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    className="bg-brand-dark border border-white/[0.08] rounded-xl pl-8 pr-3 py-1.5 text-xs text-brand-ivory placeholder:text-brand-accent/40 focus:outline-none focus:border-brand-gold/50 w-60"
                  />
                </div>
                <select
                  value={clientRoleFilter}
                  onChange={(e) => setClientRoleFilter(e.target.value)}
                  className="bg-brand-dark border border-white/[0.08] rounded-xl px-3 py-1.5 text-xs text-brand-ivory focus:outline-none cursor-pointer"
                >
                  <option value="all">Todos los roles</option>
                  <option value="firm_admin">Admin del Estudio</option>
                  <option value="lawyer">Abogado</option>
                  <option value="intern">Practicante</option>
                  <option value="independent">Independiente</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-brand-dark">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.06] bg-white/[0.02] text-[10px] uppercase tracking-wider text-brand-accent">
                  <tr>
                    <th className="px-4 py-3">Cliente / Usuario</th>
                    <th className="px-4 py-3">Estudio / Empresa</th>
                    <th className="px-4 py-3">Rol</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3 text-center">Casos</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {(clientsOverview?.clients || [])
                    .filter((c) => {
                      if (clientRoleFilter !== 'all' && c.role !== clientRoleFilter) return false;
                      const q = clientSearch.trim().toLowerCase();
                      if (!q) return true;
                      return [c.name, c.email, c.company, c.firmName, c.planName]
                        .filter(Boolean)
                        .some((v) => String(v).toLowerCase().includes(q));
                    })
                    .map((client) => (
                      <tr key={client.userId} className="hover:bg-white/[0.02] transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-brand-ivory">{client.name}</p>
                          <p className="text-[11px] text-brand-accent">{client.email}</p>
                        </td>
                        <td className="px-4 py-3 text-brand-accent">
                          {client.firmName || client.company || <span className="italic opacity-50">Sin estudio</span>}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-md bg-white/[0.05] border border-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-brand-ivory">
                            {client.roleLabel}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-[11px] font-semibold text-brand-gold">{client.planName}</span>
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-brand-ivory">{client.caseCount}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            client.active
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : 'bg-red-500/10 text-red-400'
                          }`}>
                            {client.active ? 'Activo' : 'Suspendido'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {client.role !== 'super_admin' && (
                            <button
                              type="button"
                              onClick={() => handleToggleSuspend(client)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                                client.suspended
                                  ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                                  : 'bg-red-500/10 text-red-400 hover:bg-red-500/20'
                              }`}
                            >
                              {client.suspended ? <CheckCircle2 className="h-3 w-3" /> : <Ban className="h-3 w-3" />}
                              {client.suspended ? 'Reactivar' : 'Suspender'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: EDITAR PLAN */}
      {/* ===================================================================== */}
      {editingPlan && planForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-2xl bg-brand-dark border border-white/[0.1] rounded-3xl p-6 md:p-8 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar space-y-6">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
              <div>
                <h3 className="text-lg font-bold text-brand-ivory">
                  {editingPlan.isNew ? 'Crear Nuevo Plan' : `Editar ${planForm.name}`}
                </h3>
                <p className="text-xs text-brand-accent">
                  Configura módulos, modelos y agentes permitidos para este plan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="p-1.5 rounded-lg text-brand-accent hover:text-brand-ivory hover:bg-white/[0.05]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                    Nombre del Plan
                  </label>
                  <input
                    type="text"
                    value={planForm.name}
                    onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                    className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                    Etiqueta / Badge
                  </label>
                  <input
                    type="text"
                    placeholder="ej: Popular, Recomendado, Completo"
                    value={planForm.badge || ''}
                    onChange={(e) => setPlanForm({ ...planForm, badge: e.target.value })}
                    className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                    Precio Mensual (S/)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={planForm.priceMonthly}
                    onChange={(e) => setPlanForm({ ...planForm, priceMonthly: Number(e.target.value) })}
                    className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                    Límite Expedientes (9999 = ∞)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={planForm.maxCases}
                    onChange={(e) => setPlanForm({ ...planForm, maxCases: Number(e.target.value) })}
                    className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-brand-gold uppercase tracking-wider mb-1">
                    Límite Abogados / Pract. (0 = Solo titular)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={planForm.maxMembers ?? 0}
                    onChange={(e) => setPlanForm({ ...planForm, maxMembers: Number(e.target.value) })}
                    className="w-full bg-brand-black border border-brand-gold/30 rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  Descripción
                </label>
                <textarea
                  rows={2}
                  value={planForm.description}
                  onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                />
              </div>

              {/* Módulos Habilitados */}
              <div className="pt-2 border-t border-white/[0.06]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold text-brand-gold uppercase tracking-wider">
                    Módulos Habilitados en este Plan
                  </span>
                  <div className="flex items-center gap-2 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setPlanForm({ ...planForm, modules: SYSTEM_MODULES.map((m) => m.id) })}
                      className="text-brand-accent hover:text-brand-ivory underline"
                    >
                      Todos
                    </button>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() => setPlanForm({ ...planForm, modules: ['dashboard'] })}
                      className="text-brand-accent hover:text-brand-ivory underline"
                    >
                      Mínimo
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {SYSTEM_MODULES.map((mod) => {
                    const isChecked = planForm.modules?.includes(mod.id);
                    return (
                      <label
                        key={mod.id}
                        className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-brand-gold/10 border-brand-gold/30 text-brand-ivory'
                            : 'bg-brand-black/40 border-white/[0.06] text-brand-accent hover:border-white/[0.15]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...(planForm.modules || []), mod.id]
                              : (planForm.modules || []).filter((id) => id !== mod.id);
                            setPlanForm({ ...planForm, modules: next });
                          }}
                          className="mt-0.5 rounded border-brand-gray text-brand-gold focus:ring-brand-gold"
                        />
                        <div>
                          <p className="font-semibold text-xs text-brand-ivory">{mod.label}</p>
                          <p className="text-[10px] text-brand-accent leading-snug">{mod.desc}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Agentes IA Base Habilitados */}
              <div className="pt-2 border-t border-white/[0.06]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold text-brand-gold uppercase tracking-wider">
                    Agentes IA Base Habilitados ({planForm.allowedAgents?.includes('all') ? 'Todos los 15' : planForm.allowedAgents?.length || 0})
                  </span>
                  <div className="flex items-center gap-2 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setPlanForm({ ...planForm, allowedAgents: ['all'] })}
                      className="text-brand-accent hover:text-brand-ivory underline"
                    >
                      Permitir Todos
                    </button>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() => setPlanForm({ ...planForm, allowedAgents: ['civis', 'penalis', 'laboris'] })}
                      className="text-brand-accent hover:text-brand-ivory underline"
                    >
                      Básicos (3)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-48 overflow-y-auto custom-scrollbar p-1">
                  {baseAgents.map((agent) => {
                    const isAll = planForm.allowedAgents?.includes('all');
                    const isChecked = isAll || planForm.allowedAgents?.includes(agent.id);
                    return (
                      <label
                        key={agent.id}
                        className={`flex items-center gap-2 p-2 rounded-xl border cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-brand-gold/10 border-brand-gold/30 text-brand-ivory'
                            : 'bg-brand-black/40 border-white/[0.06] text-brand-accent hover:border-white/[0.15]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            let next;
                            if (isAll) {
                              next = baseAgents.map((a) => a.id).filter((id) => id !== agent.id);
                            } else if (e.target.checked) {
                              next = [...(planForm.allowedAgents || []), agent.id];
                            } else {
                              next = (planForm.allowedAgents || []).filter((id) => id !== agent.id);
                            }
                            setPlanForm({ ...planForm, allowedAgents: next });
                          }}
                          className="rounded border-brand-gray text-brand-gold focus:ring-brand-gold"
                        />
                        <span className="font-medium text-xs truncate">{agent.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Modelos de IA Disponibles */}
              <div className="pt-2 border-t border-white/[0.06]">
                <span className="text-[11px] font-bold text-brand-gold uppercase tracking-wider block mb-2">
                  Modelos de IA Disponibles para este Plan
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {SYSTEM_AI_MODELS.map((model) => {
                    const isChecked = planForm.allowedModels?.includes(model.id);
                    return (
                      <label
                        key={model.id}
                        className={`flex items-start gap-2.5 p-2 rounded-xl border cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-brand-gold/10 border-brand-gold/30 text-brand-ivory'
                            : 'bg-brand-black/40 border-white/[0.06] text-brand-accent hover:border-white/[0.15]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...(planForm.allowedModels || []), model.id]
                              : (planForm.allowedModels || []).filter((id) => id !== model.id);
                            setPlanForm({ ...planForm, allowedModels: next });
                          }}
                          className="mt-0.5 rounded border-brand-gray text-brand-gold focus:ring-brand-gold"
                        />
                        <div>
                          <p className="font-semibold text-xs text-brand-ivory">{model.name} ({model.provider})</p>
                          <p className="text-[10px] text-brand-accent">{model.desc}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="px-4 py-2 text-xs font-semibold text-brand-accent hover:text-brand-ivory border border-white/[0.08] rounded-xl hover:bg-white/[0.04]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSavePlan}
                className="px-5 py-2 text-xs font-bold bg-brand-gold text-brand-black rounded-xl hover:bg-brand-gold/90 transition-all shadow-md active:scale-95"
              >
                Guardar Plan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: EDITAR / CREAR AGENTE BASE */}
      {/* ===================================================================== */}
      {editingAgent && agentForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-2xl bg-brand-dark border border-white/[0.1] rounded-3xl p-6 md:p-8 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar space-y-6">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
              <div>
                <h3 className="text-lg font-bold text-brand-ivory">
                  {editingAgent.isNew ? 'Nuevo Agente Base del Sistema' : `Editar ${agentForm.name}`}
                </h3>
                <p className="text-xs text-brand-accent">
                  Configura la personalidad legal, avatar, base de conocimiento y directivas de este agente oficial de Lusti.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAgent(null)}
                className="p-1.5 rounded-lg text-brand-accent hover:text-brand-ivory hover:bg-white/[0.05]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 text-xs">
              {/* Sección 1: Datos Básicos */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                    Nombre del Agente
                  </label>
                  <input
                    type="text"
                    placeholder="ej: Civis, Penalis..."
                    value={agentForm.name}
                    onChange={(e) => setAgentForm({ ...agentForm, name: e.target.value })}
                    className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                    Especialidad Jurídica
                  </label>
                  <select
                    value={agentForm.specialty}
                    onChange={(e) => setAgentForm({ ...agentForm, specialty: e.target.value })}
                    className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50 cursor-pointer"
                  >
                    {SPECIALTY_OPTIONS.map((spec) => (
                      <option key={spec} value={spec}>
                        {spec}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  Etiqueta Visible (Badge)
                </label>
                <input
                  type="text"
                  placeholder="ej: Derecho Civil & Contratos"
                  value={agentForm.badge || ''}
                  onChange={(e) => setAgentForm({ ...agentForm, badge: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                />
              </div>

              {/* Sección 2: Imagen / Avatar del Agente */}
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-brand-accent uppercase tracking-wider">
                  Imagen o Avatar del Agente
                </label>
                <div className="flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-brand-black/40 p-4">
                  <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/[0.1] bg-white/[0.03] shadow-md">
                    {agentForm.avatarUrl ? (
                      <img src={agentForm.avatarUrl} alt={agentForm.name} className="h-full w-full object-cover" />
                    ) : (
                      <Bot className="h-8 w-8 text-brand-gold opacity-80" />
                    )}
                  </div>

                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-3 py-1.5 text-xs font-semibold text-brand-gold transition-colors hover:bg-brand-gold/20 active:scale-95">
                        <Upload className="h-3.5 w-3.5" />
                        {isUploadingAvatar ? 'Procesando...' : agentForm.avatarUrl ? 'Cambiar imagen' : 'Subir imagen'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={isUploadingAvatar}
                          onChange={handleAvatarFile}
                        />
                      </label>

                      {agentForm.avatarUrl && (
                        <button
                          type="button"
                          onClick={() => setAgentForm((prev) => ({ ...prev, avatarUrl: '' }))}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Quitar foto
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowUrlInput(!showUrlInput)}
                        className="text-[11px] text-brand-accent hover:text-brand-ivory transition-colors underline"
                      >
                        {showUrlInput ? 'Ocultar URL' : 'O pegar URL'}
                      </button>
                    </div>

                    {showUrlInput && (
                      <input
                        type="url"
                        value={agentForm.avatarUrl?.startsWith('data:') ? '' : agentForm.avatarUrl || ''}
                        onChange={(e) => setAgentForm((prev) => ({ ...prev, avatarUrl: e.target.value }))}
                        placeholder="https://ejemplo.com/avatar.png"
                        className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-1.5 text-xs text-brand-ivory outline-none focus:border-brand-gold/50"
                      />
                    )}

                    <p className="text-[10px] text-brand-accent/70">
                      {agentForm.avatarUrl
                        ? 'Imagen lista. Se mostrará en la galería de agentes y en el chat.'
                        : 'Formatos soportados: PNG, JPG, WebP (máx. 5MB).'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Sección 3: Base de Conocimiento y Documentos Base */}
              <div className="space-y-3 pt-3 border-t border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-[11px] font-bold text-brand-gold uppercase tracking-wider flex items-center gap-1.5">
                      <BookOpen className="h-3.5 w-3.5" />
                      Documentos Base y Cerebro del Agente ({agentDocs.length})
                    </label>
                    <p className="text-[10px] text-brand-accent mt-0.5">
                      Sube doctrina, leyes, contratos tipo o jurisprudencia que este agente consultará prioritariamente.
                    </p>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-brand-gold/40 bg-brand-gold/15 px-3 py-1.5 text-xs font-bold text-brand-gold hover:bg-brand-gold/25 transition-all active:scale-95">
                    <Plus className="h-3.5 w-3.5" />
                    {isUploadingDoc ? 'Extrayendo texto...' : 'Subir Documento'}
                    <input
                      type="file"
                      accept=".pdf,.docx,.doc,.txt,.md"
                      className="hidden"
                      disabled={isUploadingDoc}
                      onChange={handleDocUpload}
                    />
                  </label>
                </div>

                {/* Lista de documentos cargados */}
                <div className="rounded-2xl border border-white/[0.08] bg-brand-black/40 p-3 space-y-2">
                  {agentDocs.length === 0 ? (
                    <div className="py-6 text-center text-xs text-brand-accent/60 italic">
                      No hay documentos base adjuntos a este agente.
                      <br />
                      <span className="text-[10px] not-italic text-brand-accent/40">
                        (Haz clic en "Subir Documento" para adjuntar expedientes doctrinales, leyes o resoluciones en PDF/Word).
                      </span>
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.04] max-h-48 overflow-y-auto custom-scrollbar">
                      {agentDocs.map((doc) => (
                        <div key={doc.id} className="flex items-center justify-between py-2 px-2 hover:bg-white/[0.02] rounded-lg transition-colors">
                          <div className="flex items-center gap-2.5 min-w-0 pr-3">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-gold/10 text-brand-gold border border-brand-gold/20">
                              <FileText className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-brand-ivory truncate">{doc.name}</p>
                              <p className="text-[10px] text-brand-accent/70">
                                {Math.round((doc.size || 0) / 1024)} KB • {doc.extractedText?.length?.toLocaleString() || 0} caracteres extraídos
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {/* Switch activo */}
                            <button
                              type="button"
                              onClick={() => handleToggleDoc(doc.id)}
                              className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border border-transparent transition-colors duration-200 ease-in-out ${
                                doc.active !== false ? 'bg-emerald-500' : 'bg-brand-gray'
                              }`}
                              title={doc.active !== false ? 'Desactivar documento' : 'Activar documento'}
                            >
                              <span
                                className={`pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                  doc.active !== false ? 'translate-x-3' : 'translate-x-0'
                                }`}
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteDoc(doc.id)}
                              className="p-1 text-brand-accent hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                              title="Eliminar documento base"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Sección 4: Descripción y Prompt */}
              <div>
                <label className="block text-[11px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  Descripción Pública
                </label>
                <textarea
                  rows={2}
                  placeholder="Describe en qué destaca este agente frente al usuario..."
                  value={agentForm.description}
                  onChange={(e) => setAgentForm({ ...agentForm, description: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  Prompt de Sistema (Directivas Legales)
                </label>
                <textarea
                  rows={6}
                  placeholder="Instrucciones con las que responderá el modelo (leyes peruanas, tono, jurisprudencia)..."
                  value={agentForm.systemPrompt}
                  onChange={(e) => setAgentForm({ ...agentForm, systemPrompt: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory font-mono text-[11px] focus:outline-none focus:border-brand-gold/50 custom-scrollbar"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] font-bold text-brand-accent uppercase tracking-wider">
                  Agente Activo en el Sistema
                </span>
                <button
                  type="button"
                  onClick={() => setAgentForm({ ...agentForm, active: !agentForm.active })}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    agentForm.active ? 'bg-emerald-500' : 'bg-brand-gray'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                      agentForm.active ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditingAgent(null)}
                className="px-4 py-2 text-xs font-semibold text-brand-accent hover:text-brand-ivory border border-white/[0.08] rounded-xl hover:bg-white/[0.04]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveAgent}
                className="px-5 py-2 text-xs font-bold bg-brand-gold text-brand-black rounded-xl hover:bg-brand-gold/90 transition-all shadow-md active:scale-95"
              >
                Guardar Agente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: CREAR / EDITAR ESTUDIO JURÍDICO                                */}
      {/* ===================================================================== */}
      {editingFirm && firmForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fade-in">
          <form onSubmit={handleSaveFirm} className="w-full max-w-lg bg-brand-dark border border-white/[0.1] rounded-3xl p-6 md:p-7 shadow-2xl space-y-5 text-xs">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="text-base font-bold text-brand-ivory">
                  {editingFirm.isNew ? 'Registrar Nuevo Estudio Jurídico' : `Configurar Estudio: ${firmForm.name}`}
                </h3>
                <p className="text-[11px] text-brand-accent">
                  Define la cuenta principal administradora del estudio, su plan y cupo de abogados/practicantes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingFirm(null)}
                className="p-1.5 rounded-lg text-brand-accent hover:text-brand-ivory hover:bg-white/[0.05]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  Nombre del Estudio Jurídico
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Estudio Torres & Asociados"
                  value={firmForm.name}
                  onChange={(e) => setFirmForm({ ...firmForm, name: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  RUC (Opcional)
                </label>
                <input
                  type="text"
                  placeholder="20XXXXXXXXX"
                  value={firmForm.ruc}
                  onChange={(e) => setFirmForm({ ...firmForm, ruc: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  Nombre del Admin del Estudio
                </label>
                <input
                  type="text"
                  placeholder="Ej: Dr. Carlos Torres"
                  value={firmForm.ownerName}
                  onChange={(e) => setFirmForm({ ...firmForm, ownerName: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  Correo Cuenta Principal
                </label>
                <input
                  type="email"
                  required
                  placeholder="socio@estudio.pe"
                  value={firmForm.ownerEmail}
                  onChange={(e) => setFirmForm({ ...firmForm, ownerEmail: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                Contraseña Inicial (solo si el correo aún no tiene cuenta en LUSTI)
              </label>
              <input
                type="password"
                placeholder="Mínimo 6 caracteres (opcional si ya existe)"
                value={firmForm.ownerPassword}
                onChange={(e) => setFirmForm({ ...firmForm, ownerPassword: e.target.value })}
                className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  Plan Contratado
                </label>
                <select
                  value={firmForm.planId}
                  onChange={(e) => setFirmForm({ ...firmForm, planId: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (máx. {p.maxMembers ?? 0} miembros)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-brand-gold uppercase tracking-wider mb-1">
                  Límite Personalizado (opcional)
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Usar límite del plan"
                  value={firmForm.customMaxMembers}
                  onChange={(e) => setFirmForm({ ...firmForm, customMaxMembers: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] font-bold text-brand-accent uppercase tracking-wider">
                Estudio Activo
              </span>
              <button
                type="button"
                onClick={() => setFirmForm({ ...firmForm, active: !firmForm.active })}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  firmForm.active ? 'bg-emerald-500' : 'bg-brand-gray'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                    firmForm.active ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditingFirm(null)}
                className="px-4 py-2 text-xs font-semibold text-brand-accent hover:text-brand-ivory border border-white/[0.08] rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-bold bg-brand-gold text-brand-black rounded-xl hover:bg-brand-gold/90 shadow-md"
              >
                Guardar Estudio
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
