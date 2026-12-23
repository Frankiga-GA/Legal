const clean = (value) => typeof value === 'string' ? value.trim() : (typeof value === 'number' && Number.isFinite(value) ? String(value) : '');

export const buildWritingValues = (caseData = {}, firm = {}, templateId = '') => {
  const values = {
    cliente: clean(caseData.clientName),
    dni: clean(caseData.dni),
    materia: clean(caseData.type),
    expedienteNumero: clean(caseData.id),
    abogado: clean(firm.lawyerName),
    cal: clean(firm.calNumber),
    estudio: clean(firm.firmName),
    juzgado: clean(caseData.judge),
    distritoJudicial: clean(caseData.district || caseData.distritoJudicial),
    domicilioProcesal: clean(caseData.domicilioProcesal),
    demandado: clean(caseData.counterparty),
    contraparte: clean(caseData.counterparty),
    hechosCaso: clean(caseData.summary),
    especialista: clean(caseData.specialist),
    cuaderno: clean(caseData.cuaderno),
    escritoNro: clean(caseData.escritoNro),
  };
  if (templateId === 'escrito-personalizado') {
    values.instruccionesDetalladas = clean(caseData.summary);
  }
  return { ...values, ...(caseData._templateValues || {}) };
};

export const fillWritingPrompt = (prompt, values) => String(prompt || '').replace(/\{\{(\w+)\}\}/g,
  (_, key) => clean(values[key]) || `[Por confirmar: ${key}]`);
