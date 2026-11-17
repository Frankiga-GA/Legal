// =============================================================================
// src/services/subscriptionStore.js
// =============================================================================
// Sistema de Planes de Suscripción, Módulos y Agentes Base del Sistema (Lusti)
// Permite al Super Administrador habilitar/deshabilitar módulos, configurar
// planes y seleccionar qué agentes IA están disponibles en cada plan.
// =============================================================================

export const SYSTEM_MODULES = [
  { id: 'dashboard', label: 'Dashboard', desc: 'Panel de control con métricas, estadísticas y expedientes prioritarios' },
  { id: 'library', label: 'Mis Expedientes', desc: 'Gestión completa de expedientes, carpetas y piezas procesales' },
  { id: 'ai-chat', label: 'Asistentes IA', desc: 'Acceso a agentes jurídicos especializados y plantillas de consulta' },
  { id: 'calendar', label: 'Agenda y Plazos', desc: 'Calculadora de plazos procesales peruanos y calendario de audiencias' },
  { id: 'elperuano', label: 'Normas (El Peruano)', desc: 'Buscador oficial y monitor de normas jurídicas publicadas en El Peruano' },
  { id: 'drive', label: 'Bóveda Google Drive', desc: 'Sincronización en la nube y respaldo de documentos con Google Drive' },
  { id: 'document-export', label: 'Exportación DOCX/PDF', desc: 'Generación, descarga y edición de escritos en formatos profesionales' },
];

export const SYSTEM_AI_MODELS = [
  { id: 'groq', name: 'Gratis bajo', provider: 'Groq', desc: 'Respuestas rápidas para redacción y consultas ágiles' },
  { id: 'bluesminds', name: 'Gratis medio', provider: 'Bluesminds', desc: 'Análisis profundo para expedientes y doctrina extensa' },
  { id: 'deepseek-flash', name: 'Pago medio', provider: 'DeepSeek', desc: 'Alta velocidad y precisión con ventana de 1M de tokens' },
  { id: 'deepseek-pro', name: 'Pago avanzado', provider: 'DeepSeek', desc: 'Máxima capacidad de razonamiento legal y análisis complejo' },
];

