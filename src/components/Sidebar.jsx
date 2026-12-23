// src/components/Sidebar.jsx
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bot,
  Building2,
  CalendarDays,
  FileText,
  BookOpenText,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Newspaper,
  Settings,
  ShieldCheck,
  Lock,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ThemeToggle from './ThemeToggle';
import { isSuperAdmin, getUserPlan, isModuleAllowed } from '../services/subscriptionStore';
import { getCachedRoleContext } from '../services/orgService';

const Sidebar = ({ activeTab, setActiveTab, onHome, onLogout, userEmail, roleContext: roleContextProp = null, collapsed = false, onToggleCollapse, showDrive = false }) => {
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [userPlan, setUserPlan] = useState(() => getUserPlan(null, userEmail));
  const [localRoleContext, setLocalRoleContext] = useState(() => roleContextProp || getCachedRoleContext());

  useEffect(() => {
    const syncPlan = () => {
      setUserPlan(getUserPlan(null, userEmail));
      setLocalRoleContext(roleContextProp || getCachedRoleContext());
    };
    window.addEventListener('lusti-plans-updated', syncPlan);
    window.addEventListener('lusti-user-plan-changed', syncPlan);
    window.addEventListener('lusti-role-context-updated', syncPlan);
    return () => {
      window.removeEventListener('lusti-plans-updated', syncPlan);
      window.removeEventListener('lusti-user-plan-changed', syncPlan);
      window.removeEventListener('lusti-role-context-updated', syncPlan);
    };
  }, [userEmail, roleContextProp]);

  const activeRoleCtx = roleContextProp || localRoleContext;

  useEffect(() => {
    if (!showLogoutModal) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowLogoutModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showLogoutModal]);

  const isAdmin = isSuperAdmin(userEmail);
  const canAccessFirmPanel = activeRoleCtx?.role === 'firm_admin' || (isAdmin && Boolean(activeRoleCtx?.firm));

  const primaryItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'library', label: 'Mis Expedientes', icon: FileText },
    { id: 'ai-chat', label: 'Asistentes IA', icon: Bot },
    { id: 'calendar', label: 'Agenda', icon: CalendarDays },
  ].map((item) => ({
    ...item,
    isLocked: !isModuleAllowed(item.id, userPlan),
  }));
  primaryItems.splice(2, 0, { id: 'writing-library', label: 'Biblioteca de Escritos', icon: BookOpenText, isLocked: false });

  const secondaryItems = [
    { id: 'elperuano', label: 'Normas', icon: Newspaper, isLocked: !isModuleAllowed('elperuano', userPlan) },
    { id: 'settings', label: 'Ajustes', icon: Settings, isLocked: false },
    ...(canAccessFirmPanel ? [{ id: 'firm', label: 'Mi Estudio', icon: Building2, isSpecial: true, isLocked: false }] : []),
    ...(isAdmin ? [{ id: 'admin', label: 'Super Admin', icon: ShieldCheck, isSpecial: true, isLocked: false }] : []),
  ];

  return (
    <div className={`relative z-20 flex h-full min-h-0 flex-col bg-brand-dark transition-all duration-200 ${collapsed ? 'w-[88px] p-4' : 'w-[min(272px,85vw)] p-4 md:p-8'}`}>
      <div className={`mb-8 flex items-start justify-between gap-3 ${collapsed ? 'flex-col items-center' : ''}`}>
        <div
          onClick={onHome}
          className={`group flex cursor-pointer items-center gap-4 transition-opacity hover:opacity-80 ${collapsed ? 'justify-center' : ''}`}
        >
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/[0.1] bg-white p-1 shadow-sm transition-transform duration-200 group-hover:scale-105">
            <img
              src="/logo.jpg"
              alt="LUSTI"
              className="h-full w-full object-contain"
            />
          </div>
          {!collapsed ? (
            <div>
              <h1 className="text-xl font-bold tracking-tight text-brand-ivory">LUSTI</h1>
              <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-brand-accent">Inventario legal</p>
            </div>
          ) : null}
        </div>
        {onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-2 text-brand-accent shadow-sm transition-colors hover:text-brand-ivory hover:bg-white/[0.05]"
            aria-label={collapsed ? 'Expandir sidebar' : 'Compactar sidebar'}
          >
            <LayoutDashboard className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <nav className="min-h-0 flex-1 space-y-6 overflow-y-auto custom-scrollbar">
        <MenuGroup
          title="Trabajo diario"
          items={primaryItems}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          collapsed={collapsed}
        />

        <MenuGroup
          title="Opciones"
          items={secondaryItems}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          collapsed={collapsed}
        />
      </nav>

      <div className="mt-auto shrink-0 space-y-3 border-t border-white/[0.08] pt-4">
        <div className={`flex ${collapsed ? 'justify-center' : 'justify-end'}`}>
          <ThemeToggle size="sm" />
        </div>
        <div className="rounded-lg border border-white/[0.08] bg-brand-black p-4">
          <div className="mb-1 flex items-center gap-3">
            <div className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></div>
            {!collapsed ? <span className="text-[10px] font-semibold text-brand-accent">Sesion activa</span> : null}
          </div>
          {!collapsed ? <p className="truncate text-xs font-medium text-brand-ivory">{userEmail || 'Usuario autenticado'}</p> : null}
          {!collapsed && activeRoleCtx?.roleLabel ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-brand-gold/15 px-2 py-0.5 text-[10px] font-bold text-brand-gold">
                {activeRoleCtx.roleLabel}
              </span>
              {activeRoleCtx.firm?.name ? (
                <span className="truncate text-[10px] text-brand-accent/70" title={activeRoleCtx.firm.name}>
                  · {activeRoleCtx.firm.name}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => setShowLogoutModal(true)}
          className={`flex w-full items-center justify-between rounded-lg border border-brand-gray bg-white/[0.02] text-xs font-semibold text-brand-accent shadow-sm transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400 ${collapsed ? 'px-3 py-4' : 'px-4 py-3'}`}
          title="Cerrar sesión"
        >
          {!collapsed ? 'Cerrar sesión' : null}
          <LogOut className="h-4 w-4" />
        </button>
      </div>

      {/* Modal de confirmación de cierre de sesión renderizado en el body para centrarse en toda la pantalla */}
      {showLogoutModal && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in"
          onClick={() => setShowLogoutModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-brand-gray bg-brand-dark p-6 shadow-2xl animate-fade-in-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-500/10 text-red-400 border border-red-500/20">
                <LogOut className="h-5 w-5" />
              </div>
              <button
                type="button"
                onClick={() => setShowLogoutModal(false)}
                className="rounded-lg p-1.5 text-brand-accent hover:bg-white/[0.05] hover:text-brand-ivory transition-colors"
                aria-label="Cancelar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              <h3 className="text-base font-bold text-brand-ivory">
                ¿Cerrar sesión?
              </h3>
              <p className="mt-1.5 text-xs text-brand-accent leading-relaxed">
                ¿Estás seguro de que deseas salir del sistema? Para volver a acceder a tus expedientes deberás iniciar sesión nuevamente.
              </p>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowLogoutModal(false)}
                className="rounded-lg border border-brand-gray px-4 py-2 text-xs font-semibold text-brand-accent transition-colors hover:bg-white/[0.05] hover:text-brand-ivory"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLogoutModal(false);
                  onLogout();
                }}
                className="rounded-lg bg-red-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-red-500/20 transition-all hover:bg-red-600 active:scale-[0.98]"
              >
                Sí, cerrar sesión
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

const MenuGroup = ({ title, items, activeTab, setActiveTab, collapsed }) => (
  <div className="space-y-2">
    {!collapsed ? (
      <p className="px-2 text-[10px] font-bold uppercase tracking-[0.14em] text-brand-accent/70">{title}</p>
    ) : null}
    <div className="space-y-2">
      {items.map((item) => {
        const isActive = activeTab === item.id;
        const isLocked = Boolean(item.isLocked);
        const isSpecial = Boolean(item.isSpecial);

        const handleClick = () => {
          if (isLocked) {
            toast.error(`El módulo "${item.label}" no está incluido en tu plan actual. Actualiza tu suscripción para acceder.`);
            return;
          }
          setActiveTab(item.id);
        };

        return (
          <button
            key={item.id}
            onClick={handleClick}
            className={`group relative flex w-full items-center overflow-hidden rounded-lg transition-colors duration-200 ${
              isActive
                ? isSpecial
                  ? 'bg-brand-gold/15 text-brand-gold font-bold border border-brand-gold/40'
                  : 'bg-brand-black text-brand-ivory font-bold border border-white/[0.08]'
                : isSpecial
                  ? 'text-brand-gold/90 hover:bg-brand-gold/10 hover:text-brand-gold font-semibold border border-brand-gold/20'
                  : isLocked
                    ? 'text-brand-accent/50 hover:bg-white/[0.01] hover:text-brand-accent/80 font-normal border border-transparent'
                    : 'text-brand-accent hover:bg-white/[0.02] hover:text-brand-ivory font-medium border border-transparent'
            }`}
            title={collapsed ? (isLocked ? `${item.label} (Bloqueado)` : item.label) : undefined}
          >
            {isActive && (
              <div className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-brand-gold"></div>
            )}

            <div className={`flex w-full items-center gap-4 overflow-hidden ${collapsed ? 'justify-center px-3 py-4' : 'px-4 py-3.5'}`}>
              <item.icon className={`h-4 w-4 shrink-0 transition-colors duration-200 ${
                isActive
                  ? 'text-brand-gold'
                  : isSpecial
                    ? 'text-brand-gold'
                    : isLocked
                      ? 'text-brand-accent/40'
                      : 'text-brand-accent group-hover:text-brand-ivory'
              }`} />
              {!collapsed ? (
                <div className="flex flex-1 items-center justify-between min-w-0 pr-1">
                  <span className={`text-[12px] truncate ${isActive ? 'opacity-100' : 'opacity-90 group-hover:opacity-100'}`}>
                    {item.label}
                  </span>
                  {isSpecial && (
                    <span className="rounded bg-brand-gold/20 px-1.5 py-0.2 text-[8px] font-bold uppercase tracking-wider text-brand-gold">
                      ADMIN
                    </span>
                  )}
                  {isLocked && (
                    <Lock className="h-3 w-3 text-brand-accent/40 shrink-0 ml-1" />
                  )}
                </div>
              ) : null}
            </div>
          </button>
        );
      })}
    </div>
  </div>
);

export default Sidebar;
