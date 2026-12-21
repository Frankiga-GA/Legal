// =============================================================================
// src/components/FirmPanel.jsx
// =============================================================================
// Panel principal para la cuenta Administradora de un Estudio Jurídico (firm_admin).
// Permite gestionar abogados y practicantes, definir acceso total o parcial a
// expedientes, personalizar permisos por miembro, auditar todos los cambios y
// revisar todas las conversaciones de IA del equipo.
// =============================================================================

import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Users,
  History,
  MessageSquare,
  Plus,
  Edit3,
  Trash2,
  RefreshCw,
  ShieldCheck,
  Check,
  X,
  FolderOpen,
  Bot,
  ArrowRight,
  Lock,
  UserCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  PERMISSION_DEFINITIONS,
  DEFAULT_ROLE_PERMISSIONS,
  fetchFirmInfo,
  saveFirmMember,
  removeFirmMember,
  fetchAuditLogs,
  fetchTeamChats,
  fetchRoleContext,
} from '../services/orgService';
import { loadCases } from '../services/caseStore';

export default function FirmPanel({ onOpenCase }) {
  const [activeTab, setActiveTab] = useState('team'); // 'team' | 'audit' | 'chats'
  const [firmInfo, setFirmInfo] = useState(null);
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);

  // Modal de miembro
  const [editingMember, setEditingMember] = useState(null);
  const [memberForm, setMemberForm] = useState(null);
  const [savingMember, setSavingMember] = useState(false);

  // Auditoría
  const [auditEntries, setAuditEntries] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditActorFilter, setAuditActorFilter] = useState('');
  const [auditCaseFilter, setAuditCaseFilter] = useState('');

  // Chats del equipo
  const [chatData, setChatData] = useState({ caseChats: [], globalChats: [], members: [] });
  const [loadingChats, setLoadingChats] = useState(false);
  const [chatScopeTab, setChatScopeTab] = useState('cases'); // 'cases' | 'assistants'
  const [chatMemberFilter, setChatMemberFilter] = useState('');
  const [chatCaseFilter, setChatCaseFilter] = useState('');

  const loadInitial = async () => {
    setLoading(true);
    try {
      const [info, casesRes] = await Promise.all([fetchFirmInfo(), loadCases()]);
      setFirmInfo(info);
      setCases(casesRes?.cases || []);
    } catch (err) {
      toast.error(err?.message || 'No se pudo cargar la información del estudio.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInitial();
  }, []);

  const loadAudit = async () => {
    setLoadingAudit(true);
    try {
      const res = await fetchAuditLogs({
        actorEmail: auditActorFilter || null,
        caseId: auditCaseFilter || null,
        limit: 300,
      });
      setAuditEntries(res?.entries || []);
    } catch (err) {
      toast.error(err?.message || 'Error cargando auditoría.');
    } finally {
      setLoadingAudit(false);
    }
  };

  const loadChats = async () => {
    setLoadingChats(true);
    try {
      const res = await fetchTeamChats({
        memberEmail: chatMemberFilter || null,
        caseId: chatScopeTab === 'cases' ? chatCaseFilter || null : null,
      });
      setChatData({
        caseChats: res?.caseChats || [],
        globalChats: res?.globalChats || [],
        members: res?.members || [],
      });
    } catch (err) {
      toast.error(err?.message || 'Error cargando conversaciones del equipo.');
    } finally {
      setLoadingChats(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'audit') loadAudit();
  }, [activeTab, auditActorFilter, auditCaseFilter]);

  useEffect(() => {
    if (activeTab === 'chats') loadChats();
  }, [activeTab, chatMemberFilter, chatCaseFilter, chatScopeTab]);

  const firm = firmInfo?.firm;
  const members = firm?.members || [];
  const seatLimit = firmInfo?.seatLimit ?? 0;
  const seatCount = firmInfo?.seatCount ?? members.length;
  const effectivePlan = firmInfo?.effectivePlan;
  const canAddSeat = seatLimit >= 9999 || seatCount < seatLimit;

  const openMemberModal = (member = null) => {
    if (member) {
      setEditingMember(member);
      setMemberForm({
        name: member.name || '',
        email: member.email || '',
        password: '',
        role: member.role || 'lawyer',
        active: member.active !== false,
        caseScope: member.caseScope || 'selected',
        allowedCaseIds: Array.isArray(member.allowedCaseIds) ? member.allowedCaseIds : [],
        permissions: { ...(DEFAULT_ROLE_PERMISSIONS[member.role || 'lawyer']), ...(member.permissions || {}) },
      });
    } else {
      if (!canAddSeat) {
        toast.error(`Tu ${effectivePlan?.name || 'plan'} alcanzó el límite de ${seatLimit} miembro(s).`);
        return;
      }
      setEditingMember({ isNew: true });
      setMemberForm({
        name: '',
        email: '',
        password: '',
        role: 'lawyer',
        active: true,
        caseScope: 'selected',
        allowedCaseIds: [],
        permissions: { ...DEFAULT_ROLE_PERMISSIONS.lawyer },
      });
    }
  };

  const handleRoleSwitch = (nextRole) => {
    setMemberForm((prev) => ({
      ...prev,
      role: nextRole,
      permissions: { ...DEFAULT_ROLE_PERMISSIONS[nextRole] },
    }));
  };

  const handleSaveMember = async (e) => {
    e.preventDefault();
    if (!memberForm.email?.trim()) {
      toast.error('Ingresa el correo del abogado o practicante.');
      return;
    }
    setSavingMember(true);
    const toastId = toast.loading('Guardando configuración del miembro...');
    try {
      const res = await saveFirmMember({
        ...memberForm,
        firmId: firm?.id,
      });
      toast.dismiss(toastId);
      toast.success(
        res?.createdAccount
          ? `Cuenta creada y asociada al estudio (${memberForm.email}).`
          : `Permisos actualizados para ${memberForm.email}.`
      );
      setEditingMember(null);
      setMemberForm(null);
      await loadInitial();
      fetchRoleContext().catch(() => {});
    } catch (err) {
      toast.dismiss(toastId);
      toast.error(err?.message || 'Error al guardar miembro.');
    } finally {
      setSavingMember(false);
    }
  };

  const handleRemoveMember = async (member) => {
    if (!window.confirm(`¿Desvincular a ${member.name || member.email} del estudio jurídico? Sus expedientes y auditoría se conservarán en el estudio.`)) {
      return;
    }
    try {
      await removeFirmMember(member.email, firm?.id);
      toast.success(`${member.email} desvinculado del estudio.`);
      await loadInitial();
    } catch (err) {
      toast.error(err?.message || 'Error al desvincular miembro.');
    }
  };

  const teamFilterOptions = useMemo(() => {
    const list = [];
    if (firm?.ownerEmail) {
      list.push({ email: firm.ownerEmail, label: `${firm.ownerName || firm.ownerEmail} (Admin)` });
    }
    members.forEach((m) => {
      list.push({
        email: m.email,
        label: `${m.name || m.email} (${m.role === 'intern' ? 'Practicante' : 'Abogado'})`,
      });
    });
    return list;
  }, [firm, members]);

  if (loading) {
    return (
      <div className="p-8 space-y-4 animate-pulse">
        <div className="h-8 w-64 rounded bg-white/[0.06]" />
        <div className="h-24 w-full rounded-2xl bg-white/[0.04]" />
      </div>
    );
  }

  if (!firm) {
    return (
      <div className="min-h-full bg-brand-black text-brand-ivory p-8 flex items-center justify-center">
        <div className="max-w-md rounded-2xl border border-white/[0.08] bg-brand-dark p-6 text-center space-y-3">
          <Building2 className="h-8 w-8 text-brand-gold mx-auto" />
          <h2 className="text-lg font-bold">Sin Estudio Jurídico Asignado</h2>
          <p className="text-xs text-brand-accent">
            Para gestionar un estudio jurídico desde aquí, solicita al Super Administrador de LUSTI vincular tu cuenta como Administrador Principal de Estudio.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-brand-black text-brand-ivory p-6 md:p-10 space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-gold/15 text-brand-gold border border-brand-gold/30 shadow-sm">
            <Building2 className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif text-2xl font-bold text-brand-ivory">{firm.name}</h1>
              <span className="rounded-full bg-brand-gold/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-gold border border-brand-gold/30">
                {effectivePlan?.name || 'Plan Estudio'}
              </span>
            </div>
            <p className="text-xs text-brand-accent mt-0.5">
              Admin Principal: {firm.ownerName} ({firm.ownerEmail}) {firm.ruc ? `• RUC ${firm.ruc}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-brand-dark px-4 py-2.5">
          <div>
            <span className="block text-[9px] font-bold uppercase tracking-wider text-brand-accent/70">
              Cupo del Plan (LUSTI)
            </span>
            <span className="text-xs font-bold text-brand-ivory">
              {seatCount} / {seatLimit >= 9999 ? '∞' : seatLimit} Abogados y Practicantes
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => setActiveTab('team')}
          className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'team'
              ? 'border-brand-gold text-brand-gold bg-brand-gold/5 rounded-t-lg'
              : 'border-transparent text-brand-accent hover:text-brand-ivory hover:bg-white/[0.02]'
          }`}
        >
          <Users className="h-4 w-4" />
          Equipo y Permisos ({members.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'audit'
              ? 'border-brand-gold text-brand-gold bg-brand-gold/5 rounded-t-lg'
              : 'border-transparent text-brand-accent hover:text-brand-ivory hover:bg-white/[0.02]'
          }`}
        >
          <History className="h-4 w-4" />
          Auditoría de Cambios
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('chats')}
          className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'chats'
              ? 'border-brand-gold text-brand-gold bg-brand-gold/5 rounded-t-lg'
              : 'border-transparent text-brand-accent hover:text-brand-ivory hover:bg-white/[0.02]'
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          Conversaciones IA del Equipo
        </button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: EQUIPO Y PERMISOS                                              */}
      {/* ===================================================================== */}
      {activeTab === 'team' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-brand-ivory">Abogados y Practicantes Asociados</h2>
              <p className="text-xs text-brand-accent">
                Asocia cuentas bajo tu estudio, define si ven todos los expedientes o solo algunos, y controla exactamente qué pueden editar o eliminar.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openMemberModal()}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl transition-all shadow-md ${
                canAddSeat
                  ? 'bg-brand-gold text-brand-black hover:bg-brand-gold/90 active:scale-95'
                  : 'bg-white/[0.05] text-brand-accent/60 border border-white/[0.08] cursor-not-allowed'
              }`}
            >
              {canAddSeat ? <Plus className="h-4 w-4" /> : <Lock className="h-3.5 w-3.5" />}
              Agregar Miembro
            </button>
          </div>

          {!members.length ? (
            <div className="rounded-2xl border border-dashed border-white/[0.1] bg-brand-dark/50 p-10 text-center space-y-2">
              <Users className="h-8 w-8 text-brand-gold/60 mx-auto" />
              <p className="text-sm font-semibold text-brand-ivory">Aún no hay abogados ni practicantes asociados</p>
              <p className="text-xs text-brand-accent max-w-md mx-auto">
                Haz clic en <strong>Agregar Miembro</strong> para asociar o crear la cuenta de tus abogados y practicantes.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {members.map((m) => {
                const isIntern = m.role === 'intern';
                const perms = m.permissions || {};
                const enabledPerms = PERMISSION_DEFINITIONS.filter((p) => perms[p.key]);
                return (
                  <div key={m.email} className="rounded-2xl border border-white/[0.08] bg-brand-dark p-5 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-brand-ivory truncate">{m.name}</h3>
                          <p className="text-[11px] text-brand-accent truncate">{m.email}</p>
                        </div>
                        <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase border ${
                          isIntern
                            ? 'bg-sky-500/10 text-sky-300 border-sky-500/30'
                            : 'bg-brand-gold/15 text-brand-gold border-brand-gold/30'
                        }`}>
                          {isIntern ? 'Practicante' : 'Abogado'}
                        </span>
                      </div>

                      <div className="rounded-xl bg-brand-black/40 border border-white/[0.05] p-2.5 text-[11px] flex items-center justify-between">
                        <span className="text-brand-accent">Acceso a expedientes:</span>
                        <span className="font-semibold text-brand-ivory">
                          {m.caseScope === 'all'
                            ? 'Todos los casos del estudio'
                            : `${(m.allowedCaseIds || []).length} expediente(s)`}
                        </span>
                      </div>

                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-brand-accent/70 mb-1.5">
                          Permisos habilitados ({enabledPerms.length}/{PERMISSION_DEFINITIONS.length})
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {enabledPerms.map((p) => (
                            <span key={p.key} className="rounded bg-white/[0.04] border border-white/[0.06] px-2 py-0.5 text-[9px] text-brand-ivory">
                              {p.label.split(' ')[0]} {p.label.split(' ')[1]}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-white/[0.06] text-xs">
                      <span className={`text-[10px] font-semibold ${m.active !== false ? 'text-emerald-400' : 'text-red-400'}`}>
                        {m.active !== false ? '● Cuenta activa' : '● Desactivada'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openMemberModal(m)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-brand-accent hover:bg-white/[0.05] hover:text-brand-ivory"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(m)}
                          className="p-1.5 rounded-lg text-brand-accent hover:bg-red-500/10 hover:text-red-400"
                          title="Desvincular del estudio"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: AUDITORÍA DE CAMBIOS                                           */}
      {/* ===================================================================== */}
      {activeTab === 'audit' && (
        <div className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-brand-ivory">Registro de Cambios del Estudio</h2>
              <p className="text-xs text-brand-accent">
                Cada creación, edición, subida o eliminación de documentos y plazos queda firmada con el autor exacto.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={auditActorFilter}
                onChange={(e) => setAuditActorFilter(e.target.value)}
                className="bg-brand-dark border border-white/[0.08] rounded-xl px-3 py-1.5 text-xs text-brand-ivory focus:outline-none"
              >
                <option value="">Todos los miembros</option>
                {teamFilterOptions.map((o) => (
                  <option key={o.email} value={o.email}>{o.label}</option>
                ))}
              </select>

              <select
                value={auditCaseFilter}
                onChange={(e) => setAuditCaseFilter(e.target.value)}
                className="bg-brand-dark border border-white/[0.08] rounded-xl px-3 py-1.5 text-xs text-brand-ivory focus:outline-none"
              >
                <option value="">Todos los expedientes</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>{c.id} — {c.clientName}</option>
                ))}
              </select>

              <button
                type="button"
                onClick={loadAudit}
                disabled={loadingAudit}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-accent hover:text-brand-ivory border border-white/[0.08] rounded-xl hover:bg-white/[0.04]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingAudit ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
            </div>
          </div>

          {!auditEntries.length ? (
            <div className="rounded-2xl border border-white/[0.08] bg-brand-dark p-10 text-center text-xs text-brand-accent">
              No hay movimientos registrados todavía con los filtros seleccionados.
            </div>
          ) : (
            <div className="space-y-3">
              {auditEntries.map((entry) => (
                <div key={entry.id} className="rounded-2xl border border-white/[0.08] bg-brand-dark p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-brand-gold/15 border border-brand-gold/30 px-2 py-0.5 text-[10px] font-bold text-brand-gold">
                        <UserCheck className="h-3 w-3" />
                        {entry.actorName} ({entry.actorRoleLabel})
                      </span>
                      <span className="text-[11px] font-semibold text-brand-ivory">{entry.action.replace(/_/g, ' ')}</span>
                      {entry.caseId && (
                        <button
                          type="button"
                          onClick={() => onOpenCase?.(entry.caseId)}
                          className="inline-flex items-center gap-1 rounded-md bg-white/[0.05] border border-white/[0.08] px-2 py-0.5 text-[10px] font-mono text-brand-ivory hover:border-brand-gold/40"
                        >
                          <FolderOpen className="h-3 w-3 text-brand-gold" />
                          {entry.caseId}
                        </button>
                      )}
                    </div>
                    <span className="text-[10px] text-brand-accent/70">
                      {new Date(entry.createdAt).toLocaleString('es-PE')}
                    </span>
                  </div>

                  {entry.summary && <p className="text-xs text-brand-accent">{entry.summary}</p>}

                  {Array.isArray(entry.changes) && entry.changes.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                      {entry.changes.map((ch, idx) => (
                        <div key={idx} className="rounded-lg bg-brand-black/40 border border-white/[0.05] px-3 py-1.5 text-[11px] flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-brand-ivory">{ch.field}:</span>
                          {ch.before && (
                            <span className="line-through text-red-400/80 max-w-[160px] truncate" title={ch.before}>
                              {ch.before}
                            </span>
                          )}
                          {ch.before && ch.after && <ArrowRight className="h-3 w-3 text-brand-accent/60 shrink-0" />}
                          {ch.after && (
                            <span className="text-emerald-400 max-w-[200px] truncate" title={ch.after}>
                              {ch.after}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: CONVERSACIONES IA DEL EQUIPO                                   */}
      {/* ===================================================================== */}
      {activeTab === 'chats' && (
        <div className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setChatScopeTab('cases')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  chatScopeTab === 'cases'
                    ? 'bg-brand-gold text-brand-black border-brand-gold'
                    : 'bg-brand-dark text-brand-accent border-white/[0.08] hover:text-brand-ivory'
                }`}
              >
                Chats en Expedientes ({chatData.caseChats.length})
              </button>
              <button
                type="button"
                onClick={() => setChatScopeTab('assistants')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  chatScopeTab === 'assistants'
                    ? 'bg-brand-gold text-brand-black border-brand-gold'
                    : 'bg-brand-dark text-brand-accent border-white/[0.08] hover:text-brand-ivory'
                }`}
              >
                Chats con Asistentes IA ({chatData.globalChats.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={chatMemberFilter}
                onChange={(e) => setChatMemberFilter(e.target.value)}
                className="bg-brand-dark border border-white/[0.08] rounded-xl px-3 py-1.5 text-xs text-brand-ivory focus:outline-none"
              >
                <option value="">Todo el equipo</option>
                {teamFilterOptions.map((o) => (
                  <option key={o.email} value={o.email}>{o.label}</option>
                ))}
              </select>

              {chatScopeTab === 'cases' && (
                <select
                  value={chatCaseFilter}
                  onChange={(e) => setChatCaseFilter(e.target.value)}
                  className="bg-brand-dark border border-white/[0.08] rounded-xl px-3 py-1.5 text-xs text-brand-ivory focus:outline-none"
                >
                  <option value="">Todos los expedientes</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>{c.id} — {c.clientName}</option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={loadChats}
                disabled={loadingChats}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-accent hover:text-brand-ivory border border-white/[0.08] rounded-xl hover:bg-white/[0.04]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingChats ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
            </div>
          </div>

          <div className="space-y-3 max-h-[65vh] overflow-y-auto custom-scrollbar pr-1">
            {(chatScopeTab === 'cases' ? chatData.caseChats : chatData.globalChats).length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-brand-dark p-10 text-center text-xs text-brand-accent">
                No hay conversaciones registradas con los filtros seleccionados.
              </div>
            ) : (
              (chatScopeTab === 'cases' ? chatData.caseChats : chatData.globalChats).map((msg) => (
                <div key={msg.id} className="rounded-2xl border border-white/[0.08] bg-brand-dark p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.05] pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-brand-gold/15 border border-brand-gold/30 px-2 py-0.5 text-[10px] font-bold text-brand-gold">
                        {msg.actorName} ({msg.actorRoleLabel})
                      </span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        msg.role === 'user' ? 'bg-sky-500/15 text-sky-300' : 'bg-emerald-500/15 text-emerald-300'
                      }`}>
                        {msg.role === 'user' ? 'Consulta' : 'Respuesta IA'}
                      </span>
                      {chatScopeTab === 'cases' ? (
                        <button
                          type="button"
                          onClick={() => onOpenCase?.(msg.case_id)}
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-brand-ivory hover:text-brand-gold"
                        >
                          <FolderOpen className="h-3 w-3" />
                          {msg.case_id} ({msg.caseTitle})
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-brand-accent">
                          <Bot className="h-3 w-3 text-brand-gold" />
                          {msg.assistantName}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-brand-accent/70">
                      {new Date(msg.created_at).toLocaleString('es-PE')}
                    </span>
                  </div>
                  <p className="text-xs text-brand-ivory whitespace-pre-wrap leading-relaxed line-clamp-6">
                    {msg.content}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: AGREGAR / EDITAR ABOGADO O PRACTICANTE                         */}
      {/* ===================================================================== */}
      {editingMember && memberForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fade-in">
          <form onSubmit={handleSaveMember} className="w-full max-w-2xl bg-brand-dark border border-white/[0.1] rounded-3xl p-6 md:p-7 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar space-y-5 text-xs">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="text-base font-bold text-brand-ivory">
                  {editingMember.isNew ? 'Asociar Abogado o Practicante al Estudio' : `Configurar a ${memberForm.name || memberForm.email}`}
                </h3>
                <p className="text-[11px] text-brand-accent">
                  Define su rol, si accede a todos o solo algunos expedientes y qué acciones puede ejecutar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="p-1.5 rounded-lg text-brand-accent hover:text-brand-ivory hover:bg-white/[0.05]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  Nombre Completo
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Ana María Quispe"
                  value={memberForm.name}
                  onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  Correo Electrónico
                </label>
                <input
                  type="email"
                  required
                  disabled={!editingMember.isNew}
                  placeholder="abogado@estudio.pe"
                  value={memberForm.email}
                  onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50 disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                  Rol en el Estudio
                </label>
                <select
                  value={memberForm.role}
                  onChange={(e) => handleRoleSwitch(e.target.value)}
                  className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                >
                  <option value="lawyer">Abogado</option>
                  <option value="intern">Practicante</option>
                </select>
              </div>
              {editingMember.isNew && (
                <div>
                  <label className="block text-[10px] font-bold text-brand-accent uppercase tracking-wider mb-1">
                    Contraseña Inicial (si aún no tiene cuenta)
                  </label>
                  <input
                    type="password"
                    placeholder="Mínimo 6 caracteres"
                    value={memberForm.password}
                    onChange={(e) => setMemberForm({ ...memberForm, password: e.target.value })}
                    className="w-full bg-brand-black border border-white/[0.08] rounded-xl px-3 py-2 text-brand-ivory focus:outline-none focus:border-brand-gold/50"
                  />
                </div>
              )}
            </div>

            {/* Alcance de expedientes */}
            <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
              <span className="block text-[11px] font-bold text-brand-gold uppercase tracking-wider">
                Visibilidad de Expedientes
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                  memberForm.caseScope === 'all'
                    ? 'bg-brand-gold/10 border-brand-gold/40 text-brand-ivory'
                    : 'bg-brand-black/40 border-white/[0.06] text-brand-accent'
                }`}>
                  <input
                    type="radio"
                    name="caseScope"
                    checked={memberForm.caseScope === 'all'}
                    onChange={() => setMemberForm({ ...memberForm, caseScope: 'all' })}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="font-bold text-xs text-brand-ivory">Todos los expedientes</p>
                    <p className="text-[10px] text-brand-accent">Acceso automático a todo el portafolio del estudio.</p>
                  </div>
                </label>

                <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                  memberForm.caseScope === 'selected'
                    ? 'bg-brand-gold/10 border-brand-gold/40 text-brand-ivory'
                    : 'bg-brand-black/40 border-white/[0.06] text-brand-accent'
                }`}>
                  <input
                    type="radio"
                    name="caseScope"
                    checked={memberForm.caseScope === 'selected'}
                    onChange={() => setMemberForm({ ...memberForm, caseScope: 'selected' })}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="font-bold text-xs text-brand-ivory">Solo expedientes seleccionados</p>
                    <p className="text-[10px] text-brand-accent">Únicamente los casos marcados abajo (y los que cree si se le permite).</p>
                  </div>
                </label>
              </div>

              {memberForm.caseScope === 'selected' && (
                <div className="rounded-xl border border-white/[0.08] bg-brand-black/40 p-3 max-h-40 overflow-y-auto custom-scrollbar space-y-1.5">
                  {cases.length === 0 ? (
                    <p className="text-[11px] text-brand-accent italic">No hay expedientes en el estudio todavía.</p>
                  ) : (
                    cases.map((c) => {
                      const checked = memberForm.allowedCaseIds.includes(c.id);
                      return (
                        <label key={c.id} className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white/[0.03] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...memberForm.allowedCaseIds, c.id]
                                : memberForm.allowedCaseIds.filter((id) => id !== c.id);
                              setMemberForm({ ...memberForm, allowedCaseIds: next });
                            }}
                          />
                          <span className="font-mono text-[11px] text-brand-gold">{c.id}</span>
                          <span className="text-[11px] text-brand-ivory truncate">{c.clientName} ({c.type})</span>
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Permisos granulares */}
            <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
              <span className="block text-[11px] font-bold text-brand-gold uppercase tracking-wider">
                Permisos de Acción (Autorizados por el Admin del Estudio)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PERMISSION_DEFINITIONS.map((perm) => {
                  const checked = Boolean(memberForm.permissions?.[perm.key]);
                  return (
                    <label
                      key={perm.key}
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer ${
                        checked
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-brand-ivory'
                          : 'bg-brand-black/40 border-white/[0.06] text-brand-accent'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setMemberForm({
                            ...memberForm,
                            permissions: {
                              ...memberForm.permissions,
                              [perm.key]: e.target.checked,
                            },
                          })
                        }
                      />
                      <span className="text-[11px] font-medium">{perm.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] font-bold text-brand-accent uppercase tracking-wider">
                Cuenta Habilitada en el Estudio
              </span>
              <button
                type="button"
                onClick={() => setMemberForm({ ...memberForm, active: !memberForm.active })}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  memberForm.active ? 'bg-emerald-500' : 'bg-brand-gray'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                    memberForm.active ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="px-4 py-2 text-xs font-semibold text-brand-accent hover:text-brand-ivory border border-white/[0.08] rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingMember}
                className="px-5 py-2 text-xs font-bold bg-brand-gold text-brand-black rounded-xl hover:bg-brand-gold/90 shadow-md disabled:opacity-50"
              >
                {savingMember ? 'Guardando...' : 'Guardar Miembro'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