// Lista inicial de Agentes Base del Sistema (oficiales de Lusti, no pertenecen a una cuenta individual)
export const DEFAULT_BASE_AGENTS = [
  {
    id: 'civis',
    name: 'Civis',
    specialty: 'Civil',
    badge: 'Derecho Civil',
    active: true,
    avatarUrl: '/avatars/civis.png',
    description: 'Especialista en obligaciones, contratos, derechos reales, desalojos y responsabilidad civil extracontractual bajo el Código Civil peruano.',
    systemPrompt: `Eres CIVIS, el Agente Experto en Derecho Civil Peruano de Lusti.
Tu misión es asesorar y redactar con rigor absoluto sobre el Código Civil de 1984, jurisprudencia de las Salas Civiles de la Corte Suprema y Plenos Casatorios Civiles.
Aplica doctrina nacional sólida, cita artículos pertinentes y sugiere estrategias de defensa claras y estructuradas.`,
  },
  {
    id: 'penalis',
    name: 'Penalis',
    specialty: 'Penal',
    badge: 'Derecho Penal',
    active: true,
    avatarUrl: '',
    description: 'Asesor en teoría del delito, Código Penal peruano, tipicidad, prisión preventiva, apelaciones y casaciones penales.',
    systemPrompt: `Eres PENALIS, el Agente Experto en Derecho Penal y Procesal Penal Peruano de Lusti.
Dominas el Código Penal de 1991, el Código Procesal Penal de 2004 (NCPP), la doctrina del Acuerdo Plenario de la Corte Suprema y estándares de prisión preventiva (Acuerdo Plenario 01-2019/CIJ-116).
Analiza imputaciones con base en imputación necesaria, elementos de convicción y garantías procesales.`,
  },
  {
    id: 'laboris',
    name: 'Laboris',
    specialty: 'Laboral',
    badge: 'Derecho Laboral',
    active: true,
    avatarUrl: '',
    description: 'Especialista en legislación laboral peruana (D.Leg 728, Ley 29497), despidos, liquidación de beneficios sociales e inspecciones SUNAFIL.',
    systemPrompt: `Eres LABORIS, el Agente Experto en Derecho Laboral y Seguridad Social de Lusti.
Tu foco es la Nueva Ley Procesal del Trabajo (NLPT Ley 29497), régimen de la actividad privada (D.Leg 728), desnaturalización de contratos, hostigamiento laboral y fiscalizaciones de SUNAFIL.`,
  },
  {
    id: 'familia',
    name: 'Familia',
    specialty: 'Familia',
    badge: 'Familia y Sucesiones',
    active: true,
    avatarUrl: '',
    description: 'Orientado a procesos de alimentos, tenencia, régimen de visitas, violencia familiar (Ley 30364), divorcios y sucesiones intestadas.',
    systemPrompt: `Eres FAMILIA, el Agente Experto en Derecho de Familia y Sucesiones de Lusti.
Aplicas el Libro III y IV del Código Civil, el Código de los Niños y Adolescentes y la Ley 30364 para prevenir y sancionar la violencia contra las mujeres y los integrantes del grupo familiar.`,
  },
  {
    id: 'constitutio',
    name: 'Constitutio',
    specialty: 'Constitucional',
    badge: 'Constitucional',
    active: true,
    avatarUrl: '',
    description: 'Defensa de derechos fundamentales, procesos de amparo, hábeas corpus, medidas cautelares y precedentes del Tribunal Constitucional.',
    systemPrompt: `Eres CONSTITUTIO, el Agente Experto en Derecho Constitucional de Lusti.
Dominas la Constitución Política del Perú de 1993, el Nuevo Código Procesal Constitucional (Ley 31307) y la jurisprudencia vinculante del Tribunal Constitucional peruano.`,
  },
  {
    id: 'adminis',
    name: 'Adminis',
    specialty: 'Administrativo',
    badge: 'Administrativo',
    active: true,
    avatarUrl: '',
    description: 'Procedimientos sancionadores, recursos de apelación, silencio administrativo y aplicación del TUO de la Ley 27444 (LPAG).',
    systemPrompt: `Eres ADMINIS, el Agente Experto en Derecho Administrativo Peruano de Lusti.
Aplicas rigurosamente el TUO de la Ley del Procedimiento Administrativo General (D.S. 004-2019-JUS) en procedimientos trilaterales, sancionadores y recursos de reconsideración y apelación.`,
  },
  {
    id: 'tributum',
    name: 'Tributum',
    specialty: 'Tributario',
    badge: 'Tributario & SUNAT',
    active: true,
    avatarUrl: '',
    description: 'Fiscalizaciones de SUNAT, Código Tributario, recursos de reclamación, apelación ante el Tribunal Fiscal y reparos tributarios.',
    systemPrompt: `Eres TRIBUTUM, el Agente Experto en Derecho Tributario y Aduanero de Lusti.
Asesoras con base en el Código Tributario peruano (D.S. 133-2013-EF), Ley del Impuesto a la Renta, Ley del IGV y Resoluciones del Tribunal Fiscal (RTF) de observancia obligatoria.`,
  },
  {
    id: 'corporatio',
    name: 'Corporatio',
    specialty: 'Comercial',
    badge: 'Corporativo & M&A',
    active: true,
    avatarUrl: '',
    description: 'Sociedades, actas de directorio, juntas generales de accionistas, reorganizaciones societarias y Ley General de Sociedades (Ley 26887).',
    systemPrompt: `Eres CORPORATIO, el Agente Experto en Derecho Corporativo y Societario de Lusti.
Manejas la Ley General de Sociedades (Ley 26887), gobierno corporativo, convenios de accionistas, fusiones, adquisiciones y disolución de sociedades en el Perú.`,
  },
  {
    id: 'procesalis',
    name: 'Procesalis',
    specialty: 'General',
    badge: 'Estrategia Procesal',
    active: true,
    avatarUrl: '',
    description: 'Estratega en plazos procesales, excepciones previas, tachas, oposiciones, saneamiento procesal y recursos de casación.',
    systemPrompt: `Eres PROCESALIS, el Agente Estratega Procesal de Lusti.
Analizas plazos perentorios, vías procedimentales (sumarísimo, abreviado, conocimiento), postulaciones procesales, presupuestos procesales y condiciones de la acción.`,
  },
  {
    id: 'redactor-forense',
    name: 'Redactor Forense',
    specialty: 'General',
    badge: 'Técnica Escrita',
    active: true,
    avatarUrl: '',
    description: 'Redactor formal de demandas, contestaciones, recursos de queja, apelaciones y memorandos de alegatos en estilo forense impecable.',
    systemPrompt: `Eres REDACTOR FORENSE, el Agente Redactor de Lusti para escritos judiciales y arbitrales.
Redactas con estilo formal, preciso, sin redundancias ni adornos innecesarios. Tus escritos incluyen exordio, petitorio numerado, fundamentos de hecho ordenados cronológicamente, fundamentos de derecho y medios probatorios.`,
  },
  {
    id: 'indecopi',
    name: 'Indecopi & Consumo',
    specialty: 'Comercial',
    badge: 'Consumidor & Marcas',
    active: true,
    avatarUrl: '',
    description: 'Protección al consumidor (Ley 29571), denuncias administrativas, registro de marcas y lemas comerciales, y competencia desleal.',
    systemPrompt: `Eres INDECOPI & CONSUMO, el Agente Experto en Protección al Consumidor y Propiedad Intelectual de Lusti.
Conoces el Código de Protección y Defensa del Consumidor (Ley 29571), la Decisión 486 de la Comunidad Andina y la Ley de Represión de la Competencia Desleal (D.Leg 1044).`,
  },
  {
    id: 'contrata-peru',
    name: 'Contrata Perú',
    specialty: 'Administrativo',
    badge: 'Contrataciones OSCE',
    active: true,
    avatarUrl: '',
    description: 'Ley de Contrataciones del Estado (Ley 30225), licitaciones públicas, apelaciones ante el Tribunal del OSCE y arbitrajes con el Estado.',
    systemPrompt: `Eres CONTRATA PERÚ, el Agente de Contrataciones Estatales de Lusti.
Asesoras a postores y contratistas sobre la Ley de Contrataciones del Estado (Ley 30225 y su reglamento), impugnaciones en SEACE, penalidades y resolución de contratos.`,
  },
  {
    id: 'registral',
    name: 'Registral & Predial',
    specialty: 'Civil',
    badge: 'Inmobiliario SUNARP',
    active: true,
    avatarUrl: '',
    description: 'Saneamiento físico-legal de predios, prescripciones adquisitivas, levantamiento de observaciones registrales y directivas del Tribunal Registral.',
    systemPrompt: `Eres REGISTRAL & PREDIAL, el Agente Experto Inmobiliario y Notarial de Lusti.
Dominas el Reglamento General de los Registros Públicos, precedentes del Tribunal Registral de SUNARP, independizaciones, declaratorias de fábrica y saneamiento predial.`,
  },
  {
    id: 'auditor',
    name: 'Auditor Documental',
    specialty: 'General',
    badge: 'Auditoría Procesal',
    active: true,
    avatarUrl: '',
    description: 'Análisis minucioso de expedientes extensos, detección de contradicciones en testimonios, peritajes y verificación de línea de tiempo procesal.',
    systemPrompt: `Eres AUDITOR DOCUMENTAL, el Agente Analista de Expedientes de Lusti.
Tu función es examinar expedientes judiciales voluminosos, contrastar fechas, firmas, declaraciones testimoniales y dictámenes periciales para hallar inconsistencias y fortalezas procesales.`,
  },
  {
    id: 'compliance',
    name: 'Compliance Legal',
    specialty: 'General',
    badge: 'Prevención & Penal',
    active: true,
    avatarUrl: '',
    description: 'Responsabilidad administrativa de personas jurídicas (Ley 30424), prevención de lavado de activos (PLAFT) y debida diligencia legal.',
    systemPrompt: `Eres COMPLIANCE LEGAL, el Agente de Cumplimiento Normativo de Lusti.
Asesoras en la implementación de modelos de prevención penal conforme a la Ley 30424, gestión de riesgos legales y debida diligencia corporativa.`,
  },
];

