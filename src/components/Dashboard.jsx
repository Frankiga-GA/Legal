import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Bot,
  CalendarClock,
  Clock3,
  FileCheck2,
  FileText,
  FolderOpen,
  MessageSquare,
  Newspaper,
  Search,
  Video,
  Sparkles,
  ExternalLink,
  Mail,
  Scale,
  Calendar,
  X,
  CheckCircle2,
} from 'lucide-react';
import { getCases, loadCases } from '../services/caseStore';
import { fetchOfficialRegistryItems } from '../services/officialRegistryService';
import EmailAlertModal from './EmailAlertModal';

const Dashboard = ({ setActiveTab, onOpenCase, isDriveConnected = false }) => {
  const [cases, setCases] = useState(() => getCases());
  const [selectedDeadlineToNotify, setSelectedDeadlineToNotify] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [officialNorms, setOfficialNorms] = useState([]);
  const [loadingNorms, setLoadingNorms] = useState(true);

  useEffect(() => {
    let isMounted = true;

    loadCases().then((result) => {
      if (isMounted) setCases(result.cases);
    }).catch(console.error);

    fetchOfficialRegistryItems()
      .then((res) => {
        if (isMounted && Array.isArray(res.items)) {
          setOfficialNorms(res.items.slice(0, 3));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setLoadingNorms(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Búsqueda predictiva rápida en el header
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return cases.filter((c) =>
      (c.id && c.id.toLowerCase().includes(q)) ||
      (c.clientName && c.clientName.toLowerCase().includes(q)) ||
      (c.dni && c.dni.includes(q)) ||
      (c.type && c.type.toLowerCase().includes(q))
    ).slice(0, 5);
  }, [searchQuery, cases]);

  const upcomingDeadlines = useMemo(() => getUpcomingDeadlines(cases), [cases]);
  const urgentDeadlines = useMemo(
    () => upcomingDeadlines.filter((item) => item.daysUntil <= 2 || item.priority === 'Alta'),
    [upcomingDeadlines]
  );

  // Audiencias virtuales y presenciales programadas
  const upcomingHearings = useMemo(() => {
    return cases
      .filter((c) => c.hearingLink || (Array.isArray(c.importantDates) && c.importantDates.some(d => d.title?.toLowerCase().includes('audiencia'))))
      .map((c) => {
        const hearingDate = Array.isArray(c.importantDates)
          ? c.importantDates.find(d => d.title?.toLowerCase().includes('audiencia'))
          : null;
        return {
          id: c.id,
          caseId: c.id,
          clientName: c.clientName,
          type: c.type,
          judge: c.judge || 'Juzgado asignado',
          hearingLink: c.hearingLink,
          date: hearingDate?.date || c.lastUpdate,
          title: hearingDate?.title || 'Audiencia Judicial Virtual',
          status: hearingDate?.status || 'Programada',
        };
      });
  }, [cases]);

  // Hitos recientes extraídos por IA
  const recentAiMilestones = useMemo(() => {
    return cases
      .filter((c) => c.latestProgress || c.isAiUpdated)
      .sort((a, b) => new Date(b.lastUpdate || 0) - new Date(a.lastUpdate || 0))
      .slice(0, 4);
  }, [cases]);

  // KPIs de acción ejecutiva diaria
  const stats = [
    {
      title: 'Audiencias Activas',
      value: upcomingHearings.length,
      detail: upcomingHearings.length > 0 ? 'Salas virtuales preparadas' : 'Sin comparecencias hoy',
      icon: Video,
      tone: upcomingHearings.length > 0 ? 'gold' : 'neutral',
    },
    {
      title: 'Plazos Críticos (48h)',
      value: urgentDeadlines.length,
      detail: urgentDeadlines.length > 0 ? 'Requieren presentación urgente' : 'Todos los plazos al día',
      icon: CalendarClock,
      tone: urgentDeadlines.length > 0 ? 'red' : 'emerald',
    },
    {
      title: 'Hitos Procesados con IA',
      value: recentAiMilestones.length,
      detail: `${cases.length} causas monitoreadas`,
      icon: Sparkles,
      tone: 'emerald',
    },
    {
      title: 'Boletín Normativo',
      value: officialNorms.length,
      detail: 'Normas relevantes detectadas',
      icon: Newspaper,
      tone: 'blue',
    },
  ];

  return (
    <div className="min-h-screen bg-brand-black p-5 md:p-8 xl:p-10">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">

        {/* Header con Centro de Operaciones y Búsqueda Rápida */}
        <header className="rounded-2xl border border-brand-gray bg-brand-dark p-6 md:p-8 backdrop-blur-sm shadow-sm">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1">
                <span className="h-2 w-2 rounded-full bg-emerald-400"></span>
                <span className="text-xs font-semibold text-emerald-400">Centro de Operaciones Legal</span>
              </div>
              <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-brand-ivory">
                Mesa de Trabajo Jurídica
              </h1>
              <p className="text-sm font-normal leading-relaxed text-brand-accent">
                Monitoreo centralizado de audiencias del día, vencimientos perentorios y asistencia procesal con IA.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              {/* Buscador Rápido de Expediente */}
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-brand-accent" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar expediente o DNI..."
                  className="w-full rounded-xl border border-brand-gray bg-white/[0.03] pl-10 pr-8 py-2.5 text-xs text-brand-ivory placeholder-brand-accent/50 focus:border-brand-gold focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-brand-accent hover:text-brand-ivory"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}

                {/* Dropdown de Resultados Rápidos */}
                {searchQuery.trim() && (
                  <div className="absolute left-0 right-0 top-full mt-2 rounded-xl border border-brand-gray bg-brand-dark p-2 shadow-2xl z-30 max-h-72 overflow-y-auto">
                    {searchResults.length > 0 ? (
                      searchResults.map((item) => (
                        <button
                          key={item.id}
                          onClick={() => {
                            setSearchQuery('');
                            if (onOpenCase) onOpenCase(item.id);
                          }}
                          className="flex w-full items-center justify-between rounded-lg p-2.5 text-left text-xs transition-colors hover:bg-white/[0.05]"
                        >
                          <div className="min-w-0 flex-1 pr-2">
                            <p className="font-bold text-brand-ivory truncate">{item.id}</p>
                            <p className="text-[11px] text-brand-accent truncate">{item.clientName}</p>
                          </div>
                          <span className="shrink-0 rounded bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-brand-gold">
                            {item.type}
                          </span>
                        </button>
                      ))
                    ) : (
                      <p className="p-3 text-center text-xs text-brand-accent">No se encontraron expedientes</p>
                    )}
                  </div>
                )}
              </div>

              {/* Botón Asistente IA */}
              <button
                onClick={() => setActiveTab('ai-chat')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-brand-gray bg-white/[0.02] px-4 py-2.5 text-xs font-semibold text-brand-accent hover:border-brand-gold/40 hover:text-brand-ivory transition-colors"
              >
                <MessageSquare className="h-4 w-4 text-brand-gold" />
                <span>Asistente IA</span>
              </button>
            </div>
          </div>
        </header>

        {/* Tarjetas de Métricas de Acción */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => (
            <MetricCard key={stat.title} {...stat} />
          ))}
        </section>

        {/* Panel Central Operativo */}
        <section className="grid grid-cols-1 gap-6 xl:grid-cols-[1.3fr_0.7fr]">

          {/* Columna Izquierda: Audiencias del Día y Radar de Vencimientos */}
          <div className="flex flex-col gap-6">

            {/* Audiencias Virtuales */}
            <div className="rounded-xl border border-brand-gray bg-brand-dark p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-brand-gold/10 p-2 text-brand-gold border border-brand-gold/20">
                    <Video className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-brand-ivory">Audiencias y Comparecencias</h2>
                    <p className="text-xs text-brand-accent">Enlaces directos a salas virtuales (Google Meet, Zoom, Teams).</p>
                  </div>
                </div>
                {upcomingHearings.length > 0 && (
                  <span className="rounded-full bg-brand-gold/15 border border-brand-gold/30 px-2.5 py-0.5 text-xs font-bold text-brand-gold">
                    {upcomingHearings.length}
                  </span>
                )}
              </div>

              <div className="space-y-3">
                {upcomingHearings.length > 0 ? (
                  upcomingHearings.map((h) => (
                    <div
                      key={h.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-brand-gray bg-white/[0.015] p-4 transition-colors hover:border-brand-gold/30 hover:bg-white/[0.03]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-brand-ivory">{h.caseId}</span>
                          <span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-semibold text-brand-accent">{h.type}</span>
                        </div>
                        <p className="mt-1 text-xs font-semibold text-brand-ivory/90 truncate">{h.clientName}</p>
                        <p className="text-[11px] text-brand-accent/70">{h.judge}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {h.hearingLink ? (
                          <a
                            href={h.hearingLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-gold px-3.5 py-2 text-xs font-bold text-brand-black transition-all hover:bg-white shadow-sm"
                          >
                            <Video className="h-3.5 w-3.5" />
                            <span>Entrar a Sala</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <button
                            onClick={() => onOpenCase && onOpenCase(h.caseId)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-gray px-3 py-2 text-xs font-semibold text-brand-accent hover:text-brand-ivory hover:bg-white/[0.04]"
                          >
                            <span>Ver Expediente</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <EmptyState
                    icon={Video}
                    title="Sin audiencias programadas para hoy"
                    text="Tu agenda de comparecencias judiciales está despejada. Las audiencias detectadas en tus resoluciones se mostrarán aquí con su enlace directo."
                    compact
                  />
                )}
              </div>
            </div>

            {/* Radar de Vencimientos Perentorios (Próximos días) */}
            <div className="rounded-xl border border-brand-gray bg-brand-dark p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-red-500/10 p-2 text-red-400 border border-red-500/20">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-brand-ivory">Radar de Vencimientos Inminentes</h2>
                    <p className="text-xs text-brand-accent">Control de plazos judiciales para evitar preclusiones procesales.</p>
                  </div>
                </div>
                {upcomingDeadlines.length > 0 && (
                  <span className="rounded-full bg-red-500/15 border border-red-500/30 px-2.5 py-0.5 text-xs font-bold text-red-300">
                    {upcomingDeadlines.length}
                  </span>
                )}
              </div>

              <div className="space-y-3">
                {upcomingDeadlines.length > 0 ? (
                  upcomingDeadlines.slice(0, 5).map((item) => (
                    <DeadlineItem
                      key={item.id}
                      item={item}
                      onNotify={(deadItem) => setSelectedDeadlineToNotify(deadItem)}
                      onOpenCase={onOpenCase}
                    />
                  ))
                ) : (
                  <EmptyState
                    icon={CheckCircle2}
                    title="Todos los plazos judiciales bajo control"
                    text="No se registran vencimientos perentorios pendientes para las próximas 48 horas."
                    compact
                  />
                )}
              </div>
            </div>

          </div>

          {/* Columna Derecha: Últimos Hitos Procesados por IA y Atajos */}
          <div className="flex flex-col gap-6">

            {/* Hitos Procesados por IA */}
            <div className="rounded-xl border border-brand-gray bg-brand-dark p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-brand-gold" />
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-brand-ivory">Actuaciones con IA</h2>
                    <p className="text-xs text-brand-accent">Síntesis procesal de las últimas resoluciones.</p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {recentAiMilestones.length > 0 ? (
                  recentAiMilestones.map((c) => (
                    <div
                      key={c.id}
                      onClick={() => onOpenCase && onOpenCase(c.id)}
                      className="group cursor-pointer rounded-xl border border-brand-gray bg-white/[0.015] p-3.5 transition-all hover:border-brand-gold/30 hover:bg-white/[0.03]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-brand-ivory">{c.id}</span>
                        <span className="inline-flex items-center gap-1 rounded bg-brand-gold/15 px-1.5 py-0.5 text-[8px] font-bold text-brand-gold uppercase tracking-wider">
                          <Sparkles className="h-2.5 w-2.5" /> IA
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-brand-ivory/90 font-medium truncate">{c.clientName}</p>
                      <p className="mt-1 text-xs text-brand-accent line-clamp-2 leading-relaxed">
                        {c.latestProgress || 'Resolución indexada y analizada.'}
                      </p>
                      <div className="mt-2.5 flex items-center justify-between border-t border-brand-gray/40 pt-2 text-[10px] text-brand-accent">
                        <span>Actualizado {formatRelativeFromDate(c.lastUpdate)}</span>
                        <span className="font-semibold text-brand-gold group-hover:underline">Abrir expediente &rarr;</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <EmptyState
                    icon={Bot}
                    title="Sin actuaciones recientes"
                    text="Al cargar tus primeras resoluciones en PDF, la IA resumirá aquí los autos y decretos dictados por el juzgado."
                    compact
                  />
                )}
              </div>
            </div>

            {/* Atajos Rápidos de Estudio */}
            <div className="rounded-xl border border-brand-gray bg-brand-dark p-6 shadow-sm">
              <h2 className="text-base font-bold tracking-tight text-brand-ivory mb-1">Accesos de Trabajo</h2>
              <p className="text-xs text-brand-accent mb-4">Herramientas procesales directas.</p>

              <div className="grid gap-2.5">
                <button
                  onClick={() => setActiveTab('library')}
                  className="flex items-center justify-between rounded-xl border border-brand-gray bg-white/[0.015] p-3 text-left transition-colors hover:bg-white/[0.04] hover:border-brand-gold/30"
                >
                  <div className="flex items-center gap-3">
                    <FolderOpen className="h-4 w-4 text-brand-gold" />
                    <div>
                      <p className="text-xs font-semibold text-brand-ivory">Ir a Mis Expedientes</p>
                      <p className="text-[11px] text-brand-accent">Inventario completo y vista Excel</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-brand-accent" />
                </button>

                <button
                  onClick={() => setActiveTab('calendar')}
                  className="flex items-center justify-between rounded-xl border border-brand-gray bg-white/[0.015] p-3 text-left transition-colors hover:bg-white/[0.04] hover:border-brand-gold/30"
                >
                  <div className="flex items-center gap-3">
                    <Calendar className="h-4 w-4 text-brand-gold" />
                    <div>
                      <p className="text-xs font-semibold text-brand-ivory">Calendario Procesal</p>
                      <p className="text-[11px] text-brand-accent">Cronograma de plazos del mes</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-brand-accent" />
                </button>

                <button
                  onClick={() => setActiveTab('elperuano')}
                  className="flex items-center justify-between rounded-xl border border-brand-gray bg-white/[0.015] p-3 text-left transition-colors hover:bg-white/[0.04] hover:border-brand-gold/30"
                >
                  <div className="flex items-center gap-3">
                    <Newspaper className="h-4 w-4 text-brand-gold" />
                    <div>
                      <p className="text-xs font-semibold text-brand-ivory">Diario Oficial El Peruano</p>
                      <p className="text-[11px] text-brand-accent">Normas legales y jurisprudencia</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-brand-accent" />
                </button>
              </div>
            </div>

          </div>

        </section>

        {/* Sección Inferior: Boletín de Normas Relevantes (El Peruano) */}
        <section className="rounded-xl border border-brand-gray bg-brand-dark p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-brand-gray pb-4 mb-4">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-brand-ivory">Boletín Oficial de Normas (El Peruano)</h2>
              <p className="text-xs text-brand-accent">Monitoreo normativo publicado en el diario oficial.</p>
            </div>
            <button
              onClick={() => setActiveTab('elperuano')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-gold hover:underline"
            >
              <span>Ver todas las normas</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {officialNorms.length > 0 ? (
              officialNorms.map((norm) => (
                <div
                  key={norm.id}
                  className="flex flex-col justify-between rounded-xl border border-brand-gray bg-white/[0.015] p-4 transition-colors hover:border-brand-gold/30 hover:bg-white/[0.03]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="rounded bg-brand-gold/15 px-2 py-0.5 text-[9px] font-bold text-brand-gold uppercase tracking-wider">
                        {norm.type || 'Norma Legal'}
                      </span>
                      <span className="text-[10px] text-brand-accent">{norm.date || 'Hoy'}</span>
                    </div>
                    <p className="text-xs font-semibold text-brand-ivory/90 leading-snug line-clamp-3" title={norm.title}>
                      {norm.title}
                    </p>
                  </div>
                  <div className="mt-3 pt-2 border-t border-brand-gray/40 flex items-center justify-between">
                    <span className="text-[10px] text-brand-accent">{norm.category || 'General'}</span>
                    {norm.url && (
                      <a
                        href={norm.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-brand-gold hover:underline"
                      >
                        <span>Fuente</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-3 text-center py-6 text-xs text-brand-accent">
                {loadingNorms ? 'Verificando normas de hoy...' : 'No se registran normas con impacto directo el día de hoy.'}
              </div>
            )}
          </div>
        </section>

      </div>

      {/* Modal para enviar alerta oficial por Gmail */}
      <EmailAlertModal
        isOpen={Boolean(selectedDeadlineToNotify)}
        onClose={() => setSelectedDeadlineToNotify(null)}
        initialData={selectedDeadlineToNotify || {}}
      />
    </div>
  );
};

const MetricCard = ({ title, value, detail, icon: Icon, tone }) => {
  const toneClass = {
    gold: 'bg-brand-gold/10 text-brand-gold border-brand-gold/20',
    emerald: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20',
    red: 'bg-red-500/10 text-red-300 border-red-500/20',
    blue: 'bg-sky-500/10 text-sky-300 border-sky-500/20',
    neutral: 'bg-white/[0.04] text-brand-accent border-white/[0.08]',
  }[tone] || 'bg-brand-gold/10 text-brand-gold border-brand-gold/20';

  return (
    <div className="rounded-xl border border-brand-gray bg-brand-dark p-5 transition-all hover:border-brand-gold/30 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[11px] font-bold uppercase tracking-wider text-brand-accent">{title}</span>
        <div className={`rounded-lg p-2 border ${toneClass}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="text-3xl font-bold tracking-tight text-brand-ivory">{value}</p>
      <p className="mt-1 text-xs text-brand-accent/80 font-medium">{detail}</p>
    </div>
  );
};

const DeadlineItem = ({ item, onNotify, onOpenCase }) => {
  const isUrgent = item.daysUntil <= 1;

  return (
    <div className={`rounded-xl border border-brand-gray bg-white/[0.015] p-4 transition-all hover:border-brand-gold/30 ${isUrgent ? 'border-l-4 border-l-red-500' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-brand-ivory truncate">{item.title}</p>
          <button
            onClick={() => onOpenCase && onOpenCase(item.caseId)}
            className="mt-1 text-xs text-brand-accent hover:text-brand-gold transition-colors text-left truncate block font-medium"
            title="Abrir expediente"
          >
            {item.caseId} &bull; {item.clientName}
          </button>
        </div>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider shrink-0 ${
          isUrgent ? 'bg-red-500/20 text-red-300 border border-red-500/30' : 'bg-brand-gold/10 text-brand-gold border border-brand-gold/20'
        }`}>
          {item.due}
        </span>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 pt-2 border-t border-brand-gray/40">
        <span className="text-[11px] text-brand-accent font-medium">
          Prioridad: <strong className={isUrgent ? 'text-red-300' : 'text-brand-gold'}>{item.priority || 'Normal'}</strong>
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNotify && onNotify(item)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-gray bg-white/[0.02] px-2.5 py-1 text-[11px] font-semibold text-brand-accent hover:text-brand-ivory hover:bg-white/[0.06] transition-all"
            title="Enviar alerta por Gmail al cliente"
          >
            <Mail className="h-3 w-3" />
            <span>Notificar</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCase && onOpenCase(item.caseId)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-gold hover:underline"
          >
            <span>Ver caso &rarr;</span>
          </button>
        </div>
      </div>
    </div>
  );
};

const EmptyState = ({ icon: Icon, title, text, compact = false }) => (
  <div className={`rounded-xl border border-dashed border-brand-gray bg-white/[0.01] text-center ${compact ? 'p-5' : 'p-8'}`}>
    <Icon className="mx-auto mb-2 h-7 w-7 text-brand-accent/50" />
    <p className="text-xs font-bold text-brand-ivory">{title}</p>
    <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-brand-accent/70">{text}</p>
  </div>
);

const getUpcomingDeadlines = (cases) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return cases
    .flatMap((caseItem) => (Array.isArray(caseItem.importantDates) ? caseItem.importantDates : []).map((dateItem) => {
      const parsedDate = new Date(`${dateItem.date}T00:00:00`);
      const daysUntil = Math.ceil((parsedDate - today) / 86400000);

      return {
        ...dateItem,
        id: `${caseItem.id}-${dateItem.id || dateItem.title}`,
        caseId: caseItem.id,
        clientName: caseItem.clientName,
        clientEmail: caseItem.clientEmail || caseItem.metadata?.client_email || '',
        parsedDate,
        daysUntil,
        due: formatDueDate(daysUntil, dateItem.date),
      };
    }))
    .filter((item) => item.date && !Number.isNaN(item.parsedDate.getTime()) && item.daysUntil >= 0 && item.status !== 'Completado')
    .sort((a, b) => {
      const dateDiff = a.parsedDate - b.parsedDate;
      if (dateDiff !== 0) return dateDiff;
      const weight = { Alta: 3, Media: 2, Normal: 1, Baja: 1 };
      return (weight[b.priority] || 0) - (weight[a.priority] || 0);
    });
};

const formatDueDate = (daysUntil, fallbackDate) => {
  if (daysUntil === 0) return 'Vence HOY';
  if (daysUntil === 1) return 'Vence Mañana';
  if (daysUntil <= 7) return `En ${daysUntil} días`;
  return fallbackDate;
};

const formatRelativeFromDate = (dateValue) => {
  if (!dateValue) return 'reciente';

  const parsed = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateValue;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysAgo = Math.round((today - parsed) / 86400000);

  if (daysAgo <= 0) return 'hoy';
  if (daysAgo === 1) return 'ayer';
  if (daysAgo < 30) return `hace ${daysAgo} días`;
  return parsed.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
};

export default Dashboard;