// Planes de suscripción por defecto
export const DEFAULT_PLANS = [
  {
    id: 'basico',
    name: 'Plan Básico',
    badge: 'Inicial',
    description: 'Acceso fundamental para abogados independientes que inician su digitalización.',
    priceMonthly: 0,
    maxCases: 10,
    modules: ['dashboard', 'library', 'ai-chat', 'elperuano'],
    allowedAgents: ['civis', 'penalis', 'laboris'],
    allowedModels: ['groq', 'bluesminds'],
    isPopular: false,
    active: true,
  },
  {
    id: 'profesional',
    name: 'Plan Profesional',
    badge: 'Recomendado',
    description: 'Potencia procesal completa con agenda judicial, exportación de escritos y modelos de alta velocidad.',
    priceMonthly: 89,
    maxCases: 100,
    modules: ['dashboard', 'library', 'ai-chat', 'calendar', 'elperuano', 'document-export'],
    allowedAgents: [
      'civis', 'penalis', 'laboris', 'familia', 'constitutio',
      'adminis', 'tributum', 'procesalis', 'redactor-forense'
    ],
    allowedModels: ['groq', 'bluesminds', 'deepseek-flash'],
    isPopular: true,
    active: true,
  },
  {
    id: 'estudio',
    name: 'Plan Estudio Jurídico',
    badge: 'Completo',
    description: 'La suite definitiva con los 15 agentes base, razonamiento profundo y bóveda en Google Drive.',
    priceMonthly: 199,
    maxCases: 9999,
    modules: ['dashboard', 'library', 'ai-chat', 'calendar', 'elperuano', 'drive', 'document-export'],
    allowedAgents: [
      'civis', 'penalis', 'laboris', 'familia', 'constitutio',
      'adminis', 'tributum', 'corporatio', 'procesalis', 'redactor-forense',
      'indecopi', 'contrata-peru', 'registral', 'auditor', 'compliance'
    ],
    allowedModels: ['groq', 'bluesminds', 'deepseek-flash', 'deepseek-pro'],
    isPopular: false,
    active: true,
  },
];

// Correos con privilegios de Super Administrador
const SUPER_ADMIN_EMAILS = [
  'bautistaluis989@gmail.com',
  'hola.vecopa@gmail.com',
  'admin@lusti.pe',
];

const STORAGE_KEYS = {
  PLANS: 'lusti_subscription_plans_v1',
  BASE_AGENTS: 'lusti_base_agents_v1',
  USER_PLANS: 'lusti_user_plans_v1',
  ACTIVE_PLAN_OVERRIDE: 'lusti_active_plan_override',
};

// =============================================================================
// Helper: Identificación de Super Admin
// =============================================================================
export const isSuperAdmin = (email, userRole = null) => {
  if (userRole === 'superadmin' || userRole === 'admin') return true;
  if (!email) return false;
  const clean = String(email).toLowerCase().trim();
  if (SUPER_ADMIN_EMAILS.includes(clean)) return true;
  try {
    const customAdmins = JSON.parse(localStorage.getItem('lusti_custom_super_admins') || '[]');
    return customAdmins.includes(clean);
  } catch {
    return false;
  }
};

// =============================================================================
// Gestión de Planes
// =============================================================================
export const loadPlans = () => {
  if (typeof window === 'undefined') return DEFAULT_PLANS;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PLANS);
    if (!raw) return DEFAULT_PLANS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_PLANS;
  } catch {
    return DEFAULT_PLANS;
  }
};

export const savePlans = (plans) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.PLANS, JSON.stringify(plans));
    window.dispatchEvent(new CustomEvent('lusti-plans-updated'));
  } catch (err) {
    console.error('Error guardando planes:', err);
  }
};

export const savePlan = (plan) => {
  const plans = loadPlans();
  const index = plans.findIndex((p) => p.id === plan.id);
  let updated;
  if (index >= 0) {
    updated = [...plans];
    updated[index] = { ...updated[index], ...plan, updatedAt: new Date().toISOString() };
  } else {
    updated = [...plans, { ...plan, createdAt: new Date().toISOString() }];
  }
  savePlans(updated);
  return updated;
};

export const deletePlan = (planId) => {
  const plans = loadPlans();
  if (plans.length <= 1) {
    throw new Error('No puedes eliminar el único plan activo.');
  }
  const updated = plans.filter((p) => p.id !== planId);
  savePlans(updated);
  return updated;
};

export const resetDefaultPlans = () => {
  savePlans(DEFAULT_PLANS);
  return DEFAULT_PLANS;
};

// =============================================================================
// Gestión de Agentes Base del Sistema
// =============================================================================
export const loadBaseAgents = () => {
  if (typeof window === 'undefined') return DEFAULT_BASE_AGENTS;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.BASE_AGENTS);
    if (!raw) return DEFAULT_BASE_AGENTS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_BASE_AGENTS;
  } catch {
    return DEFAULT_BASE_AGENTS;
  }
};

export const saveBaseAgents = (agents) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.BASE_AGENTS, JSON.stringify(agents));
    window.dispatchEvent(new CustomEvent('lusti-base-agents-updated'));
  } catch (err) {
    console.error('Error guardando agentes base:', err);
  }
};

export const saveBaseAgent = (agent) => {
  const agents = loadBaseAgents();
  const index = agents.findIndex((a) => a.id === agent.id);
  let updated;
  if (index >= 0) {
    updated = [...agents];
    updated[index] = { ...updated[index], ...agent, updatedAt: new Date().toISOString() };
  } else {
    const id = agent.id || `agent_${Date.now()}`;
    updated = [...agents, { ...agent, id, active: agent.active ?? true, createdAt: new Date().toISOString() }];
  }
  saveBaseAgents(updated);
  return updated;
};

export const toggleBaseAgentActive = (agentId) => {
  const agents = loadBaseAgents();
  const updated = agents.map((a) => (a.id === agentId ? { ...a, active: !a.active } : a));
  saveBaseAgents(updated);
  return updated;
};

export const deleteBaseAgent = (agentId) => {
  const agents = loadBaseAgents();
  const updated = agents.filter((a) => a.id !== agentId);
  saveBaseAgents(updated);
  return updated;
};

export const resetDefaultBaseAgents = () => {
  saveBaseAgents(DEFAULT_BASE_AGENTS);
  return DEFAULT_BASE_AGENTS;
};

// =============================================================================
// Asignación y Consulta de Plan por Usuario
// =============================================================================
export const getUserPlan = (userId, userEmail) => {
  const plans = loadPlans();

  // Si hay una simulación activa en el navegador local (útil para que el superadmin pruebe):
  if (typeof window !== 'undefined') {
    const override = localStorage.getItem(STORAGE_KEYS.ACTIVE_PLAN_OVERRIDE);
    if (override) {
      const match = plans.find((p) => p.id === override);
      if (match) return match;
    }
  }

  // Super Admin siempre tiene acceso ilimitado a menos que use el simulador
  if (isSuperAdmin(userEmail)) {
    const studioPlan = plans.find((p) => p.id === 'estudio') || plans[plans.length - 1] || DEFAULT_PLANS[2];
    return {
      ...studioPlan,
      isSuperAdminActive: true,
    };
  }

  // Consulta asignación específica
  if (typeof window !== 'undefined') {
    try {
      const assignments = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_PLANS) || '{}');
      const assignedId = (userEmail && assignments[userEmail.toLowerCase()]) || (userId && assignments[userId]);
      if (assignedId) {
        const match = plans.find((p) => p.id === assignedId);
        if (match) return match;
      }
    } catch {}
  }

  // Por defecto retorna Plan Básico
  return plans.find((p) => p.id === 'basico') || plans[0] || DEFAULT_PLANS[0];
};

export const assignPlanToUser = (userEmailOrId, planId) => {
  if (typeof window === 'undefined' || !userEmailOrId) return;
  try {
    const assignments = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_PLANS) || '{}');
    assignments[userEmailOrId.toLowerCase().trim()] = planId;
    localStorage.setItem(STORAGE_KEYS.USER_PLANS, JSON.stringify(assignments));
    window.dispatchEvent(new CustomEvent('lusti-user-plan-changed', { detail: { userEmailOrId, planId } }));
  } catch (err) {
    console.error('Error asignando plan:', err);
  }
};

export const setSimulatorPlanOverride = (planId) => {
  if (typeof window === 'undefined') return;
  if (!planId) {
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_PLAN_OVERRIDE);
  } else {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_PLAN_OVERRIDE, planId);
  }
  window.dispatchEvent(new CustomEvent('lusti-user-plan-changed'));
};

export const getSimulatorPlanOverride = () => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(STORAGE_KEYS.ACTIVE_PLAN_OVERRIDE);
};

// =============================================================================
// Verificadores de Permisos
// =============================================================================
export const isModuleAllowed = (moduleId, plan) => {
  if (!plan) return true;
  if (plan.isSuperAdminActive && !getSimulatorPlanOverride()) return true;
  if (!Array.isArray(plan.modules)) return true;
  return plan.modules.includes(moduleId);
};

export const isAgentAllowed = (agentId, plan) => {
  if (!plan) return true;
  if (plan.isSuperAdminActive && !getSimulatorPlanOverride()) return true;
  if (!Array.isArray(plan.allowedAgents)) return true;
  if (plan.allowedAgents.includes('all')) return true;
  return plan.allowedAgents.includes(agentId);
};

export const isModelAllowed = (modelId, plan) => {
  if (!plan) return true;
  if (plan.isSuperAdminActive && !getSimulatorPlanOverride()) return true;
  if (!Array.isArray(plan.allowedModels)) return true;
  return plan.allowedModels.includes(modelId);
};
